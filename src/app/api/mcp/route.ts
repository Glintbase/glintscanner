import { NextRequest } from 'next/server';
import { runArs3Probes } from '@/lib/scanner/v2/probes';
import { getAllChecks } from '@/lib/scanner/v2/probes/registry';
import { ARS_LABEL, ARS_SCORE_VERSION, GLINTBASE_VERSION } from '@/lib/scanner/version';
import { E2BRunner } from '@/lib/scanner/simulator/e2bRunner';
import { generateJourneyTreeSvg, svgToBase64, generateJourneyMermaid, generateFlightHud } from '@/lib/scanner/simulator/journeyTreeSvg';
import { deflateSync } from 'node:zlib';
import { BUNDLED_SKILLS, BundledSkill } from '@/lib/scanner/mcp/skills';
import { platformClientIp } from '@/lib/clientIp';
import { validateScanUrl, policyToErrorCode } from '@/lib/scanner/v2/urlPolicy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// In-memory active SSE session map
interface SseSession {
  controller: ReadableStreamDefaultController;
  createdAt: number;
}
const activeSessions = new Map<string, SseSession>();

// Cleanup stale sessions (>30 min) lazily
function cleanupStaleSessions() {
  const now = Date.now();
  for (const [id, session] of activeSessions.entries()) {
    if (now - session.createdAt > 30 * 60 * 1000) {
      try {
        session.controller.close();
      } catch {}
      activeSessions.delete(id);
    }
  }
}

// Bearer tokens and ?key= are not validated anywhere, so they must not bypass limits.
// Prefer the platform-set header; only the first x-forwarded-for hop is client-supplied-safe on Vercel.
/** tools/call names whose required "target" argument is a URL to probe. */
const TARGET_TOOLS = new Set(['get_score', 'audit', 'simulate_flight', 'discover_surfaces']);

/** Labels accepted by glintbase_simulate_flight's `persona` (must match TOOLS_MANIFEST). */
const SIMULATE_PERSONAS = ['claude-code', 'cursor', 'perplexity', 'openclaw', 'hermes', 'opencode'];

/**
 * Validates a tool's target with the same URL and SSRF policy as POST /api/scan.
 * Never rewrites or guesses a host: "http://localhost:3000" or "not a url" are refused,
 * not turned into "http://.com" and scored.
 */
function checkToolTarget(raw: string): { ok: true; url: string } | { ok: false; code: string; message: string } {
  const policy = validateScanUrl(raw);
  if (!policy.ok || !policy.url) {
    return { ok: false, code: policyToErrorCode(policy.code), message: policy.message || 'Invalid target URL' };
  }
  const parsed = new URL(policy.url);
  // Keep the familiar origin form ("https://example.com") for a bare host.
  const url = parsed.pathname === '/' && !parsed.search ? parsed.origin : policy.url;
  return { ok: true, url };
}

function jsonRpcError(id: unknown, code: number, message: string, status = 400): Response {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  });
}

function getClientIp(req: NextRequest): string {
  return platformClientIp(req.headers) || '127.0.0.1';
}

// Simple sliding window rate limiter (60 requests per minute per IP)
const ipRequestHistory = new Map<string, number[]>();
function checkRateLimit(ip: string, limit = 60, windowMs = 60 * 1000): boolean {
  const now = Date.now();
  const history = ipRequestHistory.get(ip) || [];
  const valid = history.filter(t => now - t < windowMs);
  valid.push(now);
  ipRequestHistory.set(ip, valid);
  return valid.length <= limit;
}

/**
 * Fuzzy skill resolver supporting aliases, prefixes, and partial matches
 */
