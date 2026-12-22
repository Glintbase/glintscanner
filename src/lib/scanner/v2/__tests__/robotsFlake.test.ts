import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fetchModule from '../fetchResource';
import { probeDiscovery, isTransientStatus } from '../probes/discovery';

const ROBOTS = 'User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\n';

/** robots.txt answers with `robotsReplies` in order (then 404s); every other URL 404s. */
function mockRobots(robotsReplies: Array<Partial<fetchModule.FetchResourceResult>>) {
  let robotsCalls = 0;
  const spy = vi.spyOn(fetchModule, 'fetchResource').mockImplementation(async (url: string) => {
    if (url.endsWith('/robots.txt')) {
      const r = robotsReplies[robotsCalls++] ?? { ok: false, httpStatus: 404 };
      return { status: r.ok ? 'ok' : 'unreachable', url, ...r } as fetchModule.FetchResourceResult;
    }
    return { ok: false, status: 'unreachable', url, httpStatus: 404 } as fetchModule.FetchResourceResult;
  });
  return { spy, calls: () => robotsCalls };
}

const check = (checks: Array<{ checkId: string; status: string }>, id: string) => checks.find((c) => c.checkId === id)!;

describe('robots.txt transient failures (ars-3.4.1)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('classifies transient statuses', () => {
    expect([0, 429, 500, 503].every(isTransientStatus)).toBe(true);
    expect([200, 301, 403, 404].some(isTransientStatus)).toBe(false);
  });

  it('retries once after a dropped request and scores the real file', async () => {
    const m = mockRobots([{ ok: false, httpStatus: 0 }, { ok: true, httpStatus: 200, body: ROBOTS, contentType: 'text/plain' }]);
    const { checks, robotsPolicy } = await probeDiscovery('https://flaky.example.com');
    expect(m.calls()).toBe(2);
    expect(robotsPolicy.found).toBe(true);
    expect(check(checks, 'robots-ai-policy-quality').status).toBe('pass');
  });

  it('skips (not observed) when both attempts fail, instead of scoring robots.txt as missing', async () => {
    mockRobots([{ ok: false, httpStatus: 0 }, { ok: false, httpStatus: 503 }]);
    const { checks } = await probeDiscovery('https://down.example.com');
    expect(check(checks, 'robots-ai-policy-quality').status).toBe('skip');
    expect(check(checks, 'robots-oai-searchbot').status).toBe('skip');
  });

  it('a real 404 is still "no robots.txt" and is not retried', async () => {
    const m = mockRobots([{ ok: false, httpStatus: 404 }]);
    const { checks } = await probeDiscovery('https://none.example.com');
    expect(m.calls()).toBe(1);
    expect(check(checks, 'robots-ai-policy-quality').status).toBe('warn');
  });
});
