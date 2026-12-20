/**
 * ARS 3.4 release decisions (src/lib/scanner/scoringPolicy.ts): each tested both ways, and
 * S8 request signing. Tests flip SCORING_POLICY and restore it afterwards.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { generateKeyPairSync, createPublicKey } from 'node:crypto';
import * as fetchModule from '../fetchResource';
import { fetchResource, SCANNER_USER_AGENTS, runWithScannerIdentity } from '../fetchResource';
import { SCORING_POLICY, type ScoringPolicy } from '../../scoringPolicy';
import { probeMcpServer } from '../mcpProbe';
import { probeUsability } from '../probes/usability';
import { probeDiscovery } from '../probes/discovery';
import { runArs3ProbesDetailed } from '../probes/index';
import { getAllChecks } from '../probes/registry';
import { REMOVED_IN_ARS_3_4 } from '../probes/removedChecks';
import {
  signatureHeaders, verifySignatureHeaders, jwkThumbprint, publicJwkOf, keyDirectory,
  resetScannerSigningKey, requestSignatureHeaders, scannerSigningKey, SIGNATURE_AGENT,
} from '../webBotAuth';
import { GET as keyDirectoryRoute } from '@/app/.well-known/http-message-signatures-directory/route';

const DEFAULTS: ScoringPolicy = { ...SCORING_POLICY, restoreRemovedChecks: [...SCORING_POLICY.restoreRemovedChecks] };
const setPolicy = (p: Partial<ScoringPolicy>) => Object.assign(SCORING_POLICY, p);

afterEach(() => {
  Object.assign(SCORING_POLICY, DEFAULTS);
  delete process.env.SCANNER_SIGNING_KEY;
  resetScannerSigningKey();
  vi.restoreAllMocks();
});

type Handler = (url: string, opts: any) => Partial<fetchModule.FetchResourceResult> | undefined;
function mockFetch(handler: Handler) {
  return vi.spyOn(fetchModule, 'fetchResource').mockImplementation(async (url: string, opts: any = {}) => {
    const r = handler(url, opts);
    if (r) return { ok: true, status: 'ok', url, httpStatus: 200, ...r } as fetchModule.FetchResourceResult;
    return { ok: false, status: 'unreachable', url, httpStatus: 404 } as fetchModule.FetchResourceResult;
  });
}
const byId = (checks: { checkId: string }[]) => new Map(checks.map((c: any) => [c.checkId, c]));

describe('ARS 3.4 ships the decisions of 2026-12-17', () => {
  it('canary-only MCP, plain-JSON ARD counted with a warning, UA 3.6, nothing restored, signing on', () => {
    expect(DEFAULTS).toEqual({ mcpToolCalls: 'canary-only', ardRequireMediaType: false, scannerUaVersion: '3.6', restoreRemovedChecks: [], signRequests: true });
  });

  it('decision 3: the agent user agent carries the policy version', () => {
    expect(SCANNER_USER_AGENTS.agent).toBe(`Mozilla/5.0 (compatible; GlintbaseScanner/${SCORING_POLICY.scannerUaVersion}; +https://glintbase.dev/research/bot)`);
  });
});

// ---------------------------------------------------------------------------
// Decision 1: MCP tool calls
// ---------------------------------------------------------------------------
function legacyServer(onCall?: (toolName: string) => void) {
  const methods: string[] = [];
  mockFetch((url, o) => {
    if (url !== 'https://acme.dev/mcp') return undefined;
    if (o.method !== 'POST') return { ok: false, httpStatus: 405 };
    const body = JSON.parse(o.body);
    methods.push(body.method);
    if (body.method === 'tools/call') onCall?.(body.params.name);
    const reply = (p: any) => ({ body: JSON.stringify({ jsonrpc: '2.0', id: body.id, ...p }) });
    if (body.method === 'initialize') return reply({ result: { protocolVersion: '2025-11-25', capabilities: { tools: {} } } });
    if (body.method === 'tools/list') return reply({ result: { tools: [{ name: 'get_status', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }] } });
    if (body.method === 'tools/call') return reply(body.params.name === 'get_status' ? { result: { content: [{ type: 'text', text: 'ok' }] } } : { error: { code: -32602, message: 'Unknown tool' } });
    return reply({ error: { code: -32601, message: 'Method not found' } });
  });
  return methods;
}

describe('decision 1: MCP tool calls', () => {
  it('the default (canary-only) sends only the unknown-tool canary, never a real tool', async () => {
    const calls: string[] = [];
    const methods = legacyServer((name) => calls.push(name));
    const live = await probeMcpServer('https://acme.dev/mcp');
    expect(methods.filter((m) => m === 'tools/call')).toHaveLength(1);
    expect(calls).toEqual(['__glintbase_canary_invalid_tool_probe__']);
    expect(calls).not.toContain('get_status');
    expect(live.toolCallsAllowed).toBe(false);
    expect(live.canaryAllowed).toBe(true);
    expect(live.inChannelErrorsVerified).toBe(true);
    expect(live.safeCallTool).toBeUndefined();
  });

  it('canary-only scores mcp-error-reporting and skips mcp-honest-schemas', async () => {
    legacyServer();
    const c = byId((await probeUsability('https://acme.dev', { kind: 'product' })).checks);
    expect(c.get('mcp-error-reporting')).toMatchObject({ status: 'pass' });
    expect(c.get('mcp-honest-schemas')).toMatchObject({ status: 'skip' });
    expect(c.get('mcp-honest-schemas')!.message).toMatch(/never calls a real tool/);
  });

  it('readonly-tools (ARS 3.3 behaviour) calls the read-only tool and the canary', async () => {
    setPolicy({ mcpToolCalls: 'readonly-tools' });
    const methods = legacyServer();
    const live = await probeMcpServer('https://acme.dev/mcp');
    expect(methods.filter((m) => m === 'tools/call')).toHaveLength(2);
    expect(live.toolCallsAllowed).toBe(true);
    expect(live.safeCallTool).toBe('get_status');
  });

  it('protocol-only never sends tools/call and reports both checks as not observed', async () => {
    setPolicy({ mcpToolCalls: 'protocol-only' });
    const methods = legacyServer();
    const u = await probeUsability('https://acme.dev', { kind: 'product' });
    expect(methods).not.toContain('tools/call');
    expect(methods).toEqual(expect.arrayContaining(['initialize', 'tools/list']));
    const c = byId(u.checks);
    expect(c.get('mcp-error-reporting')).toMatchObject({ status: 'skip', earnedPoints: 0 });
    expect(c.get('mcp-honest-schemas')).toMatchObject({ status: 'skip' });
    expect(c.get('mcp-error-reporting')!.message).toMatch(/protocol-only/);
    expect(c.get('mcp-honest-schemas')!.message).toMatch(/never calls a real tool/);
    expect(c.get('mcp-tools-listing')!.status).toBe('pass');
  });
});

// ---------------------------------------------------------------------------
// Decision 2: ARD media type
// ---------------------------------------------------------------------------
describe('decision 2: ARD served as application/json', () => {
  const ARD = JSON.stringify({ entries: [{ identifier: 'https://a.dev/mcp', displayName: 'A', type: 'application/mcp-server-card+json', url: 'https://a.dev/mcp/server-card' }] });
  const serve = (contentType: string) => mockFetch((url) => (url === 'https://a.dev/.well-known/ard.json' ? { body: ARD, contentType } : undefined));

  it('counts it with a warning by default', async () => {
    serve('application/json');
    const c = byId((await probeDiscovery('https://a.dev')).checks).get('ard-catalog')!;
    expect(c.status).toBe('pass');
    expect(c.message).toMatch(/warning: served as application\/json/);
    expect(c.evidence.ardMediaTypeWarning).toBe(true);
  });

  it('does not count it when the media type is required', async () => {
    setPolicy({ ardRequireMediaType: true });
    serve('application/json');
    const checks = byId((await probeDiscovery('https://a.dev')).checks);
    expect(checks.get('ard-catalog')!.status).toBe('warn');
    expect(checks.get('ard-catalog')!.message).toMatch(/not application\/ard\+json/);
    expect(checks.get('ard-entries-valid')!.status).toBe('warn');
  });

  it('counts application/ard+json either way', async () => {
    setPolicy({ ardRequireMediaType: true });
    serve('application/ard+json');
    expect(byId((await probeDiscovery('https://a.dev')).checks).get('ard-catalog')!.status).toBe('pass');
  });
});

// ---------------------------------------------------------------------------
// Decision 4: restore removed checks
// ---------------------------------------------------------------------------
describe('decision 4: restoring checks removed in 3.4', () => {
  it('holds the 15 removed definitions, none in the 3.4 registry', () => {
    expect(REMOVED_IN_ARS_3_4).toHaveLength(15);
    const ids = new Set(getAllChecks().map((c) => c.id));
    for (const c of REMOVED_IN_ARS_3_4) expect(ids.has(c.id), c.id).toBe(false);
  });

  it('registers and reports restored checks as never measured, without changing the score', async () => {
    mockFetch((url) => (url === 'https://r.dev' ? { body: '<html><body><h1>R</h1><p>' + 'Docs text. '.repeat(80) + '</p></body></html>' } : undefined));
    const before = (await runArs3ProbesDetailed('https://r.dev')).scorecard;

    setPolicy({ restoreRemovedChecks: ['http2-support', 'brand-search-accuracy'] });
    expect(getAllChecks()).toHaveLength(126);
    const after = (await runArs3ProbesDetailed('https://r.dev')).scorecard;
    const r = byId(after.results);
    expect(r.get('http2-support')).toMatchObject({ status: 'na', earnedPoints: 0 });
    expect(r.get('brand-search-accuracy')).toMatchObject({ status: 'na' });
    expect(after.score).toBe(before.score);
    // Restored base points are registered but never verified, so coverage drops as in 3.3.
    expect(after.evidence!.baseCoverage).toBeLessThan(before.evidence!.baseCoverage);
  });
});

// ---------------------------------------------------------------------------
// S8: Web Bot Auth signing
// ---------------------------------------------------------------------------
describe('S8: Web Bot Auth request signing', () => {
  let pem: string;
  beforeEach(() => {
    pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  });

  it('signs @authority and signature-agent and verifies only for the same host', () => {
    process.env.SCANNER_SIGNING_KEY = pem;
    const key = scannerSigningKey()!;
    const h = signatureHeaders(key, 'https://www.example.com/path?q=1', Date.UTC(2026, 11, 17), 'bm9uY2U=');
    expect(h['Signature-Agent']).toBe(`sig1="${SIGNATURE_AGENT}"`);
    expect(h['Signature-Input']).toMatch(/^sig1=\("@authority" "signature-agent";key="sig1"\);created=\d+;expires=\d+;keyid="[\w-]+";alg="ed25519";nonce="bm9uY2U=";tag="web-bot-auth"$/);
    const pub = createPublicKey(key);
    expect(verifySignatureHeaders(pub, 'https://www.example.com/other', h)).toBe(true);
    expect(verifySignatureHeaders(pub, 'https://example.org/', h)).toBe(false);
    // keyid is the RFC 7638 thumbprint of the public JWK in the directory.
    expect(h['Signature-Input']).toContain(`keyid="${jwkThumbprint(publicJwkOf(key))}"`);
    expect(keyDirectory(key).keys[0]).toMatchObject({ kty: 'OKP', crv: 'Ed25519', kid: jwkThumbprint(publicJwkOf(key)), use: 'sig' });
  });

  it('uses a 64-byte nonce by default', () => {
    process.env.SCANNER_SIGNING_KEY = pem;
    const nonce = signatureHeaders(scannerSigningKey()!, 'https://a.dev/')['Signature-Input'].match(/nonce="([^"]+)"/)![1];
    expect(Buffer.from(nonce, 'base64')).toHaveLength(64);
  });

  it('signs only when the switch is on and a key is set', () => {
    // Switch on (the 3.4 default) but no key configured: nothing is signed.
    expect(requestSignatureHeaders('https://a.dev/')).toEqual({});
    process.env.SCANNER_SIGNING_KEY = pem;
    resetScannerSigningKey();
    expect(Object.keys(requestSignatureHeaders('https://a.dev/'))).toEqual(['Signature-Agent', 'Signature-Input', 'Signature']);
    setPolicy({ signRequests: false });
    expect(requestSignatureHeaders('https://a.dev/')).toEqual({});
  });

  it('fetchResource signs each request as the declared agent, never as the browser identity', async () => {
    process.env.SCANNER_SIGNING_KEY = pem;
    setPolicy({ signRequests: true });
    const seen: Array<Record<string, string>> = [];
    globalThis.fetch = (async (_u: any, init: any) => {
      seen.push(init.headers);
      return new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } });
    }) as typeof fetch;
    await fetchResource('https://signed.example.com/');
    await runWithScannerIdentity('browser', () => fetchResource('https://signed.example.com/'));
    expect(seen[0]['Signature-Agent']).toBe(`sig1="${SIGNATURE_AGENT}"`);
    expect(seen[0].Signature).toMatch(/^sig1=:[A-Za-z0-9+/=]+:$/);
    expect(seen[1].Signature).toBeUndefined();
  });

  it('serves the key directory only when a key is configured', async () => {
    expect((await keyDirectoryRoute()).status).toBe(404);
    process.env.SCANNER_SIGNING_KEY = pem.replace(/\n/g, '\\n');
    resetScannerSigningKey();
    const res = await keyDirectoryRoute();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/http-message-signatures-directory+json');
    const body = await res.json();
    expect(body.keys).toHaveLength(1);
    expect(JSON.stringify(body)).not.toMatch(/"d"/); // never the private part
  });
});
