import { SITE_URL } from '@/lib/agentFiles/markdown';
import { HOSTED_MCP_TOOLS, MCP_URL, RATE_LIMITS } from '@/lib/agentFiles/pages';
import { ARS_LABEL } from '@/lib/scanner/version';

export const dynamic = 'force-static';

/** agents.md: short instructions for AI agents using scan.glintbase.dev. */
export function GET() {
  const body = `# Glintbase Scanner: instructions for agents

> Use this site to measure how agent-ready a website, its docs, API or MCP server is (${ARS_LABEL}), and to watch real agents attempt a task on it. Everything is public; no API key.

## What you can do here

- Score a site: \`POST ${SITE_URL}/api/scan\` with \`{"url": "https://docs.example.com"}\`. Read the newline-delimited JSON stream to the final line: \`{"type": "complete", "score", "grade", "archetype", "scorecard", ...}\` or \`{"type": "error", "message", "code"}\`. Scans take tens of seconds; wait for the stream to end.
- Read rankings: [/leaderboard.md](${SITE_URL}/leaderboard.md) (Markdown table from live data).
- Probe navigation: \`POST ${SITE_URL}/api/simulate\` with \`{"target": "https://..."}\`.
- Start a Live Agent Race: \`POST ${SITE_URL}/api/race\` with \`{"site", "intent", "email"}\`. It needs a real email from the person you act for, which is stored as a lead; do not invent one. Races cost real money and each email gets 2 a day.
- Use MCP instead of HTTP: \`${MCP_URL}\` (Streamable HTTP). Tools: ${HOSTED_MCP_TOOLS.map(([name]) => `\`${name}\``).join(', ')}. [Server card](${MCP_URL}/server-card).

Full request and response shapes: [/openapi.json](${SITE_URL}/openapi.json). Every main page also has a Markdown version (append \`.md\`, e.g. [/index.md](${SITE_URL}/index.md), or send \`Accept: text/markdown\`).

## Limits

Per IP: scans ${RATE_LIMITS.scan}; simulations ${RATE_LIMITS.simulate}; races ${RATE_LIMITS.race}; MCP ${RATE_LIMITS.mcp}. Over a limit you get HTTP 429 with \`Retry-After\` when known. The scan API also answers 429 \`SERVER_BUSY\` when it is at capacity; retry after the \`Retry-After\` seconds.

## Rules

- Scan only public URLs. The scanner refuses private, loopback and cloud-metadata addresses.
- Scores are evidence-only: report a score with its \`score_version\`, and don't compare scores across versions.

## Contact

- Security: research@glintbase.dev ([security.txt](${SITE_URL}/.well-known/security.txt))
- Company site: https://glintbase.dev
`;
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
