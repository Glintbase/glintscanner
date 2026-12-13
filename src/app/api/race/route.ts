import { validateLeadEmail } from '@/lib/leads';
import { platformClientIp } from '@/lib/clientIp';
import { hashIdentity, simFetch, simServiceConfigured } from '@/lib/sim/serviceClient';
import { createAdminSupabaseClient } from '@/lib/supabase/service';
import { scanLog } from '@/lib/scanner/v2/scanLogger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Starts a live agent race (or returns a cached one): POST { site, intent, email }.
 * The email is required (the gate), stored as a lead, and only its keyed hash reaches the
 * Sim Service, which enforces per-email, per-IP, per-site and daily-spend limits.
 */
export async function POST(req: Request) {
  if (!simServiceConfigured()) {
    return Response.json({ error: "Live agent races aren't available yet." }, { status: 503 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const validated = validateLeadEmail(body?.email);
  if (!validated.ok || !validated.email) {
    return Response.json({ error: validated.error }, { status: 400 });
  }
  const site = typeof body?.site === 'string' ? body.site.trim().slice(0, 300) : '';
  const intent = typeof body?.intent === 'string' ? body.intent.trim().slice(0, 300) : '';
  if (!site || !intent) {
    return Response.json({ error: 'A website and a task are required.' }, { status: 400 });
  }

  const ip = platformClientIp(req.headers) || 'unknown';
  await storeLead(validated.email, site);

  let upstream: Response;
  try {
    upstream = await simFetch('POST', '/races', {
      site,
      intent,
      emailHash: hashIdentity('email', validated.email),
      ipHash: hashIdentity('ip', ip),
    });
  } catch (err: any) {
    scanLog('error', 'race_service_unreachable', { error: err?.message });
    return Response.json({ error: 'The race service is not reachable right now.' }, { status: 502 });
  }

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return Response.json({ error: data?.error || 'Could not start the race.', reason: data?.reason }, { status: upstream.status === 401 ? 502 : upstream.status });
  }
  return Response.json({ raceId: data.raceId, cached: Boolean(data.cached), position: data.position ?? 0 }, { status: 202 });
}

/** Best effort, like the scan gate: a storage problem never blocks the race. */
async function storeLead(email: string, site: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { error } = await createAdminSupabaseClient()
      .from('scan_leads')
      .insert([{ email, scanned_url: site, source: 'race_gate' }]);
    if (error && error.code !== '23505') scanLog('warn', 'race_lead_insert_failed', { code: error.code });
  } catch (err: any) {
    scanLog('warn', 'race_lead_insert_failed', { error: err?.message });
  }
}