function resolveSkill(nameOrQuery?: string): BundledSkill | undefined {
  if (!nameOrQuery) return BUNDLED_SKILLS['glintbase-agent-readiness'];
  const q = nameOrQuery.toLowerCase().trim().replace(/^skill:\/\/glintbase\//, '').replace(/^glintbase-/, '');

  if (BUNDLED_SKILLS[nameOrQuery]) return BUNDLED_SKILLS[nameOrQuery];
  if (BUNDLED_SKILLS[`glintbase-${q}`]) return BUNDLED_SKILLS[`glintbase-${q}`];
  if (BUNDLED_SKILLS[q]) return BUNDLED_SKILLS[q];

  for (const [key, skill] of Object.entries(BUNDLED_SKILLS)) {
    const k = key.toLowerCase();
    const t = skill.title.toLowerCase();
    if (k.includes(q) || q.includes(k) || t.includes(q) || skill.tags.some(tag => tag.includes(q))) {
      return skill;
    }
  }
  return undefined;
}

const TOOLS_MANIFEST = [
  {
    name: 'glintbase_audit',
    description: 'Execute a full ARS 3.4 agent-readiness audit on a target URL. Probes Discovery, Access, Usability and Payments; checks that cannot be verified are reported as skipped and excluded from the score.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Target URL to audit (e.g. "https://docs.stripe.com")' },
      },
      required: ['target'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        score: { type: 'number' },
        grade: { type: 'string' },
        archetype: { type: 'object' },
        layers: { type: 'object' },
        passedChecks: { type: 'number' },
        totalChecks: { type: 'number' },
        remediations: { type: 'array' },
      },
      required: ['target', 'score', 'grade', 'layers'],
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
  {
    name: 'glintbase_get_score',
    description: 'Fetch ultra-compact ARS 3.4 score card (<200 tokens). Ideal for quick checks and CI status monitoring without burning agent context.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Target URL to evaluate (e.g. "https://docs.github.com")' },
      },
      required: ['target'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        score: { type: 'number' },
        grade: { type: 'string' },
        archetype: { type: 'string' },
        layers: { type: 'object' },
      },
      required: ['target', 'score', 'grade', 'layers'],
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
  {
    name: 'glintbase_simulate_flight',
    description: 'Preview how agent-ready a site is for navigation: fetches the homepage and checks the standard agent files (llms.txt, openapi.json, robots.txt, auth.md). Every status, size and time is measured; tokens are estimated from response size. No agent runs in this preview. Returns a Mermaid diagram, a summary and a replay link.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Target URL (e.g. "https://stripe.com")' },
        persona: { type: 'string', enum: ['claude-code', 'cursor', 'perplexity', 'openclaw', 'hermes', 'opencode'], description: 'Label for the replay view only; it does not change the preview checks (default: claude-code)' },
        intent: { type: 'string', description: 'What an agent would be trying to do; used to decide which fixes are relevant' },
      },
      required: ['target'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        persona: { type: 'string' },
        target: { type: 'string' },
        mode: { type: 'string', enum: ['preview'] },
        outcome: { type: 'string', enum: ['completed', 'blocked'] },
        success: { type: 'boolean' },
        totalHops: { type: 'number' },
        totalTokensBurned: { type: 'number' },
        tokenBasis: { type: 'string' },
        agentFilesFound: { type: 'number' },
        agentFilesChecked: { type: 'number' },
        replayUrl: { type: 'string' },
        failureBottleneck: { type: 'string' },
      },
      required: ['target', 'mode', 'outcome', 'success', 'totalTokensBurned', 'replayUrl'],
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
  {
    name: 'glintbase_discover_surfaces',
    description: 'Discover machine-readable entrypoints (robots.txt, llms.txt, ard.json, auth.md, OpenAPI, sitemap). Probes availability, syntax, and compliance.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Target URL to inspect (e.g. "https://docs.stripe.com")' },
      },
      required: ['target'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        discoveredSurfacesCount: { type: 'number' },
        totalSurfaceTypes: { type: 'number' },
        surfaces: { type: 'object' },
        summary: { type: 'string' },
      },
      required: ['target', 'surfaces', 'discoveredSurfacesCount'],
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
  {
    name: 'glintbase_get_skill',
    description: 'Retrieve full markdown skill playbook for agent readiness (e.g. "agent-readiness", "living-artifacts-architect", "agent-auth-handbook", "mcp-server-hardening").',
    inputSchema: {
      type: 'object',
      properties: {
        skillName: { type: 'string', description: 'Skill name or query (e.g. "agent-readiness", "living-artifacts", "auth", "mcp")' },
      },
      required: ['skillName'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        skill: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        uri: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['skill', 'title', 'content'],
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      destructiveHint: false,
    },
  },
];

