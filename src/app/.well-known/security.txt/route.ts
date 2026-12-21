export const dynamic = 'force-static';

/** RFC 9116 security.txt. Renew Expires before 2027-12-17. */
export function GET() {
  const body = [
    'Contact: mailto:research@glintbase.dev',
    'Expires: 2027-12-17T00:00:00Z',
    'Preferred-Languages: en',
    'Canonical: https://scan.glintbase.dev/.well-known/security.txt',
    '',
  ].join('\n');
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
