/**
 * OpenAPI 3.1 description of the PUBLIC API (served at /openapi.json). Shapes are read from the
 * route handlers under src/app/api/; when a route changes, change it here.
 *
 * Left out on purpose: /api/leads (the site's own post-scan email gate), /api/internal/* (operator
 * only, signed), /api/oauth/* (OAuth protocol endpoints, discoverable through
 * /.well-known/oauth-authorization-server; the MCP server needs no auth) and /api/mcp/sse (a
 * legacy alias that 308-redirects to /api/mcp).
 */

import { ARS_SCORE_VERSION, GLINTBASE_VERSION } from '@/lib/scanner/version';
import { CANONICAL_ARCHETYPES } from '@/lib/scanner/v2/archetype';
import { SITE_URL } from './markdown';

const jsonError = (description: string, withCode = true) => ({
  description,
  content: {
    'application/json': {
      schema: withCode ? { $ref: '#/components/schemas/ErrorWithCode' } : { $ref: '#/components/schemas/Error' },
    },
  },
});

const rateLimited = (limit: string) => ({
  description: `Rate limited (${limit} per IP). Body: \`{"error", "code": "RATE_LIMITED"}\`.`,
  headers: { 'Retry-After': { $ref: '#/components/headers/RetryAfter' } },
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorWithCode' } } },
});

const RATE_LIMIT_NOTE =
  'Per-IP limits use a shared Upstash sliding window; a deployment without it falls back to a per-instance in-memory limiter with its own defaults.';

