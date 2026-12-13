/**
 * Server-only client for the private Glintbase Sim Service (real agent races).
 *
 * Browsers never talk to the service: glintscanner's API routes sign every request with
 * SIM_SHARED_SECRET and pass only hashed visitor identities, so the secret, raw emails and IPs
 * stay here. Signature format (must match the service): hex HMAC-SHA256(secret,
 * `${timestamp}.${METHOD}.${path}.${body}`) in x-glintbase-signature, timestamp in ms.
 */
import { createHash, createHmac } from 'node:crypto';

export const RACE_ID_RE = /^[a-z0-9]{8,40}$/;

export function simServiceConfigured(): boolean {
  return Boolean(process.env.SIM_SERVICE_URL && (process.env.SIM_SHARED_SECRET || '').length >= 32);
}

export function signSimRequest(secret: string, timestamp: string, method: string, path: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${method.toUpperCase()}.${path}.${body}`).digest('hex');
}

/** One-way, keyed hash so the service can count per visitor without ever seeing the value. */
export function hashIdentity(kind: 'email' | 'ip', value: string): string {
  const secret = process.env.SIM_SHARED_SECRET || '';
  return createHash('sha256').update(`${secret}:${kind}:${value.trim().toLowerCase()}`).digest('hex');
}

export async function simFetch(method: 'GET' | 'POST', path: string, body?: unknown, init: { signal?: AbortSignal } = {}): Promise<Response> {
  const base = (process.env.SIM_SERVICE_URL || '').replace(/\/+$/, '');
  const secret = process.env.SIM_SHARED_SECRET || '';
  const payload = body === undefined ? '' : JSON.stringify(body);
  const ts = String(Date.now());
  return fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-glintbase-timestamp': ts,
      'x-glintbase-signature': signSimRequest(secret, ts, method, path, payload),
    },
    body: method === 'POST' ? payload : undefined,
    cache: 'no-store',
    signal: init.signal,
  });
}
