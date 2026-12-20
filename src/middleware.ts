import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { platformClientIp } from './lib/clientIp';
import { MARKDOWN_TWINS, PAGE_VARY, SITE_URL, markdownHeaders, prefersMarkdown } from './lib/agentFiles/markdown';
import { homeMarkdown, mcpMarkdown, simulateMarkdown, toolsMarkdown } from './lib/agentFiles/pages';

// Memory fallback settings (configurable via env)
const MEMORY_LIMIT = Number(process.env.MEMORY_LIMIT) || 10;
const MEMORY_LEAD_LIMIT = Number(process.env.MEMORY_LEAD_LIMIT) || 20;
const MEMORY_WINDOW_MS = Number(process.env.MEMORY_WINDOW_MS) || 60 * 60 * 1000;

type Duration = Parameters<typeof Ratelimit.slidingWindow>[1];

interface LimitRule {
  /** Upstash key prefix, also used as the memory-limiter namespace. */
  prefix: string;
  matches: (path: string) => boolean;
  limit: number;
  window: Duration;
  memoryLimit: number;
  memoryWindowMs: number;
  message: string;
  retryAfter: string;
}

const RULES: LimitRule[] = [
  {
    // Scans: expensive crawl + probes.
    prefix: 'glintscan',
    matches: (p) => p === '/api/scan' || p.startsWith('/api/scan/'),
    limit: 5,
    window: '1 h',
    memoryLimit: MEMORY_LIMIT,
    memoryWindowMs: MEMORY_WINDOW_MS,
    message: 'Rate limit reached. Please try again later.',
    retryAfter: '3600',
  },
  {
    // Simulations: E2B microVMs + LLM spend.
    prefix: 'glintsim',
    matches: (p) => p === '/api/simulate' || p.startsWith('/api/simulate/'),
    limit: 5,
    window: '1 h',
    memoryLimit: MEMORY_LIMIT,
    memoryWindowMs: MEMORY_WINDOW_MS,
    message: 'Simulation rate limit reached. Please try again later.',
    retryAfter: '3600',
  },
  {
    // Starting agent races (the Sim Service also limits per email, IP, site and daily spend).
    // Only the exact path: watching a race (/api/race/<id>/events) must never be rate-limited.
    prefix: 'glintrace',
    matches: (p) => p === '/api/race',
    limit: 10,
    window: '1 h',
    memoryLimit: 10,
    memoryWindowMs: MEMORY_WINDOW_MS,
    message: 'Too many race requests. Please try again later.',
    retryAfter: '3600',
  },
  {
    // Hosted MCP: JSON-RPC traffic, some tools run scans and simulations.
    prefix: 'glintmcp',
    matches: (p) => p === '/api/mcp' || p.startsWith('/api/mcp/'),
    limit: 60,
    window: '1 m',
    memoryLimit: 60,
    memoryWindowMs: 60 * 1000,
    message: 'Rate limit exceeded. Max 60 requests per minute.',
    retryAfter: '60',
  },
  {
    // Lead capture (email gate) — generous abuse guard
    prefix: 'glintlead',
    matches: (p) => p === '/api/leads',
    limit: 20,
    window: '1 h',
    memoryLimit: MEMORY_LEAD_LIMIT,
    memoryWindowMs: MEMORY_WINDOW_MS,
    message: 'Too many submissions. Please try again later.',
    retryAfter: '3600',
  },
];

const upstashLimiters = new Map<string, Ratelimit>();

function getUpstashLimiter(rule: LimitRule): Ratelimit | null {
  const cached = upstashLimiters.get(rule.prefix);
  if (cached) return cached;
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    const limiter = new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(rule.limit, rule.window),
      prefix: rule.prefix,
    });
    upstashLimiters.set(rule.prefix, limiter);
    return limiter;
  } catch (e) {
    console.warn(`Failed to initialize Upstash Redis ratelimit (${rule.prefix}):`, e);
    return null;
  }
}

// Simple in-memory fallback for local/dev (not multi-instance safe)
const memoryHits = new Map<string, { count: number; resetAt: number }>();

function memoryLimit(key: string, limit: number, windowMs: number): { success: boolean; remaining: number } {
  const now = Date.now();

  // Periodically sweep expired keys if memoryHits gets large to prevent memory growth
  if (memoryHits.size > 200) {
    memoryHits.forEach((v, k) => {
      if (now > v.resetAt) {
        memoryHits.delete(k);
      }
    });
  }

  let entry = memoryHits.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    memoryHits.set(key, entry);
  }
  entry.count += 1;
  return {
    success: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
  };
}

function getIpFromRequest(request: NextRequest) {
  // glintbase.dev proxies /api/mcp; it forwards the real client IP with a shared secret
  // so proxied users get their own quota instead of sharing the proxy's IP.
  const proxySecret = process.env.MCP_PROXY_SECRET;
  if (proxySecret && request.headers.get('x-glintbase-proxy-secret') === proxySecret) {
    const proxied = request.headers.get('x-glintbase-client-ip')?.trim();
    if (proxied) return `proxy:${proxied}`;
  }

  return (
    // request.ip may be undefined in edge runtimes; keep as first choice when present
    // (Node runtime sets it sometimes, but not guaranteed for edge)
    (request as any).ip ||
    platformClientIp(request.headers) ||
    '127.0.0.1'
  );
}