export const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'Glintbase Scanner API',
    version: GLINTBASE_VERSION,
    summary: 'Agent Readiness scans, navigation probes, live agent races, badges and the hosted MCP server.',
    description:
      `Public API of ${SITE_URL}. No authentication. Scores use \`${ARS_SCORE_VERSION}\`; report a score with its score_version. ` +
      RATE_LIMIT_NOTE,
    contact: { email: 'research@glintbase.dev', url: 'https://glintbase.dev' },
    license: { name: 'Apache-2.0', identifier: 'Apache-2.0' },
  },
  servers: [{ url: SITE_URL }],
  externalDocs: { description: 'Agent instructions', url: `${SITE_URL}/agents.md` },
  tags: [
    { name: 'scan', description: 'Agent Readiness Score scans' },
    { name: 'simulate', description: 'Navigation probe' },
    { name: 'race', description: 'Live Agent Race' },
    { name: 'embeds', description: 'Badge and scorecard images' },
    { name: 'mcp', description: 'Hosted MCP server' },
  ],
  paths: {
    '/api/scan': {
      post: {
        tags: ['scan'],
        operationId: 'scan',
        summary: 'Scan a URL and stream the result',
        description:
          'Runs an Agent Readiness scan. The 200 response is a stream of newline-delimited JSON objects: progress events ' +
          '(`{"type": "progress", "check", "status", "message"}` and other typed log events), then exactly one final line, ' +
          '`complete` (ScanComplete) or `error` (ScanStreamError). Non-canonical scans (archetypeOverride set) are kept as history, never as the company\'s latest score. ' +
          'Limit: 5 per hour per IP; the server also caps concurrent scans and answers 429 SERVER_BUSY when full.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ScanRequest' } } },
        },
        responses: {
          '200': {
            description: 'NDJSON stream (Content-Type text/plain, chunked).',
            headers: { 'X-Scan-Id': { description: 'Id of this scan (also in the complete line).', schema: { type: 'string', format: 'uuid' } } },
            content: { 'text/plain': { schema: { type: 'string', description: 'One JSON object per line (ScanComplete, ScanStreamError or a progress event).' } } },
          },
          '400': jsonError('Invalid JSON or request. code: INVALID_URL, SSRF_BLOCKED or INVALID_ARCHETYPE.'),
          '429': {
            description: 'Rate limited (`code: RATE_LIMITED`, 5 per hour per IP) or at capacity (`code: SERVER_BUSY`, Retry-After 30).',
            headers: { 'Retry-After': { $ref: '#/components/headers/RetryAfter' } },
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorWithCode' } } },
          },
        },
      },
    },
    '/api/simulate': {
      post: {
        tags: ['simulate'],
        operationId: 'simulate',
        summary: 'Run the navigation probe and stream its events',
        description:
          'Walks the target the way an agent looks for docs, with real requests. The 200 response is newline-delimited JSON: ' +
          'an `init` line, progress events (`terminal_log`, `node_materialized`, `agent_navigate`, `telemetry_tick`, ...), then ' +
          '`{"type": "complete", "result"}` or `{"type": "error", "message"}`. Limit: 5 per hour per IP.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/SimulateRequest' } } },
        },
        responses: {
          '200': {
            description: 'NDJSON stream (Content-Type text/plain, chunked).',
            content: { 'text/plain': { schema: { type: 'string', description: 'One JSON object per line.' } } },
          },
          '400': jsonError('Invalid JSON, missing target, or a restricted URL (`code` set for URL policy failures).'),
          '429': rateLimited('5 per hour'),
        },
      },
    },
    '/api/race': {
      post: {
        tags: ['race'],
        operationId: 'startRace',
        summary: 'Start a live agent race (or get a cached one)',
        description:
          'Claude Code, OpenCode and Codex take the same task on the site in their own sandboxes. The email is required, stored as a lead, ' +
          'and only its keyed hash reaches the race service, which limits each email to 2 races a day and also limits per IP, per site and daily spend. ' +
          'A race with the same site and task in the last 24 hours is returned as cached. Limit here: 10 per hour per IP.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RaceRequest' } } },
        },
        responses: {
          '202': {
            description: 'Race accepted.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RaceStarted' } } },
          },
          '400': jsonError('Invalid JSON, invalid email, or missing site/intent.', false),
          '429': {
            description: 'Rate limited here (10 per hour per IP, `code: RATE_LIMITED`) or by the race service (`reason` says which limit).',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RaceError' } } },
          },
          '502': jsonError('The race service is not reachable.', false),
          '503': jsonError('Live agent races are not switched on on this deployment.', false),
        },
      },
    },
    '/api/race/{id}': {
      get: {
        tags: ['race'],
        operationId: 'getRace',
        summary: 'Race record and every event so far',
        description: 'Passed through from the race service unchanged; not cached.',
        parameters: [{ $ref: '#/components/parameters/RaceId' }],
        responses: {
          '200': {
            description: 'The race record with its events.',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } },
          },
          '404': jsonError('Race not found.', false),
          '502': jsonError('The race service is not reachable.', false),
          '503': jsonError('Live agent races are not available.', false),
        },
      },
    },
    '/api/race/{id}/events': {
      get: {
        tags: ['race'],
        operationId: 'streamRaceEvents',
        summary: 'Live race events (Server-Sent Events)',
        description:
          'Stored events are replayed first, so reconnecting clients rebuild the whole race (de-duplicate by event `seq`) and finished races replay instantly. Never rate-limited.',
        parameters: [{ $ref: '#/components/parameters/RaceId' }],
        responses: {
          '200': {
            description: 'SSE stream. Each event is a JSON object with at least `type`, `seq` and `t`.',
            content: { 'text/event-stream': { schema: { type: 'string' } } },
          },
          '404': { description: 'Race not found (text/plain).', content: { 'text/plain': { schema: { type: 'string' } } } },
          '502': { description: 'Could not open the race stream (text/plain).', content: { 'text/plain': { schema: { type: 'string' } } } },
          '503': { description: 'Live agent races are not available (text/plain).', content: { 'text/plain': { schema: { type: 'string' } } } },
        },
      },
    },
    '/api/badge/{id}': {
      get: {
        tags: ['embeds'],
        operationId: 'getBadge',
        summary: 'Agent-readiness badge for a scan (SVG)',
        description: 'Shows the stored score of that scan, or a grey "not scanned" badge for an unknown id. Never a made-up score.',
        parameters: [{ name: 'id', in: 'path', required: true, description: 'Scan id (the `id` of a complete scan line).', schema: { type: 'string' } }],
        responses: {
          '200': { description: 'SVG badge.', content: { 'image/svg+xml': { schema: { type: 'string' } } } },
        },
      },
    },
    '/api/scorecard/{slug}': {
      get: {
        tags: ['embeds'],
        operationId: 'getScorecardImage',
        summary: 'Shareable scorecard image for a company (PNG, 1200x630)',
        parameters: [{ name: 'slug', in: 'path', required: true, description: 'Company slug, as in /scan/{slug}.', schema: { type: 'string' } }],
        responses: {
          '200': { description: 'PNG image.', content: { 'image/png': { schema: { type: 'string', contentMediaType: 'image/png' } } } },
          '404': { description: 'No scan for this slug.', content: { 'text/plain': { schema: { type: 'string' } } } },
        },
      },
    },
    '/api/mcp': {
      get: {
        tags: ['mcp'],
        operationId: 'describeMcpServer',
        summary: 'Server description, or a legacy SSE stream',
        description:
          'Without `Accept: text/event-stream` (or `?transport=sse`), returns a JSON description of the server. With it, opens a legacy SSE session whose first event (`endpoint`) names the POST URL. Limit: 60 per minute per IP.',
        responses: {
          '200': {
            description: 'Server description (JSON) or SSE stream.',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/McpServerDescription' } },
              'text/event-stream': { schema: { type: 'string' } },
            },
          },
          '429': jsonError('Rate limited (60 per minute per IP).', false),
        },
      },
      post: {
        tags: ['mcp'],
        operationId: 'mcpJsonRpc',
        summary: 'MCP JSON-RPC 2.0 (Streamable HTTP)',
        description:
          'Model Context Protocol over Streamable HTTP: initialize, ping, tools/list, tools/call, prompts/list, prompts/get, resources/list, resources/templates/list, resources/read, logging/setLevel. ' +
          'Protocol versions: 2026-07-28, 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05. JSON-RPC errors are returned with HTTP 200. ' +
          'Tools: glintbase_audit, glintbase_get_score, glintbase_simulate_flight, glintbase_discover_surfaces, glintbase_get_skill (schemas via tools/list). Limit: 60 per minute per IP.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/JsonRpcRequest' } } },
        },
        responses: {
          '200': {
            description: 'JSON-RPC 2.0 response.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/JsonRpcResponse' } } },
          },
          '400': jsonError('Body is not JSON.', false),
          '429': jsonError('Rate limited (60 per minute per IP).', false),
        },
      },
    },
    '/api/mcp/server-card': {
      get: {
        tags: ['mcp'],
        operationId: 'getMcpServerCard',
        summary: 'MCP Server Card (SEP-2127)',
        responses: {
          '200': {
            description: 'Server card.',
            content: { 'application/mcp-server-card+json': { schema: { type: 'object', additionalProperties: true } } },
          },
        },
      },
    },
  },
  components: {
    headers: {
      RetryAfter: { description: 'Seconds to wait before retrying (sent when known).', schema: { type: 'string' } },
    },
    parameters: {
      RaceId: { name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-z0-9]{8,40}$' } },
    },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] },
      ErrorWithCode: {
        type: 'object',
        properties: { error: { type: 'string' }, code: { type: 'string' } },
        required: ['error'],
      },
      ScanRequest: {
        type: 'object',
        required: ['url'],
        properties: {
          url: { type: 'string', description: 'Public http(s) URL. Private, loopback and cloud-metadata addresses are refused (SSRF_BLOCKED).' },
          options: {
            type: 'object',
            properties: {
              profile: { type: 'string', enum: ['quick', 'deep'], default: 'quick', description: '`deep` also runs the LLM agent harness.' },
              enabledSurfaces: {
                type: 'array',
                items: {
                  type: 'string',
                  enum: ['landing', 'docs', 'api', 'sdk', 'github', 'support', 'blog', 'changelog', 'status', 'auth', 'dashboard', 'openapi', 'llms_txt', 'llms_full_txt', 'sitemap', 'mcp'],
                },
              },
              useAgentHarness: { type: 'boolean', description: 'Run the LLM agent harness (implied by profile deep).' },
              provider: { type: 'string', description: 'LLM provider for the agent harness (default google); needs a key configured on the server.' },
              archetypeOverride: {
                type: 'string',
                description: `Score against a forced archetype: ${CANONICAL_ARCHETYPES.join(', ')}, or auto (default). Such scans are not the company's official score.`,
              },
            },
          },
        },
      },
      ScanComplete: {
        type: 'object',
        description: 'Final line of a successful scan stream.',
        required: ['type', 'score', 'score_version', 'scanId', 'id'],
        properties: {
          type: { const: 'complete' },
          score: { type: 'number', minimum: 0, maximum: 100 },
          score_version: { type: 'string', examples: [ARS_SCORE_VERSION] },
          grade: { type: 'string' },
          gradeLabel: { type: 'string' },
          archetype: { type: 'object', additionalProperties: true },
          scorecard: { type: 'object', additionalProperties: true, description: 'Per-layer checks with status, points and messages.' },
          checks: { type: 'object', additionalProperties: true },
          scanId: { type: 'string', format: 'uuid' },
          id: { type: 'string', format: 'uuid', description: 'Same as scanId; use it with /api/badge/{id}.' },
        },
      },
      ScanStreamError: {
        type: 'object',
        description: 'Final line of a failed scan stream.',
        required: ['type', 'message'],
        properties: {
          type: { const: 'error' },
          message: { type: 'string' },
          code: { type: 'string' },
          scanId: { type: 'string', format: 'uuid' },
        },
      },
      SimulateRequest: {
        type: 'object',
        required: ['target'],
        properties: {
          target: { type: 'string', description: 'URL or bare name (e.g. "stripe"), resolved and checked against the URL policy.' },
          harness: { type: 'string', enum: ['claude-code', 'hermes', 'openclaw', 'opencode', 'cursor', 'perplexity'], default: 'claude-code' },
          agent: { type: 'string', description: 'Alias of harness.' },
          intent: { type: 'string', maxLength: 500, description: 'What the agent is trying to do (truncated to 500 characters).' },
          mode: { type: 'string', enum: ['e2b', 'deterministic'], default: 'e2b' },
          allowMutations: { type: 'boolean', default: false, description: 'Ignored unless the deployment enables mutations.' },
        },
      },
      RaceRequest: {
        type: 'object',
        required: ['site', 'intent', 'email'],
        properties: {
          site: { type: 'string', maxLength: 300 },
          intent: { type: 'string', maxLength: 300, description: 'The task every agent gets.' },
          email: { type: 'string', format: 'email', description: 'Required; stored as a lead.' },
        },
      },
      RaceStarted: {
        type: 'object',
        required: ['raceId', 'cached', 'position'],
        properties: {
          raceId: { type: 'string', pattern: '^[a-z0-9]{8,40}$' },
          cached: { type: 'boolean' },
          position: { type: 'integer', description: 'Queue position (0 when running).' },
        },
      },
      RaceError: {
        type: 'object',
        required: ['error'],
        properties: { error: { type: 'string' }, code: { type: 'string' }, reason: { type: 'string' } },
      },
      McpServerDescription: {
        type: 'object',
        properties: {
          status: { type: 'string' },
          server: { type: 'string' },
          version: { type: 'string' },
          protocol: { type: 'string' },
          supportedProtocolVersions: { type: 'array', items: { type: 'string' } },
          serverCard: { type: 'string', format: 'uri' },
          description: { type: 'string' },
          endpoint: { type: 'string', format: 'uri' },
          supportedTools: { type: 'array', items: { type: 'string' } },
          supportedPrompts: { type: 'array', items: { type: 'string' } },
          supportedResources: { type: 'array', items: { type: 'string' } },
          instructions: { type: 'object', additionalProperties: true },
        },
      },
      JsonRpcRequest: {
        type: 'object',
        required: ['jsonrpc', 'method'],
        properties: {
          jsonrpc: { const: '2.0' },
          id: { type: ['string', 'integer', 'null'] },
          method: { type: 'string' },
          params: { type: 'object', additionalProperties: true },
        },
      },
      JsonRpcResponse: {
        type: 'object',
        required: ['jsonrpc'],
        properties: {
          jsonrpc: { const: '2.0' },
          id: { type: ['string', 'integer', 'null'] },
          result: { type: 'object', additionalProperties: true },
          error: {
            type: 'object',
            properties: { code: { type: 'integer' }, message: { type: 'string' }, data: {} },
            required: ['code', 'message'],
          },
        },
      },
    },
  },
} as const;
