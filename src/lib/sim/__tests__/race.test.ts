import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyRaceEvent, fastestVerified, initialRaceState, type RaceEvent } from '../raceState';
import { hashIdentity, signSimRequest, simServiceConfigured } from '../serviceClient';

const ev = (seq: number, type: string, extra: Record<string, unknown> = {}): RaceEvent => ({ seq, t: seq * 1000, type, ...extra });

describe('race state reducer', () => {
  it('builds lanes from service events and ignores replayed events', () => {
    let s = initialRaceState();
    const events = [
      ev(0, 'race.queued', { position: 1 }),
      ev(1, 'race.started', { site: 'https://acme.test', intent: 'How do I authenticate?', model: 'claude-haiku-5-5', harnesses: [{ id: 'opencode', label: 'OpenCode · Haiku 5.5' }, { id: 'codex', label: 'Codex CLI · Haiku 5.5 via gateway' }] }),
      ev(2, 'run.stage', { harness: 'opencode', stage: 'harness_start' }),
      ev(3, 'http.request', { harness: 'opencode', url: 'https://acme.test/docs?x=1', method: 'GET', status: 200, bytes: 2048, ms: 120, initiator: 'target', challenge: [], blocked: null, error: null }),
      ev(4, 'http.request', { harness: 'opencode', url: 'https://cdn.other.test/a', method: 'GET', status: 404, bytes: 0, ms: 50, initiator: 'external', challenge: [], blocked: null, error: null }),
      ev(5, 'model.call', { harness: 'opencode', inTokens: 100, outTokens: 20, cacheRead: 300, usd: 0.0001 }),
      ev(6, 'tool.call', { harness: 'opencode', tool: 'webfetch', urls: ['https://acme.test/docs'] }),
      ev(7, 'run.finished', { harness: 'opencode', status: 'completed', finalAnswer: 'Use a Bearer token.' }),
      ev(8, 'run.graded', { harness: 'opencode', verdict: 'supported', quote: 'Send your key as Bearer.', sourceUrl: 'https://acme.test/docs', reason: 'ok' }),
    ];
    for (const e of events) s = applyRaceEvent(s, e);
    const replayed = events.reduce(applyRaceEvent, s);
    expect(replayed).toBe(s);

    expect(s.status).toBe('running');
    expect(s.order).toEqual(['opencode', 'codex']);
    const lane = s.lanes.opencode;
    expect(lane.requests.map((r) => [r.path, r.external, r.status])).toEqual([
      ['/docs?x=1', false, 200],
      ['/a', true, 404],
    ]);
    expect(lane).toMatchObject({ modelCalls: 1, tokens: 420, toolCalls: 1, lastTool: 'webfetch https://acme.test/docs', startT: 2000, endT: 7000 });
    expect(lane.run).toEqual({ status: 'completed', finalAnswer: 'Use a Bearer token.' });
    expect(lane.grade?.verdict).toBe('supported');
    expect(s.lanes.codex.stage).toBe('Waiting for a sandbox');
  });

  it('records the finish and picks the fastest verified answer', () => {
    const rows = [
      { harness: 'a', label: 'A', status: 'completed', verdict: 'supported' as const, finalAnswer: 'x', targetRequests: 3, deadEnds: 0, blocked: 0, modelCalls: 4, tokens: 1, usd: 0.01, seconds: 40 },
      { harness: 'b', label: 'B', status: 'completed', verdict: 'supported' as const, finalAnswer: 'x', targetRequests: 8, deadEnds: 0, blocked: 0, modelCalls: 5, tokens: 1, usd: 0.01, seconds: 34 },
      { harness: 'c', label: 'C', status: 'stalled', verdict: 'no_answer' as const, finalAnswer: null, targetRequests: 5, deadEnds: 1, blocked: 0, modelCalls: 4, tokens: 1, usd: 0.01, seconds: 12 },
    ];
    const s = applyRaceEvent(initialRaceState(), ev(0, 'race.finished', { rows, totalUsd: 0.03 }));
    expect(s.status).toBe('finished');
    expect(fastestVerified(s.rows)?.label).toBe('B');
    expect(applyRaceEvent(initialRaceState(), ev(0, 'race.failed', { message: 'restart' })).error).toBe('restart');
  });
});

describe('sim service client', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.SIM_SERVICE_URL = 'http://sim.test';
    process.env.SIM_SHARED_SECRET = 'x'.repeat(40);
  });
  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
  });

  it('signs exactly like the service expects', () => {
    const expected = createHmac('sha256', 'k').update('123.POST./races.{"a":1}').digest('hex');
    expect(signSimRequest('k', '123', 'post', '/races', '{"a":1}')).toBe(expected);
  });

  it('hashes identities with the secret and never returns the raw value', () => {
    const h = hashIdentity('email', ' Me@Example.com ');
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).toBe(hashIdentity('email', 'me@example.com'));
    expect(h).not.toBe(hashIdentity('ip', 'me@example.com'));
  });

  it('is off unless both the URL and a long secret are set', () => {
    expect(simServiceConfigured()).toBe(true);
    process.env.SIM_SHARED_SECRET = 'short';
    expect(simServiceConfigured()).toBe(false);
  });
});

describe('POST /api/race', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
    vi.resetModules();
  });

  const call = async (body: unknown) => {
    const { POST } = await import('@/app/api/race/route');
    return POST(new Request('http://localhost/api/race', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': '203.0.113.9' } }));
  };

  it('returns 503 when the service is not configured', async () => {
    delete process.env.SIM_SERVICE_URL;
    expect((await call({ site: 'acme.test', intent: 'How do I authenticate?', email: 'a@b.co' })).status).toBe(503);
  });

  it('requires a valid email and sends only hashed identities to the service', async () => {
    process.env.SIM_SERVICE_URL = 'http://sim.test';
    process.env.SIM_SHARED_SECRET = 'y'.repeat(40);
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect((await call({ site: 'acme.test', intent: 'How do I authenticate?', email: 'nope' })).status).toBe(400);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true, raceId: 'abcdef1234567890', cached: false, position: 0 }), { status: 202 }));
    const res = await call({ site: 'acme.test', intent: 'How do I authenticate?', email: 'Dev@Acme.test' });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ raceId: 'abcdef1234567890', cached: false, position: 0 });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://sim.test/races');
    const sent = String(init.body);
    expect(sent).not.toContain('dev@acme.test');
    expect(sent).not.toContain('203.0.113.9');
    expect(JSON.parse(sent).emailHash).toMatch(/^[a-f0-9]{64}$/);
    expect((init.headers as Record<string, string>)['x-glintbase-signature']).toMatch(/^[a-f0-9]{64}$/);
  });

  it('passes the service limit message through', async () => {
    process.env.SIM_SERVICE_URL = 'http://sim.test';
    process.env.SIM_SHARED_SECRET = 'y'.repeat(40);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: "You've used your 2 live races for today.", reason: 'email_limit' }), { status: 429 }));
    const res = await call({ site: 'acme.test', intent: 'How do I authenticate?', email: 'dev@acme.test' });
    expect(res.status).toBe(429);
    expect((await res.json()).reason).toBe('email_limit');
  });
});
