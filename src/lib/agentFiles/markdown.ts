/**
 * Markdown "agent view" of the main pages (llmstxt.org convention: <page>.md).
 *
 * Edge-safe (no Node imports): the middleware uses prefersMarkdown() and MARKDOWN_TWINS to
 * rewrite `Accept: text/markdown` requests to the twin, and the twin route handlers use
 * markdownResponse(). Browsers send text/html first, so they keep getting HTML.
 */

export const SITE_URL = 'https://scan.glintbase.dev';

/** HTML page path -> public Markdown twin path. Every twin has a route under src/app/<name>.md. */
export const MARKDOWN_TWINS: Readonly<Record<string, string>> = {
  '/': '/index.md',
  '/leaderboard': '/leaderboard.md',
  '/race': '/race.md',
  '/mcp': '/mcp.md',
  '/tools': '/tools.md',
  '/simulate': '/simulate.md',
};

/** Markdown twin path -> canonical HTML page URL. */
export function canonicalFor(twin: string): string {
  const page = Object.keys(MARKDOWN_TWINS).find((p) => MARKDOWN_TWINS[p] === twin);
  return `${SITE_URL}${page ?? '/'}`;
}

/**
 * True when the Accept header ranks text/markdown above text/html (q-values honoured).
 * An explicit text/html entry wins ties; a wildcard does not, so `text/markdown, *\/*` is Markdown.
 * Same rules as glintbase.dev's middleware.
 */
export function prefersMarkdown(accept: string | null | undefined): boolean {
  if (!accept) return false;
  let markdown = -1;
  let html = -1;
  let textAny = -1;
  let any = -1;
  for (const part of accept.split(',')) {
    const [rawType, ...params] = part.trim().split(';');
    const type = rawType.trim().toLowerCase();
    let q = 1;
    for (const param of params) {
      const [k, v] = param.trim().split('=');
      if (k?.trim().toLowerCase() === 'q') {
        const parsed = Number.parseFloat(v ?? '');
        q = Number.isFinite(parsed) ? parsed : 0;
      }
    }
    if (type === 'text/markdown' || type === 'text/x-markdown') markdown = Math.max(markdown, q);
    else if (type === 'text/html' || type === 'application/xhtml+xml') html = Math.max(html, q);
    else if (type === 'text/*') textAny = Math.max(textAny, q);
    else if (type === '*/*') any = Math.max(any, q);
  }
  if (markdown <= 0) return false;
  if (html >= 0) return markdown > html;
  return markdown >= Math.max(textAny, any);
}

/**
 * Next.js's app router varies page responses on its RSC headers; list them too so whichever
 * layer's Vary wins, caches still key on both RSC and Accept.
 */
export const PAGE_VARY = 'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Accept';

/**
 * A Markdown twin response. No Content-Signal header: scan.glintbase.dev's robots.txt
 * (src/app/robots.ts) states no content-use preference, and this must not claim one it doesn't.
 */
export function markdownResponse(body: string, twin: string, init: { cache?: string; status?: number } = {}): Response {
  return new Response(body, { status: init.status ?? 200, headers: markdownHeaders(twin, init.cache) });
}

/** Headers of a Markdown twin response (see markdownResponse). */
export function markdownHeaders(twin: string, cache?: string): Record<string, string> {
  return {
    'Content-Type': 'text/markdown; charset=utf-8',
    Link: `<${canonicalFor(twin)}>; rel="canonical"`,
    Vary: 'Accept',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cache ?? 'public, max-age=300, s-maxage=300',
    'X-Content-Type-Options': 'nosniff',
  };
}