const PROMPTS_MANIFEST = Object.values(BUNDLED_SKILLS).map(skill => ({
  name: `optimize_${skill.name.replace(/^glintbase-/, '')}`,
  description: skill.description,
  arguments: [
    {
      name: 'target',
      description: 'Target URL or codebase repository to optimize',
      required: false,
    },
    {
      name: 'notes',
      description: 'Specific context, framework (e.g. Next.js, FastAPI), or constraints',
      required: false,
    },
  ],
}));

// Dual-era MCP (spec 2026-07-28, basic/versioning): modern requests carry the version in _meta
// and are served statelessly; an `initialize` request selects legacy semantics.
const MODERN_PROTOCOL_VERSION = '2026-07-28';
const LEGACY_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORTED_PROTOCOL_VERSIONS = [MODERN_PROTOCOL_VERSION, ...LEGACY_PROTOCOL_VERSIONS];
const SERVER_CAPABILITIES = {
  tools: { listChanged: false },
  prompts: { listChanged: false },
  resources: { subscribe: false, listChanged: false },
  logging: {},
};
const SERVER_INSTRUCTIONS =
  'Glintbase scores how ready a website, API or MCP server is for AI agents (Agent Readiness Score). Call audit or get_score with a URL.';

/** Protocol version a modern request declares (per-request _meta, else the MCP-Protocol-Version header). */
function modernRequestVersion(params: any, req: NextRequest): string | undefined {
  const fromMeta = params?._meta?.['io.modelcontextprotocol/protocolVersion'];
  if (typeof fromMeta === 'string') return fromMeta;
  const header = req.headers.get('mcp-protocol-version');
  return header && !LEGACY_PROTOCOL_VERSIONS.includes(header) ? header : undefined;
}

const RESOURCES_MANIFEST = [
  ...Object.values(BUNDLED_SKILLS).map(skill => ({
    uri: skill.uri,
    name: skill.title,
    description: skill.description,
    mimeType: 'text/markdown',
  })),
  {
    uri: 'glintbase://schemas/ars3-spec',
    name: 'ARS 3.4 Check Registry Specification',
    description: 'ARS 3.4 check registry across 4 layers (Discovery, Access, Usability, Payments)',
    mimeType: 'application/json',
  },
  {
    uri: 'glintbase://standards/auth-contract',
    name: 'RFC 9728 Machine Auth Contract Template',
    description: 'WorkOS machine-to-machine authentication template for auth.md',
    mimeType: 'text/markdown',
  },
];

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, DELETE',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-MCP-Version, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id',
    },
  });
}

