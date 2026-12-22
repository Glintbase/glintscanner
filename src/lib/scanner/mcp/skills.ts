/**
 * Glintbase Bundled MCP Skills (ARS 3.4)
 *
 * Comprehensive suite of 8 production-grade playbooks delivered tri-modally:
 * 1. MCP Resources (skill://glintbase/<name>)
 * 2. MCP Prompts (optimize_<name>)
 * 3. MCP Tools (glintbase_get_skill / glintbase_install_skill)
 */

export interface BundledSkill {
  name: string;
  title: string;
  description: string;
  uri: string;
  tags: string[];
  content: string;
}

export const BUNDLED_SKILLS: Record<string, BundledSkill> = {
  'glintbase-agent-readiness': {
    name: 'glintbase-agent-readiness',
    title: 'Glintbase Agent Readiness Master Playbook (ARS 3.4)',
    description: 'Master framework for auditing, scoring, and optimizing web applications and APIs across the 4 ARS 3.4 layers.',
    uri: 'skill://glintbase/agent-readiness',
    tags: ['ars-3.4', 'audit', 'playbook', 'standards'],
    content: `---
name: glintbase-agent-readiness
title: Glintbase Agent Readiness Master Playbook (ARS 3.4)
version: 3.4.0
layers: [discovery, access, usability, payments]
---

# Glintbase Agent Readiness Master Playbook (ARS 3.4)

Glintbase evaluates websites, developer portals, and APIs on the **Agent Readiness Score (ARS 3.4)**: a 0-100 score of which agent-readiness signals a product exposes and whether they work when probed. A check earns points only when the scanner observed the evidence; checks it could not verify are reported as skipped and excluded from the score. ARS 3.4 is not yet validated as a predictor of agent task success. Full methodology: https://glintbase.dev/methodology

## The 4 Layers of ARS 3.4 (124 registered checks)

Layer weights depend on the site's archetype (API/devtool and docs: Discovery 20, Access 30, Usability 35; e-commerce adds Payments 10).

1. **Discovery** (14 checks):
   - robots.txt with an explicit AI-crawler policy (ClaudeBot, GPTBot, PerplexityBot, OAI-SearchBot).
   - /.well-known/ard.json and AI catalog files; an MCP manifest with name, description, icon and endpoint.
   - An npm package under your brand that links back to your domain; Wikidata official-website claim (bonus).

2. **Access & Understanding** (43 checks):
   - Content readable without JavaScript and no bot challenge or HTTP 403 for the scanner's request. These two are gates: failing either caps the score at 47.
   - Genuine HTTP 404 for missing routes (no SPA soft-200 shells).
   - /llms.txt is optional and never costs points when absent. When present it must be a real text index (not a soft-404), its links must resolve (the scanner fetches up to 8; at least 80% must), and linking it from your pages earns a bonus.
   - Accept: text/markdown content negotiation (with Vary: Accept) and a <link rel="alternate" type="text/markdown"> (bonus); an OpenAPI spec found via Link rel="service-desc", an RFC 9727 /.well-known/api-catalog, a page link or a standard path; sitemap.xml, meta description, canonical URL, JSON-LD, security headers.

3. **Usability & Interoperability** (61 checks):
   - A live MCP server: the scanner sends server/discover (MCP 2026-07-28), falls back to initialize for older servers, then runs tools/list (and skills/list when the Skills extension is declared) and one call to a tool name that cannot exist. It never calls a real tool. A Server Card listed in /.well-known/ai-catalog.json or served at <endpoint>/server-card earns a bonus. Tools need object input schemas with typed properties and readOnlyHint / destructiveHint annotations; errors must be signalled in-channel (JSON-RPC error or isError: true), which the unknown-tool call checks.
   - OpenAPI quality read from the spec: unique operationIds, JSON request schemas, typed error responses, Idempotency-Key, rate-limit headers, problem+json, cursor pagination, OpenAPI 3.1.
   - Auth discoverability: RFC 9728 protected-resource metadata, RFC 8414 server metadata, WWW-Authenticate with resource_metadata; /auth.md stages are bonus-only.
   - WebMCP: navigator.modelContext tools or declarative form attributes (bonus).

4. **Payments** (6 checks, e-commerce only): ACP, UCP, AP2, x402, MPP agent-commerce protocols.

## How to raise a score honestly

- Fix what the scan reports as warn/fail; skipped checks mean the scanner could not verify something, not that you failed it.
- Check the evidence coverage line: layers flagged "low evidence" rest on few verifiable checks.
- Don't publish surfaces you don't support (fake OAuth metadata, placeholder APIs): ARS 3.4 inspects content, so empty or fabricated artifacts earn nothing.
`,
  },

  'living-artifacts-architect': {
    name: 'living-artifacts-architect',
    title: 'Living Artifacts Specification (llms.txt & ard.json)',
    description: 'Guidelines and templates for designing high-density, token-budgeted llms.txt, llms-full.txt, and ARD manifests.',
    uri: 'skill://glintbase/living-artifacts',
    tags: ['llms-txt', 'ard', 'machine-entrypoints', 'token-budget'],
    content: `---
name: living-artifacts-architect
title: Living Artifacts Specification (llms.txt & ard.json)
version: 3.4.0
---

# Living Artifacts Specification (llms.txt & ard.json)

Living artifacts are self-updating, machine-readable specifications placed at root HTTP paths to guide autonomous AI agents directly to the most critical information while avoiding context-window bloat.

## 1. /llms.txt Standard

Location: \`/public/llms.txt\` or root \`llms.txt\`
Maximum Token Budget: 25,000 tokens (Recommended: 2,000 - 8,000 tokens).

### Standard Template:
\`\`\`markdown
# Product Name Documentation

> Concise one-sentence summary of what this platform does and its primary capabilities.

## Core API & Quickstart
- [Quickstart Guide](https://docs.example.com/quickstart.md): 5-minute guide to initial authentication and first API call.
- [Authentication Protocol](https://docs.example.com/auth.md): API keys, Bearer tokens, and WorkOS machine flows.
- [API Reference](https://api.example.com/openapi.json): Full OpenAPI 3.1 specification.

## Core Workflows
- [Manage Resources](https://docs.example.com/resources.md): CRUD operations for core domain entities.
- [Webhook Subscriptions](https://docs.example.com/webhooks.md): Event payload schemas and signature verification.

## MCP & Agent Entrypoints
- [Model Context Protocol](https://api.example.com/api/mcp): Streamable HTTP MCP server endpoint.
\`\`\`

## 2. /.well-known/ard.json Standard

Agent Resource Discovery (IETF drafts, October 2026) lists a site's agent-facing resources at \`/.well-known/ard.json\` (served as \`application/ard+json\`, at most one redirect, plus a \`Link: </.well-known/ard.json>; rel="ard"\` header). Every entry needs \`identifier\`, \`displayName\`, \`type\` and exactly one of \`url\` or \`data\`. The older shape (\`ardVersion\`, \`urn:air\`, \`endpoints\`) no longer counts. List only resources that exist; a \`trustManifest\` or signature block earns nothing, because ARD defines no way to verify one.
\`\`\`json
{
  "name": "Example API",
  "description": "Developer platform for cloud services.",
  "entries": [
    { "identifier": "example.com:llms-txt", "displayName": "llms.txt index", "type": "llms-txt", "mediaType": "text/plain", "url": "https://example.com/llms.txt" },
    { "identifier": "example.com:openapi", "displayName": "OpenAPI spec", "type": "openapi", "mediaType": "application/json", "url": "https://example.com/openapi.json" },
    { "identifier": "example.com:mcp", "displayName": "MCP server", "type": "application/mcp-server-card+json", "url": "https://example.com/.well-known/mcp/server-card.json" }
  ]
}
\`\`\`
`,
  },

  'agent-auth-handbook': {
    name: 'agent-auth-handbook',
    title: 'Agent Authentication Handbook (WorkOS auth.md)',
    description: 'Autonomous machine authentication standards, WorkOS auth.md schema, OAuth2 client credentials, and HTTP headers.',
    uri: 'skill://glintbase/agent-auth',
    tags: ['auth-md', 'workos', 'oauth2', 'machine-identity'],
    content: `---
name: agent-auth-handbook
title: Agent Authentication Handbook (WorkOS auth.md)
version: 3.0.0
---

# Agent Authentication Handbook (WorkOS auth.md)

Autonomous coding agents cannot navigate interactive CAPTCHAs, SMS 2FA prompts, or human SSO dashboards. Platform maintainers must expose machine-readable onboarding protocols via \`/auth.md\`.

## 1. WorkOS auth.md Frontmatter Standard

Location: \`/public/auth.md\` or \`/.well-known/auth.md\`

\`\`\`markdown
---
title: Machine & Agent Authentication Protocol
auth_schemes:
  - api_key
  - oauth2_client_credentials
endpoints:
  token: https://api.example.com/oauth/token
  revoke: https://api.example.com/oauth/revoke
headers:
  authorization: "Bearer <token>"
  agent_id: "X-Agent-ID"
  idempotency: "X-Idempotency-Key"
rate_limits:
  header_limit: "RateLimit-Limit"
  header_remaining: "RateLimit-Remaining"
  header_reset: "RateLimit-Reset"
---

# Agent Authentication Guide

## 1. Using API Keys
Autonomous callers provide their provisioned API key in the standard Authorization header:
\`\`\`http
GET /v1/account HTTP/1.1
Host: api.example.com
Authorization: Bearer sec_live_948f293b
X-Agent-ID: claude-code-workspace-1
\`\`\`

## 2. Machine-to-Machine OAuth2
Request temporary tokens using client credentials:
\`\`\`bash
curl -X POST https://api.example.com/oauth/token \\
  -d "grant_type=client_credentials" \\
  -d "client_id=$CLIENT_ID" \\
  -d "client_secret=$CLIENT_SECRET"
\`\`\`
\`\`\`
`,
  },

  'streamable-mcp-builder': {
    name: 'streamable-mcp-builder',
    title: 'Streamable HTTP MCP Server Builder',
    description: 'Production architecture for deploying streamable HTTP MCP routes in Next.js and Express under Anthropic MCP 2024-11-05.',
    uri: 'skill://glintbase/streamable-mcp',
    tags: ['mcp', 'streamable-http', 'json-rpc', 'nextjs', 'express'],
    content: `---
name: streamable-mcp-builder
title: Streamable HTTP MCP Server Builder
version: 3.0.0
---

# Streamable HTTP MCP Server Builder

Model Context Protocol (MCP 2024-11-05) supports **Streamable HTTP transport** over \`/api/mcp\` (or \`/sse\`), enabling coding agents to discover and invoke tools with low latency and streaming progress.

## Next.js App Router Route Handler (\`app/api/mcp/route.ts\`)

\`\`\`typescript
import { NextRequest, NextResponse } from 'next/server';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-MCP-Version, Accept',
  'X-MCP-Version': '2024-11-05',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { jsonrpc, method, params, id } = body;

  if (jsonrpc !== '2.0') {
    return NextResponse.json(
      { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid Request' }, id: id ?? null },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (method === 'initialize') {
    return NextResponse.json({
      jsonrpc: '2.0',
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'api-mcp-server', version: '3.0.0' }
      },
      id
    }, { headers: CORS_HEADERS });
  }

  if (method === 'tools/list') {
    return NextResponse.json({
      jsonrpc: '2.0',
      result: {
        tools: [
          {
            name: 'get_status',
            description: 'Fetch system health and active services status.',
            inputSchema: { type: 'object', properties: {} },
            readOnlyHint: true
          }
        ]
      },
      id
    }, { headers: CORS_HEADERS });
  }

  return NextResponse.json(
    { jsonrpc: '2.0', error: { code: -32601, message: \`Method not found: \${method}\` }, id },
    { status: 404, headers: CORS_HEADERS }
  );
}
\`\`\`
`,
  },

  'webmcp-browser-integration': {
    name: 'webmcp-browser-integration',
    title: 'WebMCP Browser & Client Interoperability',
    description: 'Client-side agent tool registration via W3C draft window.modelContext and HTML form tool tags.',
    uri: 'skill://glintbase/webmcp',
    tags: ['webmcp', 'browser-agents', 'window.modelContext', 'dom-tools'],
    content: `---
name: webmcp-browser-integration
title: WebMCP Browser & Client Interoperability
version: 3.0.0
---

# WebMCP Browser & Client Interoperability

WebMCP enables web applications to expose tools and actions directly to browser-operating AI agents (e.g. ChatGPT Agent, Claude Computer Use, Antigravity) through \`window.modelContext\`.

## 1. window.modelContext Standard

\`\`\`typescript
interface WebMcpTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

declare global {
  interface Window {
    modelContext?: {
      registerTool: (tool: WebMcpTool) => void;
      getTools: () => WebMcpTool[];
    };
  }
}
\`\`\`

## 2. React WebMcpProvider Component (\`WebMcpProvider.tsx\`)

\`\`\`tsx
'use client';

import React, { createContext, useEffect, useState } from 'react';

export const WebMcpContext = createContext<{ ready: boolean }>({ ready: false });

export function WebMcpProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const tools: Record<string, any> = {};

    window.modelContext = {
      registerTool: (tool) => {
        tools[tool.name] = tool;
      },
      getTools: () => Object.values(tools),
    };

    window.dispatchEvent(new CustomEvent('modelContextReady'));
    setReady(true);
  }, []);

  return (
    <WebMcpContext.Provider value={{ ready }}>
      {children}
    </WebMcpContext.Provider>
  );
}
\`\`\`
`,
  },

  'token-tax-and-schema-optimizer': {
    name: 'token-tax-and-schema-optimizer',
    title: 'Doc Size & Schema Clarity',
    description: 'How to keep docs compact for agents and write OpenAPI / MCP schemas that leave no guesswork, and how to measure both.',
    uri: 'skill://glintbase/token-tax-schema',
    tags: ['doc-size', 'context-budget', 'schema-lint', 'openapi', 'mcp'],
    content: `---
name: token-tax-and-schema-optimizer
title: Doc Size & Schema Clarity
version: 4.0.0
---

# Doc Size & Schema Clarity

Agents read your docs inside a limited context window. Pages padded with navigation, scripts and repeated marketing copy cost context and push the useful part further away. Schemas without types or descriptions leave the agent to guess.

## 1. Measure what you serve
- Compare the raw HTML of a doc page with a clean Markdown version of the same page (for example via \`llms.txt\` / \`llms-full.txt\` or a \`.md\` route). The ratio of their sizes is your own number for how much overhead an agent pays; there is no universal target.
- Locally, \`glintbase_measure_doc_size\` (in \`npx @glintbase/cli mcp\`) reports bytes and characters per doc file. Its token counts are estimates (characters / 4); real counts depend on the model's tokenizer.

## 2. Keep docs compact
- Serve a Markdown version of key pages and list them in \`/llms.txt\`.
- Put the request/response contract near the top of a page, before long prose.
- Avoid repeating the same boilerplate on every page.

## 3. Write schemas that leave no guesswork
- **Give every property a type.** Never use \`type: "object"\` without \`properties\`.
- **List required fields** with \`required: [...]\`, so it is clear what may be omitted.
- **Describe every property**: format, unit and an example (\`amount_cents\`: "integer, US cents, e.g. 1999").
- **Use enums for closed sets**: \`enum: ["USD", "EUR"]\` instead of free text.
- **Make names and descriptions agree on units** (\`timeout_ms\` should not say "seconds").

Locally, \`glintbase_lint_schemas\` checks your \`openapi.json\`, \`swagger.json\` and MCP tool schemas for these issues and gives the file and JSON location of each.
`,
  },

  'flight-simulator-replay': {
    name: 'flight-simulator-replay',
    title: 'Simulate Preview: Reading the Results',
    description: 'How to read glintbase_simulate_flight output: measured statuses for the homepage and standard agent files.',
    uri: 'skill://glintbase/flight-simulator',
    tags: ['simulate', 'llms-txt', 'openapi', 'agent-files'],
    content: `---
name: flight-simulator-replay
title: Simulate Preview: Reading the Results
version: 4.0.0
---

# Simulate Preview: Reading the Results

\`glintbase_simulate_flight\` is a preview served by the hosted endpoint (\`https://scan.glintbase.dev/api/mcp\`); it is not part of the local CLI server. It fetches the target's homepage and checks four standard agent files at the site root: \`/llms.txt\`, \`/openapi.json\`, \`/robots.txt\` and \`/auth.md\`. No agent runs in this preview.

## What is measured
- HTTP status, response size and time for every request.
- Whether each file is really there: a 200 that serves an HTML page or a generic "not found" page counts as missing.

## What is estimated
- Tokens: response bytes ÷ 4. Treat them as a rough size signal, not a model bill.

## What it does not tell you
- Whether a real agent could complete a task on the site. The \`persona\` argument is a label for the replay view and does not change the checks.

## How to run
\`\`\`json
{
  "target": "https://example.com",
  "intent": "Find the API docs and how to authenticate"
}
\`\`\`
The intent only decides which fixes are relevant (for example, an OpenAPI suggestion for API-related intents).

To watch real agents (Claude Code, OpenCode, Codex) attempt a task on the site, use the live agent race at https://scan.glintbase.dev/race.
`,
  },

  'zero-drift-ci-gate': {
    name: 'zero-drift-ci-gate',
    title: 'Zero-Drift CI Quality Gate & PR Shield',
    description: 'Setting up automated GitHub Actions to block score regressions and post interactive PR comments.',
    uri: 'skill://glintbase/ci-gate',
    tags: ['ci-cd', 'github-actions', 'pr-shield', 'drift-detection'],
    content: `---
name: zero-drift-ci-gate
title: Zero-Drift CI Quality Gate & PR Shield
version: 3.0.0
---

# Zero-Drift CI Quality Gate & PR Shield

Prevent regressions in your developer documentation and machine interfaces by adding the Glintbase Quality Gate to your GitHub Actions workflow.

## GitHub Actions Configuration (\`.github/workflows/ci.yml\`)

\`\`\`yaml
name: Glintbase Agent Readiness Gate
on: [push, pull_request]

jobs:
  agent-readiness:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Codebase
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Run Glintbase CI Gate
        run: npx -y @glintbase/cli@latest ci . --fail-under 75 --comment
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
\`\`\`
`,
  },

  'enterprise-agent-governance': {
    name: 'enterprise-agent-governance',
    title: 'Agent-Facing API Safety',
    description: 'Practical safeguards for APIs and docs used by autonomous agents: real 404s, idempotent writes, scoped credentials and traceable agent traffic.',
    uri: 'skill://glintbase/agent-governance',
    tags: ['security', 'idempotency', 'oauth', 'mcp', 'logging'],
    content: `---
name: enterprise-agent-governance
title: Agent-Facing API Safety
version: 4.0.0
references: [RFC-9457, RFC-9728, RFC-8693]
---

# Agent-Facing API Safety

Coding agents call APIs and read docs without a human checking each step. These safeguards reduce the damage from wrong guesses and retries. They are engineering practice, not a compliance mapping: if you need OWASP or ISO/IEC 42001 coverage, map controls with your own security team against the current versions of those documents.

## 1. Return real 404s
- If unknown routes return HTTP 200 with an app shell, an agent can mistake that page for content.
- Return a real 404 for unknown paths, ideally as Problem Details JSON (RFC 9457, which replaced RFC 7807) on API routes.

## 2. Make writes safe to retry
- Agents retry. State-changing endpoints (POST/PUT/PATCH/DELETE) should accept an \`Idempotency-Key\` header and return the original result for a repeated key.
- On MCP tools, set \`destructiveHint: true\` / \`idempotentHint\` annotations accurately, so clients can ask for confirmation.

## 3. Use scoped, short-lived credentials
- Prefer OAuth with narrow scopes over long-lived static API keys in agent configs.
- Publish OAuth Protected Resource Metadata (RFC 9728) so clients can find your authorization server; use Token Exchange (RFC 8693) where a service must act on a user's behalf.
- Document the flow for agents in \`/auth.md\`.

## 4. Make agent traffic traceable
- Log a client identifier (User-Agent, and a dedicated header if you issue one), the credential used and a request ID for every call, so an agent session can be reconstructed later.
`,
  },
};
