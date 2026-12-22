import { SITE_URL } from '@/lib/agentFiles/markdown';
import { MCP_URL, RATE_LIMITS } from '@/lib/agentFiles/pages';

export const dynamic = 'force-static';

/**
 * auth.md: how agents authenticate to scan.glintbase.dev. The honest answer is "they don't":
 * every public endpoint is credential-free and limited per IP. Each auth.md stage is stated
 * explicitly (as not required) so agents don't go looking for a token flow that doesn't exist.
 */
export function GET() {
  const body = `# Authentication: Glintbase Scanner

> scan.glintbase.dev needs no authentication. There are no API keys, no OAuth and no bearer tokens. Send requests without credentials; abuse is limited per IP address instead.

## 1. Discover endpoints

- Scan API: \`POST ${SITE_URL}/api/scan\`
- Navigation probe: \`POST ${SITE_URL}/api/simulate\`
- Live Agent Race: \`POST ${SITE_URL}/api/race\`
- Hosted MCP (Streamable HTTP, JSON-RPC 2.0): \`${MCP_URL}\`
- Request and response shapes: [/openapi.json](${SITE_URL}/openapi.json). Catalog: [/.well-known/api-catalog](${SITE_URL}/.well-known/api-catalog).

There is no \`/.well-known/oauth-protected-resource\` document because no endpoint is protected.

## 2. Pick a method

There is one method: none. Call the endpoints anonymously.

## 3. Client registration

Not required. There is nothing to register and no client_id. Call the API directly:

\`\`\`bash
curl -N -X POST ${SITE_URL}/api/scan \\
  -H 'content-type: application/json' \\
  -d '{"url": "https://docs.example.com"}'
\`\`\`

## 4. Token claim

Not applicable: there is no token to claim.

## 5. Token exchange

Not applicable: there is no token endpoint and no token exchange.

## 6. Using a token

Don't send one. An \`Authorization: Bearer <token>\` header or a \`?key=\` parameter is ignored: it grants nothing and does not raise any limit.

## 7. Errors

| HTTP | When | What to do |
|---|---|---|
| 400 | Malformed body or a URL the scanner refuses (code \`INVALID_URL\` or \`SSRF_BLOCKED\`: private, loopback or cloud-metadata addresses) | Fix the request; scan only public URLs |
| 429 | Over the per-IP limit, or the scan API is at capacity (code \`SERVER_BUSY\`) | Wait for \`Retry-After\` seconds, then retry |

Per-IP limits: scans ${RATE_LIMITS.scan}; navigation probes ${RATE_LIMITS.simulate}; races ${RATE_LIMITS.race}; MCP ${RATE_LIMITS.mcp}.

The hosted MCP endpoint answers JSON-RPC errors: \`-32600\` for an invalid request, \`-32602\` for invalid params (including a refused \`target\` URL or an unknown tool), \`-32601\` for an unknown method.

## 8. Revocation

Not applicable: no credentials are issued, so there is nothing to revoke.

## Contact

Security reports: research@glintbase.dev ([security.txt](${SITE_URL}/.well-known/security.txt)).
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
