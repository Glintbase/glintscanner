import { SITE_URL } from '@/lib/agentFiles/markdown';
import { MCP_URL } from '@/lib/agentFiles/pages';
import { ARS_SCORE_VERSION, GLINTBASE_VERSION } from '@/lib/scanner/version';

export const dynamic = 'force-static';

/**
 * Agent Resource Discovery manifest, served as application/ard+json, in the shape of
 * draft-bu-dawn-ard-discovery-00: a top-level `entries` array whose entries each carry
 * `identifier`, `displayName`, `type` and a `url`. The homepage links here with
 * `Link: <...>; rel="ard"` (src/middleware.ts). The Web Bot Auth key directory is left out
 * until signed scanner requests (S8) ship.
 */
const ENTRIES: ReadonlyArray<[key: string, displayName: string, type: string, mediaType: string, url: string]> = [
  ['llms-txt', 'llms.txt index', 'llms-txt', 'text/plain', `${SITE_URL}/llms.txt`],
  ['agents-md', 'Agent instructions (agents.md)', 'agent-instructions', 'text/markdown', `${SITE_URL}/agents.md`],
  ['home-md', 'Home page (Markdown)', 'markdown', 'text/markdown', `${SITE_URL}/index.md`],
  ['leaderboard', 'Leaderboard', 'documentation', 'text/html', `${SITE_URL}/leaderboard`],
  ['leaderboard-md', 'Leaderboard (Markdown)', 'markdown', 'text/markdown', `${SITE_URL}/leaderboard.md`],
  ['race', 'Live Agent Race', 'documentation', 'text/html', `${SITE_URL}/race`],
  ['race-md', 'Live Agent Race (Markdown)', 'markdown', 'text/markdown', `${SITE_URL}/race.md`],
  ['simulate-md', 'Navigation probe (Markdown)', 'markdown', 'text/markdown', `${SITE_URL}/simulate.md`],
  ['mcp-md', 'MCP gateway setup (Markdown)', 'markdown', 'text/markdown', `${SITE_URL}/mcp.md`],
  ['tools-md', 'Developer tools (Markdown)', 'markdown', 'text/markdown', `${SITE_URL}/tools.md`],
  ['openapi', 'OpenAPI 3.1 description', 'openapi', 'application/vnd.oai.openapi+json', `${SITE_URL}/openapi.json`],
  ['api-catalog', 'API catalog (RFC 9727)', 'api-catalog', 'application/linkset+json', `${SITE_URL}/.well-known/api-catalog`],
  ['scan-api', 'Readiness scan API', 'api', 'application/x-ndjson', `${SITE_URL}/api/scan`],
  ['simulate-api', 'Navigation probe API', 'api', 'application/x-ndjson', `${SITE_URL}/api/simulate`],
  ['race-api', 'Live Agent Race API', 'api', 'application/json', `${SITE_URL}/api/race`],
  ['mcp', 'Hosted MCP server (Streamable HTTP)', 'mcp', 'application/json', MCP_URL],
  ['mcp-server-card', 'MCP Server Card', 'mcp-server-card', 'application/mcp-server-card+json', `${MCP_URL}/server-card`],
  ['ai-catalog', 'AI Catalog', 'ai-catalog', 'application/json', `${SITE_URL}/.well-known/ai-catalog.json`],
  ['security-txt', 'security.txt', 'security', 'text/plain', `${SITE_URL}/.well-known/security.txt`],
  ['sitemap', 'Sitemap', 'sitemap', 'application/xml', `${SITE_URL}/sitemap.xml`],
];

export function GET() {
  const ard = {
    name: 'Glintbase Scanner',
    description:
      'Hosted Agent Readiness scanner: scores how well AI agents can discover, read and use a website, its docs, APIs and MCP servers, and races real agents on it.',
    version: GLINTBASE_VERSION,
    entries: ENTRIES.map(([key, displayName, type, mediaType, url]) => ({
      identifier: `scan.glintbase.dev:${key}`,
      displayName,
      type,
      mediaType,
      url,
    })),
    metadata: {
      company_site: 'https://glintbase.dev',
      github_repository: 'https://github.com/Glintbase/glintscanner',
      npm_cli: '@glintbase/cli',
      npm_mcp: '@glintbase/mcp',
      security_contact: 'research@glintbase.dev',
      ars_version: ARS_SCORE_VERSION,
      authentication: 'none',
    },
  };
  return new Response(JSON.stringify(ard, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/ard+json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