function rateLimited(rule: LimitRule, headers: Record<string, string>) {
  return NextResponse.json(
    { error: rule.message, code: 'RATE_LIMITED' },
    { status: 429, headers: { 'Access-Control-Allow-Origin': '*', ...headers } }
  );
}

async function applyRule(rule: LimitRule, ip: string): Promise<NextResponse | null> {
  const upstash = getUpstashLimiter(rule);

  // Prefer Upstash when configured. If Upstash call errors, fall back to memory guard.
  if (upstash) {
    try {
      const { success, remaining, reset } = await upstash.limit(ip);
      if (success) return null;
      return rateLimited(rule, {
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Reset': String(reset),
        'X-RateLimit-Backend': 'upstash',
        'Retry-After': rule.retryAfter,
      });
    } catch (err) {
      // Log and gracefully degrade to in-memory guard. This avoids hard-failing all traffic
      // if Upstash has a transient outage.
      console.error(`Upstash ratelimit error (${rule.prefix}), falling back to memory limiter`, { err });
      const { success, remaining } = memoryLimit(`fallback:${rule.prefix}:${ip}`, rule.memoryLimit, rule.memoryWindowMs);
      if (success) return null;
      return rateLimited(rule, {
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Backend': 'memory-fallback',
      });
    }
  }

  // Without Redis: still apply in-memory guard (per instance only)
  const { success, remaining } = memoryLimit(`${rule.prefix}:${ip}`, rule.memoryLimit, rule.memoryWindowMs);
  if (success) return null;
  return rateLimited(rule, {
    'X-RateLimit-Remaining': String(remaining),
    'X-RateLimit-Backend': 'memory',
  });
}

const ARD_URL = `${SITE_URL}/.well-known/ard.json`;

/**
 * Twins with no server-side data, answered by the middleware itself. Next 14.2.35 resets Vary to
 * its RSC headers on every app route (route handlers and rewrites included), which drops
 * `Accept`; a middleware response keeps it. The leaderboard and race twins need server data and
 * stay route handlers.
 */
const STATIC_TWINS: Readonly<Record<string, () => string>> = {
  '/index.md': homeMarkdown,
  '/mcp.md': mcpMarkdown,
  '/tools.md': toolsMarkdown,
  '/simulate.md': simulateMarkdown,
};

function staticTwinResponse(twin: string, page: string): NextResponse | null {
  const render = STATIC_TWINS[twin];
  if (!render) return null;
  const headers = markdownHeaders(twin);
  headers.Vary = PAGE_VARY;
  if (page === '/') headers.Link += `, <${ARD_URL}>; rel="ard"`;
  return new NextResponse(render(), { status: 200, headers });
}

/**
 * Markdown agent view of the main pages. A GET/HEAD whose Accept header prefers text/markdown is
 * rewritten to the page's twin (/index.md, /leaderboard.md, ...); everything else gets the HTML
 * with a `Link: <twin>; rel="alternate"; type="text/markdown"`. Both carry `Vary: Accept`, and the
 * homepage also advertises its ARD manifest (`rel="ard"`).
 */
function negotiatePage(request: NextRequest, path: string): NextResponse | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  // Direct requests for a static twin (/index.md, /mcp.md, ...).
  if (STATIC_TWINS[path]) {
    const page = Object.keys(MARKDOWN_TWINS).find((p) => MARKDOWN_TWINS[p] === path) ?? '/';
    return staticTwinResponse(path, page);
  }
  const twin = MARKDOWN_TWINS[path];
  if (!twin) return null;

  const ard = path === '/' ? `, <${ARD_URL}>; rel="ard"` : '';
  let res: NextResponse;
  if (prefersMarkdown(request.headers.get('accept'))) {
    const direct = staticTwinResponse(twin, path);
    if (direct) return direct;
    const url = request.nextUrl.clone();
    url.pathname = twin;
    res = NextResponse.rewrite(url);
    res.headers.set('Link', `<${SITE_URL}${path}>; rel="canonical"${ard}`);
  } else {
    res = NextResponse.next();
    res.headers.set('Link', `<${SITE_URL}${twin}>; rel="alternate"; type="text/markdown"${ard}`);
    // The homepage is public and credential-free; agents may read it cross-origin.
    if (path === '/') res.headers.set('Access-Control-Allow-Origin', '*');
  }
  res.headers.set('Vary', PAGE_VARY);
  return res;
}

export async function middleware(request: NextRequest) {
  try {
    // CORS preflights are free; don't spend quota on them.
    if (request.method === 'OPTIONS') return NextResponse.next();

    const path = request.nextUrl.pathname;
    const page = negotiatePage(request, path);
    if (page) return page;

    const rule = RULES.find((r) => r.matches(path));
    if (!rule) return NextResponse.next();

    const limited = await applyRule(rule, getIpFromRequest(request));
    return limited ?? NextResponse.next();
  } catch (globalErr) {
    console.error('Unhandled middleware error, bypassing:', globalErr);
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    // Pages with a Markdown twin (content negotiation, see negotiatePage).
    '/',
    '/leaderboard',
    '/race',
    '/mcp',
    '/tools',
    '/simulate',
    // Static Markdown twins answered by the middleware (STATIC_TWINS).
    '/index.md',
    '/mcp.md',
    '/tools.md',
    '/simulate.md',
    // Rate-limited API routes.
    '/api/scan',
    '/api/scan/:path*',
    '/api/simulate',
    '/api/simulate/:path*',
    '/api/race',
    '/api/mcp',
    '/api/mcp/:path*',
    '/api/leads',
  ],
};
