import { SITE_URL } from '@/lib/agentFiles/markdown';
import { HOSTED_MCP_TOOLS, MARKDOWN_PAGES_LINE, MCP_URL, RATE_LIMITS } from '@/lib/agentFiles/pages';
import { ARS_LABEL, ARS_SCORE_VERSION } from '@/lib/scanner/version';

export const dynamic = 'force-static';

/** llms.txt (https://llmstxt.org): Markdown index of the scanner for agents. */
export function GET() {
  const body = `# Glintbase Scanner

> Glintbase Scanner (${SITE_URL}) measures how well AI agents can discover, read and use a website, its documentation, APIs and MCP servers, and scores it with the Agent Readiness Score (${ARS_LABEL}, score_version \`${ARS_SCORE_VERSION}\`, 0 to 100). Only evidence the scanner actually observes earns points. Free and without sign-up: scan in the browser, over a public HTTP API, or through a hosted MCP server.

${MARKDOWN_PAGES_LINE}

## Scanner

- [Home](${SITE_URL}/index.md): what a scan checks (Discovery, Access, Usability, Payments), archetype scaling, and the ways to run one.
- [Leaderboard](${SITE_URL}/leaderboard.md): every scanned site ranked by its latest current-model score, generated from live scan data. HTML: [/leaderboard](${SITE_URL}/leaderboard).
- Public scorecards: \`${SITE_URL}/scan/<company>\` (HTML), linked from the leaderboard.

## Watch agents on a site

- [Live Agent Race](${SITE_URL}/race.md): Claude Code, OpenCode and Codex take the same task on a site in their own sandboxes; every request is recorded and each answer is checked against the pages the agent read. HTML: [/race](${SITE_URL}/race).
- [Navigation probe](${SITE_URL}/simulate.md): real requests through a site's links and agent files (llms.txt, openapi.json, robots.txt, auth.md); not a full agent run. HTML: [/simulate](${SITE_URL}/simulate).

## API

- [OpenAPI 3.1](${SITE_URL}/openapi.json): the public API (scan, simulate, race, badge, scorecard image, MCP). Catalog: [/.well-known/api-catalog](${SITE_URL}/.well-known/api-catalog) (RFC 9727).
- Scan: \`POST ${SITE_URL}/api/scan\` with \`{"url": "https://..."}\`; streams newline-delimited JSON and ends with a \`complete\` or \`error\` line.
- Simulate: \`POST ${SITE_URL}/api/simulate\` with \`{"target": "https://..."}\`; streams newline-delimited JSON.
- Race: \`POST ${SITE_URL}/api/race\` with \`{"site", "intent", "email"}\`; then \`GET /api/race/<id>\` or the SSE stream \`GET /api/race/<id>/events\`.
- No authentication. Per-IP limits: scans ${RATE_LIMITS.scan}, simulations ${RATE_LIMITS.simulate}, races ${RATE_LIMITS.race}, MCP ${RATE_LIMITS.mcp}. Over the limit: HTTP 429.

## MCP server

- [MCP gateway](${SITE_URL}/mcp.md): setup for Claude, Cursor, Windsurf and other clients. Endpoint \`${MCP_URL}\` (Streamable HTTP, JSON-RPC 2.0, no auth).
- [Server card](${MCP_URL}/server-card) and [AI catalog](${SITE_URL}/.well-known/ai-catalog.json).
${HOSTED_MCP_TOOLS.map(([name, description]) => `- \`${name}\`: ${description}.`).join('\n')}

## Tools

- [Developer tools](${SITE_URL}/tools.md): the CLI (\`npx @glintbase/cli audit <url>\`, CI gates), local MCP servers and agent skills.

## Optional

- [Agent instructions](${SITE_URL}/agents.md): what agents can do here, limits and contact.
- [Authentication](${SITE_URL}/auth.md): none needed; per-IP limits and error codes.
- [Agent Resource Discovery](${SITE_URL}/.well-known/ard.json) · [security.txt](${SITE_URL}/.well-known/security.txt) · [Sitemap](${SITE_URL}/sitemap.xml)
- [Glintbase](https://glintbase.dev/llms.txt): the company site, methodology, research and docs.
- [Source code](https://github.com/Glintbase/glintscanner)
`;
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
