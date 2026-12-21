/**
 * Markdown bodies for the agent view of the main pages (/index.md, /leaderboard.md, ...) and the
 * shared facts that llms.txt and agents.md repeat. Describe only what the pages and API routes
 * actually do; when a route changes, change its line here.
 */

import { ARS_LABEL, ARS_SCORE_VERSION } from '@/lib/scanner/version';
import type { RankedLeaderboardEntry } from '@/lib/leaderboardRows';
import { SITE_URL } from './markdown';

export const MCP_URL = `${SITE_URL}/api/mcp`;

/**
 * Per-IP limits from src/middleware.ts (Upstash sliding window). Without Upstash configured the
 * middleware falls back to a per-instance memory limiter whose defaults differ (MEMORY_LIMIT).
 */
export const RATE_LIMITS = {
  scan: '5 per hour',
  simulate: '5 per hour',
  race: '10 race starts per hour (the race service also limits each email to 2 races a day)',
  mcp: '60 requests per minute',
} as const;

/** Tools the hosted MCP endpoint lists (TOOLS_MANIFEST in src/app/api/mcp/route.ts). */
export const HOSTED_MCP_TOOLS: ReadonlyArray<[name: string, description: string]> = [
  ['glintbase_audit', `full ${ARS_LABEL} audit of a URL across Discovery, Access, Usability and Payments`],
  ['glintbase_get_score', 'compact score card (score, grade, archetype, layers)'],
  ['glintbase_discover_surfaces', 'finds robots.txt, llms.txt, ard.json, auth.md, OpenAPI and sitemap on a site'],
  [
    'glintbase_simulate_flight',
    'navigation preview: fetches the homepage and the standard agent files, returns measured statuses, a Mermaid diagram and a replay link (no agent runs)',
  ],
  ['glintbase_get_skill', 'returns a bundled Markdown skill playbook (skill://glintbase/*)'],
];

export const MARKDOWN_PAGES_LINE =
  `Markdown versions of the main pages: [/index.md](${SITE_URL}/index.md), [/leaderboard.md](${SITE_URL}/leaderboard.md), ` +
  `[/race.md](${SITE_URL}/race.md), [/mcp.md](${SITE_URL}/mcp.md), [/tools.md](${SITE_URL}/tools.md), [/simulate.md](${SITE_URL}/simulate.md). ` +
  'The HTML pages return the same Markdown when requested with `Accept: text/markdown`.';

function mcpToolLines(): string {
  return HOSTED_MCP_TOOLS.map(([name, description]) => `- \`${name}\`: ${description}`).join('\n');
}

function footer(htmlPath: string): string {
  return [
    '---',
    '',
    `HTML version: ${SITE_URL}${htmlPath}`,
    `Index for agents: ${SITE_URL}/llms.txt · API: ${SITE_URL}/openapi.json · Agent instructions: ${SITE_URL}/agents.md`,
    '',
  ].join('\n');
}

