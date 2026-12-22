import { describe, it, expect } from 'vitest';
import { POST } from '../route';

const post = (body: unknown, ip = '203.0.113.21') =>
  POST(
    new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }) as any
  );

const call = (name: string, args: Record<string, unknown>) =>
  post({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } }, '203.0.113.22');

describe('/api/mcp JSON-RPC envelope', () => {
  it('rejects a batch with -32600', async () => {
    const res = await post([{ jsonrpc: '2.0', id: 1, method: 'ping' }]);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error.code).toBe(-32600);
    expect(json.id).toBeNull();
  });

  it('rejects a request without "jsonrpc": "2.0"', async () => {
    const json = await (await post({ id: 4, method: 'ping' })).json();
    expect(json.error.code).toBe(-32600);
    expect(json.id).toBe(4);
  });

  it('still answers a well-formed ping', async () => {
    const json = await (await post({ jsonrpc: '2.0', id: 5, method: 'ping' })).json();
    expect(json.result).toEqual({});
  });

  it('unknown tool is -32602, not -32601', async () => {
    const json = await (await call('does_not_exist', {})).json();
    expect(json.error.code).toBe(-32602);
  });
});

describe('/api/mcp target policy', () => {
  for (const target of ['http://localhost:3000', 'http://127.0.0.1', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.5', 'not a url']) {
    it(`refuses ${target} without probing it`, async () => {
      const json = await (await call('get_score', { target })).json();
      expect(json.error?.code).toBe(-32602);
      expect(JSON.stringify(json)).not.toContain('.com"');
    });
  }

  it('refuses an unknown simulate_flight persona', async () => {
    const json = await (await call('simulate_flight', { target: 'https://example.com', persona: 'gpt-9' })).json();
    expect(json.error?.code).toBe(-32602);
  });
});
