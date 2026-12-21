import { SITE_URL } from '@/lib/agentFiles/markdown';

export const dynamic = 'force-static';

/**
 * RFC 9727 API catalog: an RFC 9264 linkset pointing at the public API's OpenAPI description
 * (service-desc) and its agent-facing documentation (service-doc). There is no health endpoint,
 * so no `status` link.
 */
const LINKSET = {
  linkset: [
    {
      anchor: `${SITE_URL}/`,
      'service-desc': [{ href: `${SITE_URL}/openapi.json`, type: 'application/vnd.oai.openapi+json' }],
      'service-doc': [{ href: `${SITE_URL}/agents.md`, type: 'text/markdown' }],
    },
  ],
};

const HEADERS = {
  'Content-Type': 'application/linkset+json',
  Link: `<${SITE_URL}/.well-known/api-catalog>; rel="api-catalog"`,
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=3600, s-maxage=3600',
};

export function GET() {
  return new Response(JSON.stringify(LINKSET, null, 2), { status: 200, headers: HEADERS });
}

/** RFC 9727 section 2: the catalog must also answer HEAD. */
export function HEAD() {
  return new Response(null, { status: 200, headers: HEADERS });
}