export function homeMarkdown(): string {
  return `# Glintbase Scanner: AI Agent Readiness Audit

> Glintbase Scanner (${SITE_URL}) measures how well AI agents can discover, read and use a website, its documentation, APIs and MCP servers. Enter a URL and it returns an Agent Readiness Score (${ARS_LABEL}, score_version \`${ARS_SCORE_VERSION}\`) from 0 to 100. Free, no sign-up.

## What a scan does

- Runs a parallel probe suite across four layers: Discovery, Access, Usability and Payments.
- Only evidence the scanner actually observes earns points. Checks it cannot verify are reported as skipped and left out of the score.
- Scales the maximum by the site's archetype (\`api_devtool\`, \`docs_kb\`, \`ecommerce\`, \`content_media\`), so sites without payments or API docs are not penalised for them.
- Saves the result as a public scorecard at \`${SITE_URL}/scan/<company>\` and ranks it on the [leaderboard](${SITE_URL}/leaderboard).

## How to scan

- In a browser: enter a URL on ${SITE_URL}/.
- Over HTTP: \`POST ${SITE_URL}/api/scan\` with \`{"url": "https://docs.example.com"}\`. The response streams newline-delimited JSON progress lines and ends with a \`complete\` line (score, grade, archetype, scorecard) or an \`error\` line. Limit: ${RATE_LIMITS.scan} per IP. Spec: [/openapi.json](${SITE_URL}/openapi.json).
- From an agent: the hosted MCP server at \`${MCP_URL}\` (\`glintbase_audit\`, \`glintbase_get_score\`). See [/mcp.md](${SITE_URL}/mcp.md).
- From a terminal or CI: \`npx @glintbase/cli audit <url>\`. See [/tools.md](${SITE_URL}/tools.md).

## Watch agents on your site

- [Live Agent Race](${SITE_URL}/race): Claude Code, OpenCode and Codex take the same task on your site, each in its own sandbox. Every request is recorded, and each answer is checked against the pages the agent actually read. Details: [/race.md](${SITE_URL}/race.md).
- [Navigation probe](${SITE_URL}/simulate): follows your links the way an agent would and checks llms.txt, openapi.json, robots.txt and auth.md. Real requests, results in seconds; not a full agent run. Details: [/simulate.md](${SITE_URL}/simulate.md).

## Other pages

- [Leaderboard](${SITE_URL}/leaderboard) ([Markdown](${SITE_URL}/leaderboard.md)): every scanned site, ranked by its latest current-model score.
- [MCP gateway](${SITE_URL}/mcp) and [developer tools](${SITE_URL}/tools): MCP, CLI and agent skill setup.
- Embeddable badge: \`${SITE_URL}/api/badge/<scan-id>\` (SVG). Scorecard image: \`${SITE_URL}/api/scorecard/<company>\` (PNG).

${MARKDOWN_PAGES_LINE}

${footer('/')}`;
}

export function leaderboardMarkdown(entries: RankedLeaderboardEntry[], generatedAt: Date, failed: boolean): string {
  const versions = Array.from(new Set(entries.map((e) => e.scoreVersion).filter(Boolean)));
  const head = `# Agent Readiness Leaderboard

> Sites ranked by how easily AI coding agents can discover, parse and use them: the latest real scan per company, highest score first. Generated ${generatedAt.toISOString()} from the same data as ${SITE_URL}/leaderboard.

`;
  if (failed) {
    return `${head}The leaderboard data could not be loaded just now. Try again later or open ${SITE_URL}/leaderboard.

${footer('/leaderboard')}`;
  }
  if (entries.length === 0) {
    return `${head}No scans yet. Scan a site at ${SITE_URL}/ and it will appear here.

${footer('/leaderboard')}`;
  }
  const scoreLine =
    versions.length === 1 && versions[0] === ARS_SCORE_VERSION
      ? `All scores use the current scoring model, \`${ARS_SCORE_VERSION}\` (${ARS_LABEL}).`
      : `Score versions in this table: ${versions.map((v) => `\`${v}\``).join(', ') || 'unknown'}. Scores from different versions are not comparable.`;
  const escape = (s: string) => s.replace(/\|/g, '\\|');
  const rows = entries
    .map((e) => `| ${e.rank} | [${escape(e.company)}](${SITE_URL}/scan/${e.slug}) | ${escape(e.url)} | ${e.score} |`)
    .join('\n');
  return `${head}${entries.length} unique site${entries.length === 1 ? '' : 's'} ranked. ${scoreLine}

| Rank | Company | Scanned URL | Score |
|---:|---|---|---:|
${rows}

Each company links to its public scorecard. Scan another site: \`POST ${SITE_URL}/api/scan\` with \`{"url": "..."}\`, or ${SITE_URL}/.

${footer('/leaderboard')}`;
}

export function raceMarkdown(available: boolean): string {
  const status = available
    ? 'Races are switched on.'
    : "Races are not switched on on this deployment yet (the race API answers 503). The [navigation probe](" + SITE_URL + '/simulate) works without it.';
  return `# Live Agent Race

> Give Claude Code, OpenCode and Codex the same task on your site and watch them work live: every request, every dead end, the cost, and whether the answer is backed by a page they read.

Status: ${status}

## How a race works

1. You give a website and a task (up to 300 characters, e.g. "How do I install the SDK and make a first request?") and your email.
2. Claude Code, OpenCode and Codex CLI (via gateway) each start at your site in their own sandbox, all on the same model.
3. The race page streams every request each agent makes, where it gets stuck, what it costs, and grades whether its final answer is supported by a page it actually read.

Live races cost real money to run, so each email gets 2 a day. A race someone already ran on the same site and task in the last 24 hours opens instantly and doesn't count.

## API

- \`POST ${SITE_URL}/api/race\` with \`{"site": "...", "intent": "...", "email": "..."}\` starts a race (or returns a cached one): \`202 {"raceId", "cached", "position"}\`. The email is required and stored as a lead. Limit: ${RATE_LIMITS.race}.
- \`GET ${SITE_URL}/api/race/<raceId>\`: the race record and every event so far.
- \`GET ${SITE_URL}/api/race/<raceId>/events\`: live events as Server-Sent Events (finished races replay instantly).
- Watch in a browser: \`${SITE_URL}/race/<raceId>\`.

Full request and response shapes: [/openapi.json](${SITE_URL}/openapi.json).

${footer('/race')}`;
}

