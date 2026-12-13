import { RACE_ID_RE, simFetch, simServiceConfigured } from '@/lib/sim/serviceClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Live race events as Server-Sent Events, passed through from the Sim Service. The service
 * replays stored events first, so reconnecting clients rebuild the whole race (they de-duplicate
 * by event seq) and finished races replay instantly.
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!simServiceConfigured()) return new Response('Live agent races are not available.', { status: 503 });
  if (!RACE_ID_RE.test(params.id)) return new Response('Race not found', { status: 404 });

  let upstream: Response;
  try {
    upstream = await simFetch('GET', `/races/${params.id}/events`, undefined, { signal: req.signal });
  } catch {
    return new Response('The race service is not reachable right now.', { status: 502 });
  }
  if (!upstream.ok || !upstream.body) {
    return new Response(upstream.status === 404 ? 'Race not found' : 'Could not open the race stream.', { status: upstream.status === 404 ? 404 : 502 });
  }
  return new Response(upstream.body, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
