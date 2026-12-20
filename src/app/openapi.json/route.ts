import { OPENAPI_SPEC } from '@/lib/agentFiles/openapi';

export const dynamic = 'force-static';

/** OpenAPI 3.1 description of the public API (src/lib/agentFiles/openapi.ts). */
export function GET() {
  return new Response(JSON.stringify(OPENAPI_SPEC, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.oai.openapi+json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