export function mcpMarkdown(): string {
  return `# Glintbase MCP Server

> A hosted, zero-auth Model Context Protocol server for agent-readiness audits. Connect any MCP client to \`${MCP_URL}\`.

- Endpoint: \`${MCP_URL}\` (Streamable HTTP, JSON-RPC 2.0). Protocol versions: 2026-07-28 (modern) and 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05.
- Server card: [${MCP_URL}/server-card](${MCP_URL}/server-card). Also listed in the [AI catalog](${SITE_URL}/.well-known/ai-catalog.json).
- Authentication: none. Limit: ${RATE_LIMITS.mcp} per IP; some tools run full scans.
- \`GET ${MCP_URL}\` without \`Accept: text/event-stream\` returns a JSON description of the server (tools, prompts, resources).

## Hosted tools

${mcpToolLines()}

The server also exposes prompts and resources built from the bundled skills (\`prompts/list\`, \`resources/list\`).

## Connect

- Claude Desktop, Cursor, Windsurf and other clients that take a remote URL: add \`${MCP_URL}\`.

## Local servers

- \`npx @glintbase/cli mcp\`: the full local tool set (stdio), including tools the hosted endpoint does not expose; \`--share\` opens a temporary public tunnel to your local codebase.
- \`npx -y @glintbase/mcp\`: a separate stdio scanner server.

${footer('/mcp')}`;
}

export function toolsMarkdown(): string {
  return `# Glintbase Developer Tools: MCP, CLI and Agent Skills

> Three ways to run the Glintbase agent-readiness scanner: an MCP server (in-editor and remote agents), a CLI (terminal and CI gates), and agent skills (playbooks for coding agents).

## MCP server

- Remote: \`${MCP_URL}\` (no API key). Details: [/mcp.md](${SITE_URL}/mcp.md).
- Local codebase tunnel: \`npx @glintbase/cli mcp --share\`.

## CLI (@glintbase/cli)

- Audit a URL or a local folder: \`npx @glintbase/cli audit https://docs.example.com\`
- Simulate an agent: \`npx @glintbase/cli simulate --agent claude-code --intent "Authenticate and call API"\`
- CI gate: \`npx @glintbase/cli ci --fail-under 75\`
- Package: https://www.npmjs.com/package/@glintbase/cli

## Agent skills

Bundled Markdown playbooks (\`skill://glintbase/*\`), readable through the MCP tool \`glintbase_get_skill\` or installed into a project with \`npx @glintbase/cli skill install <name>\`.

## Real agents on your site

- [Live Agent Race](${SITE_URL}/race): Claude Code, OpenCode and Codex run the same task on your site in sandboxes.
- [Navigation probe](${SITE_URL}/simulate): an instant check of how navigable your docs are.

${footer('/tools')}`;
}

export function simulateMarkdown(): string {
  return `# Simulate: Navigation Probe

> Walk your site the way coding agents look for docs. Every step is a real request: see statuses, dead ends and which agent files are missing.

- A lightweight planner follows your links the way an agent would and checks llms.txt, openapi.json, robots.txt and auth.md.
- Every status, size and time is measured. This is not a full agent run; to watch real agents, use the [Live Agent Race](${SITE_URL}/race).
- In a browser: ${SITE_URL}/simulate?target=<url>

## API

\`POST ${SITE_URL}/api/simulate\` with \`{"target": "https://docs.example.com", "intent": "..."}\`. The response streams newline-delimited JSON events (\`init\`, progress events, then \`complete\` with the result or \`error\`). Limit: ${RATE_LIMITS.simulate} per IP. Spec: [/openapi.json](${SITE_URL}/openapi.json).

${footer('/simulate')}`;
}
