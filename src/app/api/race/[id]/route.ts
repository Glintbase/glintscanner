import { RACE_ID_RE, simFetch, simServiceConfigured } from '@/lib/sim/serviceClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Race record plus every event so far (used for share links and server rendering). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!simServiceConfigured()) return Response.json({ error: 'Live agent races are not available.' }, { status: 503 });
  if (!RACE_ID_RE.test(params.id)) return Response.json({ error: 'Race not found' }, { status: 404 });
  try {
    const upstream = await simFetch('GET', `/races/${params.id}`);
    const data = await upstream.json().catch(() => ({}));
    return Response.json(data, { status: upstream.status, headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ error: 'The race service is not reachable right now.' }, { status: 502 });
  }
}