export async function GET(req: NextRequest) {
  try {
    cleanupStaleSessions();
    const url = new URL(req.url);
    const ip = getClientIp(req);

  if (!checkRateLimit(ip)) {
    return new Response(JSON.stringify({ error: 'Rate limit exceeded. Max 60 requests per minute.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  const accept = req.headers.get('accept') || '';
  const isSse = accept.includes('text/event-stream') || url.searchParams.get('transport') === 'sse';

  if (!isSse) {
    // Return server description and connection instructions
    return new Response(
      JSON.stringify(
        {
          status: 'ok',
          server: 'glintbase-hosted-mcp',
          version: GLINTBASE_VERSION,
          protocol: MODERN_PROTOCOL_VERSION,
          supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
          serverCard: 'https://scan.glintbase.dev/api/mcp/server-card',
          description: 'Hosted Glintbase MCP Endpoint for AI Agents (Claude Desktop, Cursor, Windsurf, ChatGPT)',
          endpoint: 'https://scan.glintbase.dev/api/mcp',
          supportedTools: TOOLS_MANIFEST.map(t => t.name),
          supportedPrompts: PROMPTS_MANIFEST.map(p => p.name),
          supportedResources: RESOURCES_MANIFEST.map(r => r.uri),
          instructions: {
            claudeDesktop: {
              url: 'https://scan.glintbase.dev/api/mcp',
            },
            cursor: {
              url: 'https://scan.glintbase.dev/api/mcp',
            },
          },
        },
        null,
        2
      ),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      }
    );
  }

  // Handle SSE handshake
  const sessionId = crypto.randomUUID();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      activeSessions.set(sessionId, { controller, createdAt: Date.now() });

      // Send initial endpoint event
      const endpointData = `/api/mcp?sessionId=${sessionId}`;
      controller.enqueue(encoder.encode(`event: endpoint\ndata: ${endpointData}\n\n`));

      // Keep-alive ping interval
      const pingInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          clearInterval(pingInterval);
        }
      }, 20000);

      req.signal.addEventListener('abort', () => {
        clearInterval(pingInterval);
        activeSessions.delete(sessionId);
      });
    },
    cancel() {
      activeSessions.delete(sessionId);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    },
  });
  } catch (err: any) {
    console.error('[MCP_GET_ERROR]', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    cleanupStaleSessions();
    const url = new URL(req.url);
    const ip = getClientIp(req);

    if (!checkRateLimit(ip)) {
      return new Response(JSON.stringify({ error: 'Rate limit exceeded. Max 60 requests per minute.' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  // JSON-RPC envelope: one request object per POST, with "jsonrpc": "2.0".
  if (Array.isArray(body)) {
    return jsonRpcError(null, -32600, 'Invalid Request: batch requests are not supported; send one JSON-RPC object per request');
  }
  if (!body || typeof body !== 'object' || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    return jsonRpcError(body && typeof body === 'object' ? body.id : null, -32600, 'Invalid Request: expected a JSON-RPC 2.0 object with "jsonrpc": "2.0" and a string "method"');
  }

  const sessionId = url.searchParams.get('sessionId') || body.sessionId;
  const id = body.id ?? null;
  const method = body.method;
  const params = body.params || {};

  let rpcResponse: any;
  const requestedModern = method === 'initialize' ? undefined : modernRequestVersion(params, req);

  if (requestedModern && requestedModern !== MODERN_PROTOCOL_VERSION && !LEGACY_PROTOCOL_VERSIONS.includes(requestedModern)) {
    // UnsupportedProtocolVersionError: the client retries with a version from `supported`.
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32022,
        message: 'Unsupported protocol version',
        data: { supported: SUPPORTED_PROTOCOL_VERSIONS, requested: requestedModern },
      },
    };
  } else if (method === 'server/discover') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {
        resultType: 'complete',
        supportedVersions: SUPPORTED_PROTOCOL_VERSIONS,
        capabilities: SERVER_CAPABILITIES,
        _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'glintbase', version: GLINTBASE_VERSION } },
        instructions: SERVER_INSTRUCTIONS,
      },
    };
  } else if (method === 'initialize') {
    // Legacy handshake: echo a supported legacy revision, else offer the newest one.
    const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: LEGACY_PROTOCOL_VERSIONS.includes(requested) ? requested : LEGACY_PROTOCOL_VERSIONS[0],
        capabilities: SERVER_CAPABILITIES,
        serverInfo: {
          name: 'glintbase',
          version: GLINTBASE_VERSION,
        },
        instructions: SERVER_INSTRUCTIONS,
      },
    };
  } else if (method === 'notifications/initialized') {
    return new Response(null, { status: 204 });
  } else if (method === 'ping') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {},
    };
  } else if (method === 'logging/setLevel') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {},
    };
  } else if (method === 'prompts/list') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {
        prompts: PROMPTS_MANIFEST,
      },
    };
  } else if (method === 'prompts/get') {
    const promptName = params.name || '';
    const cleanName = promptName.replace(/^optimize_/, '').toLowerCase();
    const skill = resolveSkill(cleanName);

    if (skill) {
      const target = params.arguments?.target || 'the target codebase or API';
      const notes = params.arguments?.notes || '';
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        result: {
          description: skill.description,
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `You are executing the Glintbase ARS 3.4 Playbook: **${skill.title}**.\n\nTarget: ${target}\n${notes ? `Notes: ${notes}\n` : ''}\n## Playbook Reference Manual\n\n${skill.content}`,
              },
            },
          ],
        },
      };
    } else {
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Prompt "${promptName}" not found` },
      };
    }
  } else if (method === 'resources/list') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {
        resources: RESOURCES_MANIFEST,
      },
    };
  } else if (method === 'resources/templates/list') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {
        resourceTemplates: [],
      },
    };
  } else if (method === 'resources/read') {
    const uri = params.uri || '';
    const matchedSkill = Object.values(BUNDLED_SKILLS).find(
      s => s.uri === uri || uri.endsWith(s.name) || uri.includes(s.name.replace('glintbase-', ''))
    );

    if (matchedSkill) {
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'text/markdown',
              text: matchedSkill.content,
            },
          ],
        },
      };
    } else if (uri === 'glintbase://schemas/ars3-spec') {
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(
                {
                  specification: ARS_LABEL,
                  version: ARS_SCORE_VERSION,
                  totalChecks: getAllChecks().length,
                  layers: ['discovery', 'access', 'usability', 'payments'],
                },
                null,
                2
              ),
            },
          ],
        },
      };
    } else if (uri === 'glintbase://standards/auth-contract') {
      const authSkill = BUNDLED_SKILLS['agent-auth-handbook'];
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri,
              mimeType: 'text/markdown',
              text: authSkill?.content || '# Machine Auth Contract\nRefer to RFC 9728 & auth.md',
            },
          ],
        },
      };
    } else {
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        error: { code: -32002, message: `Resource "${uri}" not found` },
      };
    }
  } else if (method === 'tools/list') {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      result: {
        tools: TOOLS_MANIFEST,
      },
    };
  } else if (method === 'tools/call') {
    const rawToolName = params.name || '';
    const normalizedName = rawToolName.replace(/^glintbase_/, '').toLowerCase();
    const toolArgs = params.arguments || {};

    // Tools that probe a site require an explicit target: never fall back to a default site.
    const missingTarget =
      TARGET_TOOLS.has(normalizedName) && (typeof toolArgs.target !== 'string' || !toolArgs.target.trim());
    const targetCheck = TARGET_TOOLS.has(normalizedName) && !missingTarget ? checkToolTarget(toolArgs.target) : null;
    const validatedTarget = targetCheck && targetCheck.ok ? targetCheck.url : '';
    const badPersona =
      normalizedName === 'simulate_flight' &&
      toolArgs.persona !== undefined &&
      !SIMULATE_PERSONAS.includes(toolArgs.persona);

    try {
      if (missingTarget) {
        rpcResponse = {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Invalid params: "target" (URL) is required for ${rawToolName}` },
        };
      } else if (targetCheck && !targetCheck.ok) {
        rpcResponse = {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: `Invalid params: "target" was refused (${targetCheck.code}): ${targetCheck.message}`,
            data: { code: targetCheck.code },
          },
        };
      } else if (badPersona) {
        rpcResponse = {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Invalid params: "persona" must be one of ${SIMULATE_PERSONAS.join(', ')}` },
        };
      } else if (normalizedName === 'get_score') {
        const targetUrl = validatedTarget;
        const scorecard = await runArs3Probes(targetUrl);

        const result = {
          target: targetUrl,
          score: scorecard.score,
          grade: scorecard.grade,
          archetype: scorecard.archetype.label,
          layers: Object.fromEntries(
            Object.values(scorecard.layers).map(l => [l.layer, `${l.totalEarned}/${l.baseMax}`])
          ),
        };

        rpcResponse = {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        };
      } else if (normalizedName === 'audit') {
        const targetUrl = validatedTarget;
        const scorecard = await runArs3Probes(targetUrl);

        rpcResponse = {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(scorecard, null, 2) }],
          },
        };
      } else if (normalizedName === 'simulate_flight') {
        const targetUrl = validatedTarget;
        const persona = toolArgs.persona || 'claude-code';
        const intent = toolArgs.intent || `Find the API docs and authenticate for ${targetUrl}`;

        // Preview: homepage + standard agent files, all measured. No agent runs here.
        const simResult = await E2BRunner.runMission(
          {
            target: targetUrl,
            harness: persona as any,
            agent: persona as any,
            intent,
            mode: 'deterministic',
          },
          () => {}
        );

        const ACTIONS: Record<string, string> = {
          home: 'INDEX',
          'llms.txt': 'LLMS.TXT',
          'openapi.json': 'API SPEC',
          'robots.txt': 'ROBOTS',
          'auth.md': 'AUTH',
        };
        const telemetry = {
          mode: simResult.mode,
          outcome: simResult.status === 'success' ? 'completed' : 'blocked',
          totalDurationMs: Math.round(simResult.telemetry.durationSeconds * 1000),
          totalTokensBurned: simResult.telemetry.tokensBurned,
          tokenBasis: simResult.tokenBasis,
          agentFilesFound: simResult.kpis.agentFilesFound,
          agentFilesChecked: simResult.kpis.agentFilesChecked,
          steps: simResult.nodes.map((n) => ({
            action: ACTIONS[n.label] || n.label.toUpperCase(),
            details: n.label,
            status: n.status === 'pass' ? 'ok' : n.status === 'warn' ? 'warn' : 'error',
            httpStatus: n.httpStatus ?? 0,
            url: n.url,
            bytes: n.bytes ?? 0,
            durationMs: n.latencyMs,
            tokensConsumed: n.tokens,
            note: n.thought,
          })),
          summary: simResult.insight.summary,
          failureBottleneck: simResult.status === 'failed' ? simResult.insight.summary : undefined,
          suggestedRemediation: simResult.insight.remediations[0]?.title,
        };

        // Create compressed replay state (#data=...). v2 carries measured fields only.
        const payload = {
          v: 2,
          timestamp: Date.now(),
          target: targetUrl,
          persona,
          intent,
          telemetry,
        };
        const compressed = deflateSync(Buffer.from(JSON.stringify(payload), 'utf-8'), { level: 9 }).toString('base64url');
        const replayUrl = `https://scan.glintbase.dev/simulate#data=${compressed}`;

        const mermaidDiagram = generateJourneyMermaid(telemetry, persona, targetUrl);
        const flightHud = generateFlightHud(telemetry, persona, targetUrl, replayUrl);

        const summaryText = {
          persona,
          target: targetUrl,
          mode: telemetry.mode,
          outcome: telemetry.outcome,
          success: telemetry.outcome === 'completed',
          totalHops: telemetry.steps.length,
          totalTokensBurned: telemetry.totalTokensBurned,
          tokenBasis: telemetry.tokenBasis,
          agentFilesFound: telemetry.agentFilesFound,
          agentFilesChecked: telemetry.agentFilesChecked,
          summary: telemetry.summary,
          replayUrl,
          failureBottleneck: telemetry.failureBottleneck || null,
        };

        const markdownVisual = `${flightHud}
${mermaidDiagram}`;

        rpcResponse = {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              { type: 'text', text: JSON.stringify(summaryText, null, 2) },
              { type: 'text', text: markdownVisual },
            ],
          },
        };
      } else if (normalizedName === 'discover_surfaces') {
        const targetUrl = validatedTarget;
        const scorecard = await runArs3Probes(targetUrl);

        const discoveryChecks = scorecard.layers.discovery?.checks || [];
        const usabilityChecks = scorecard.layers.usability?.checks || [];
        const accessChecks = scorecard.layers.access?.checks || [];
        const paymentChecks = scorecard.layers.payments?.checks || [];
        const allChecks = [...discoveryChecks, ...usabilityChecks, ...accessChecks, ...paymentChecks];

        // Exact check IDs (substring matching picked unrelated checks, e.g. "mcp" -> registry listing).
        const byId = (...ids: string[]) => allChecks.find((c) => ids.includes(c.checkId));
        // A surface counts as found only when its check passed; warn/skip/na are not "found".
        const isFound = (c: any) => Boolean(c && c.status === 'pass');

        const robotsCheck = byId('robots-ai-policy-quality');
        const ardCheck = byId('ard-catalog');
        const aiCatalogCheck = byId('ai-catalog-published');
        const mcpCheck = byId('mcp-server-manifest');
        const sitemapCheck = byId('sitemap-xml-present');
        const llmsCheck = byId('llms-txt-exists');
        const llmsFullCheck = byId('llms-full-txt-present');
        const authCheck = byId('auth-md-structure', 'oauth-rfc9728-prm');
        const openapiCheck = byId('openapi-spec');

        const surfaces = {
          robots: {
            found: isFound(robotsCheck),
            status: robotsCheck?.status || 'untested',
            evidence: robotsCheck?.message || (robotsCheck?.evidence ? JSON.stringify(robotsCheck.evidence) : 'No robots.txt detected'),
          },
          llmsTxt: {
            found: isFound(llmsCheck),
            status: llmsCheck?.status || 'untested',
            evidence: llmsCheck?.message || 'No /llms.txt entrypoint detected',
          },
          llmsFullTxt: {
            found: isFound(llmsFullCheck),
            status: llmsFullCheck?.status || 'untested',
            evidence: llmsFullCheck?.message || 'No /llms-full.txt detected',
          },
          ardCatalog: {
            found: isFound(ardCheck),
            status: ardCheck?.status || 'untested',
            evidence: ardCheck?.message || 'No /.well-known/ard.json detected',
          },
          aiCatalog: {
            found: isFound(aiCatalogCheck),
            status: aiCatalogCheck?.status || 'untested',
            evidence: aiCatalogCheck?.message || 'No /.well-known/ai-catalog.json detected',
          },
          mcpManifest: {
            found: isFound(mcpCheck),
            status: mcpCheck?.status || 'untested',
            evidence: mcpCheck?.message || 'No /.well-known/mcp/manifest.json detected',
          },
          authContract: {
            found: isFound(authCheck),
            status: authCheck?.status || 'untested',
            evidence: authCheck?.message || 'No /auth.md or RFC 9728 endpoint detected',
          },
          openapiSpec: {
            found: isFound(openapiCheck),
            status: openapiCheck?.status || 'untested',
            evidence: openapiCheck?.message || 'No OpenAPI / Swagger specification detected',
          },
          sitemap: {
            found: isFound(sitemapCheck),
            status: sitemapCheck?.status || 'untested',
            evidence: sitemapCheck?.message || 'No sitemap.xml detected',
          },
        };

        const discoveredCount = Object.values(surfaces).filter(s => s.found).length;

        const responseData = {
          target: targetUrl,
          discoveredSurfacesCount: discoveredCount,
          totalSurfaceTypes: Object.keys(surfaces).length,
          surfaces,
          summary: `Discovered ${discoveredCount}/${Object.keys(surfaces).length} machine entrypoint surfaces for ${targetUrl}.`,
        };

        rpcResponse = {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(responseData, null, 2) }],
          },
        };
      } else if (normalizedName === 'get_skill') {
        const skillQuery = toolArgs.skillName || toolArgs.skill || 'agent-readiness';
        const skill = resolveSkill(skillQuery);

        if (skill) {
          rpcResponse = {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: skill.content }],
            },
          };
        } else {
          const available = Object.values(BUNDLED_SKILLS)
            .map(s => `- **${s.name}**: ${s.description} (uri: ${s.uri})`)
            .join('\n');
          rpcResponse = {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: `Skill "${skillQuery}" not found. Available ARS 3.4 playbooks:\n\n${available}\n\nCall get_skill with any of the skill names above.`,
                },
              ],
              isError: true,
            },
          };
        }
      } else {
        // Unknown tool name is an invalid params error (MCP spec), not an unknown method.
        rpcResponse = {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown tool: "${rawToolName}"` },
        };
      }
    } catch (err: any) {
      rpcResponse = {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }],
          isError: true,
        },
      };
    }
  } else {
    rpcResponse = {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method "${method}" not found` },
    };
  }

  // If sessionId provided and active SSE stream exists, push the event
  if (sessionId && activeSessions.has(sessionId)) {
    const session = activeSessions.get(sessionId)!;
    try {
      const encoder = new TextEncoder();
      session.controller.enqueue(encoder.encode(`event: message\ndata: ${JSON.stringify(rpcResponse)}\n\n`));
    } catch {
      activeSessions.delete(sessionId);
    }
  }

  return new Response(JSON.stringify(rpcResponse), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
  } catch (err: any) {
    console.error('[MCP_POST_ERROR]', err);
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32603, message: 'Internal Server Error' },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }
}
