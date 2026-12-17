import { keyDirectory, scannerSigningKey } from '@/lib/scanner/v2/webBotAuth';

/**
 * Web Bot Auth key directory for the scanner (draft-meunier-webbotauth-httpsig-directory-00), named by
 * the `Signature-Agent: sig1="https://scan.glintbase.dev"` header on signed scanner requests (ARS 3.4,
 * S8; see src/lib/scanner/v2/webBotAuth.ts). Serves the public key derived from SCANNER_SIGNING_KEY,
 * and 404 when no key is configured, so nothing is published until signing is set up.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MEDIA_TYPE = 'application/http-message-signatures-directory+json';

export async function GET() {
  const key = scannerSigningKey();
  if (!key) return new Response('Not found', { status: 404 });
  return new Response(JSON.stringify(keyDirectory(key), null, 2), {
    status: 200,
    headers: {
      'Content-Type': MEDIA_TYPE,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
