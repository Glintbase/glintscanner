/** Normalize user input into an absolute https/http URL (or empty string). Strips duplicate schemes like https://https:// */
export function normalizeUrl(input: string): string {
  let trimmed = input.trim();
  if (!trimmed) return '';

  // Extract initial repeated/chained schemes: e.g. "https://https://", "http://https://", "http://"
  const schemeMatches = trimmed.match(/^(https?:\/\/)+/i);
  let scheme = 'https://';
  if (schemeMatches) {
    const rawMatch = schemeMatches[0];
    const individualSchemes = rawMatch.match(/https?:\/\//gi);
    if (individualSchemes && individualSchemes.length === 1 && individualSchemes[0].toLowerCase().startsWith('http://')) {
      scheme = 'http://';
    } else {
      scheme = 'https://';
    }
    trimmed = trimmed.slice(rawMatch.length);
  }

  return `${scheme}${trimmed}`;
}

/**
 * Derive a display company name from a URL (Title Case).
 * e.g. docs.stripe.com → Stripe, github.com/org/repo → Repo
 */
export function deriveCompany(rawUrl: string): string {
  const slug = deriveCompanySlug(rawUrl);
  if (!slug) return 'Unknown';
  return slug.charAt(0).toUpperCase() + slug.slice(1);
}

/** Lowercase and reduce to URL-safe slug characters ([a-z0-9-_]). */
function toSlugSafe(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Derive a URL-safe company slug (lowercase, no spaces, no dots).
 * Used for /scan/[slug] routes and as the persistence key (company_slug).
 *
 * The slug comes from the registrable domain (eTLD+1), never from the first
 * hostname label, so stripe.attacker.com -> "attacker" (not "stripe").
 * Hosting platforms (vercel.app, github.io, ...) count as public suffixes:
 * acme.vercel.app -> "acme". Only URLs on exactly github.com use the repo name.
 */
export function deriveCompanySlug(rawUrl: string): string {
  const input = (rawUrl || '').trim();
  let hostname = '';
  let pathname = '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    hostname = parsed.hostname;
    pathname = parsed.pathname;
  } catch {
    const rest = input.replace(/^https?:\/\//i, '');
    hostname = rest.split(/[/?#]/)[0].split('@').pop()!.split(':')[0];
    pathname = rest.slice(rest.split(/[/?#]/)[0].length).split(/[?#]/)[0];
  }
  hostname = hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  if (!hostname) return 'unknown';

  if (hostname === 'github.com') {
    const [, , repo] = pathname.split('/');
    if (repo) {
      const repoSlug = toSlugSafe(repo.replace(/\.git$/i, ''));
      if (repoSlug) return repoSlug;
    }
  }

  // IP literals have no brand: keep the whole address, dot-free.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':') || hostname.startsWith('[')) {
    return toSlugSafe(hostname) || 'unknown';
  }

  return toSlugSafe(brandFromHostname(hostname)) || 'unknown';
}

// Common two-label public suffixes. Not a full Public Suffix List, but covers the
// country-code registrations we see in scans (example.co.uk, example.com.au, ...)
// plus multi-tenant hosting platforms.
const TWO_LABEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk',
  'com.au', 'net.au', 'org.au',
  'co.jp', 'ne.jp', 'or.jp',
  'com.br', 'com.cn', 'com.mx', 'com.ar', 'com.tr', 'com.sg', 'com.hk', 'com.tw',
  'co.in', 'co.kr', 'co.nz', 'co.za', 'co.il', 'co.id',
  // Hosting platforms where each customer gets a subdomain: the customer label
  // is the brand (acme.vercel.app -> acme), not the platform.
  'vercel.app', 'netlify.app', 'github.io', 'pages.dev', 'workers.dev', 'herokuapp.com',
  'notion.site', 'web.app', 'firebaseapp.com', 'onrender.com', 'fly.dev', 'azurewebsites.net',
  'cloudfront.net', 'amplifyapp.com', 'gitbook.io', 'readthedocs.io', 'mintlify.app',
]);

/** Registrable domain (eTLD+1) for a hostname: docs.stripe.com -> stripe.com, api.acme.co.uk -> acme.co.uk */
export function registrableDomain(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = labels.slice(-2).join('.');
  return TWO_LABEL_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

/** Brand label of a hostname: docs.stripe.com -> stripe, api.acme.co.uk -> acme */
export function brandFromHostname(hostname: string): string {
  return registrableDomain(hostname).split('.')[0] || hostname;
}

/**
 * The URL as it may be stored or shown publicly: origin + path, with no query
 * string or fragment. A scanned URL can carry a secret (for example a
 * deployment-protection `?bypass=` token); the scan may use it, but it must
 * never be persisted or displayed.
 */
export function publicUrl(rawUrl: string): string {
  const input = (rawUrl || '').trim();
  if (!input) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return input.split(/[?#]/)[0];
  }
}

/**
 * Remove every trace of `rawUrl`'s query string and fragment from a JSON-safe
 * value: the raw and URL-encoded query/fragment, and any parameter value of
 * 6+ characters (raw or encoded) wherever it appears. Returns a deep copy.
 */
export function redactUrlSecrets<T>(value: T, ...rawUrls: string[]): T {
  const needles = new Set<string>();
  for (const raw of rawUrls) {
    if (!raw) continue;
    let parsed: URL;
    try {
      parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      continue;
    }
    for (const part of [parsed.search, parsed.hash]) {
      if (part && part.length > 1) {
        needles.add(part);
        needles.add(encodeURIComponent(part));
      }
    }
    parsed.searchParams.forEach((v) => {
      if (v.length >= 6) {
        needles.add(v);
        needles.add(encodeURIComponent(v));
      }
    });
  }
  if (needles.size === 0 || value === undefined) return value;
  let text = JSON.stringify(value);
  // Longest first, so a whole query string goes before the values inside it.
  for (const needle of [...needles].sort((a, b) => b.length - a.length)) {
    const jsonSafe = JSON.stringify(needle).slice(1, -1);
    text = text.split(jsonSafe).join('');
  }
  return JSON.parse(text) as T;
}
