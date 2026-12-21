/**
 * Web Bot Auth request signing for the scanner (ARS 3.4, S8): HTTP Message Signatures (RFC 9421),
 * Ed25519, following draft-meunier-webbotauth-httpsig-protocol-02 §5.2. It is the scheme Glintbase's
 * signed-agent study (E6) used, ported from that harness's webbotauth.py:
 * - covered components: "@authority" and "signature-agent";key="sig1";
 * - @signature-params: created, expires (+300 s), keyid (base64url JWK SHA-256 thumbprint, RFC 7638 /
 *   RFC 8037), alg="ed25519", nonce (64 random bytes, base64: Cloudflare's reference verifier rejects
 *   other lengths), tag="web-bot-auth";
 * - Signature-Agent in the dictionary form keyed by the label, pointing at the host that serves the
 *   key directory (draft-meunier-webbotauth-httpsig-directory-00):
 *   https://scan.glintbase.dev/.well-known/http-message-signatures-directory.
 *
 * Off unless SCORING_POLICY.signRequests is true AND SCANNER_SIGNING_KEY (an Ed25519 private key,
 * PKCS#8 PEM; literal "\n" sequences allowed) is set. The key never enters the repository. Signing
 * has no score effect: E6 found it changed no edge decision.
 */

import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify, type KeyObject } from 'node:crypto';
import { SCORING_POLICY } from '../scoringPolicy';

export const SIGNATURE_AGENT = 'https://scan.glintbase.dev';
const LABEL = 'sig1';
const TAG = 'web-bot-auth';
const VALIDITY_S = 300;
const NONCE_BYTES = 64;

export interface PublicJwk {
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
}

/** RFC 7638 thumbprint (required members, lexicographic order, no whitespace; RFC 8037 A.3). */
export function jwkThumbprint(jwk: PublicJwk): string {
  const canon = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
  return createHash('sha256').update(canon).digest('base64url');
}

export function publicJwkOf(key: KeyObject): PublicJwk {
  const jwk = createPublicKey(key).export({ format: 'jwk' }) as { kty: string; crv: string; x: string };
  if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519') throw new Error('SCANNER_SIGNING_KEY must be an Ed25519 key');
  return { kty: 'OKP', crv: 'Ed25519', x: jwk.x };
}

let cachedKey: KeyObject | null | undefined;

/** The scanner's signing key from SCANNER_SIGNING_KEY, or null when unset or unreadable. */
export function scannerSigningKey(): KeyObject | null {
  if (cachedKey !== undefined) return cachedKey;
  const pem = process.env.SCANNER_SIGNING_KEY;
  try {
    cachedKey = pem ? createPrivateKey(pem.replace(/\\n/g, '\n')) : null;
    if (cachedKey) publicJwkOf(cachedKey);
  } catch {
    cachedKey = null;
  }
  return cachedKey;
}

/** For tests: forget the cached key so a changed SCANNER_SIGNING_KEY is read again. */
export function resetScannerSigningKey(): void {
  cachedKey = undefined;
}

/** The JWK Set the key directory serves (public key only). */
export function keyDirectory(key: KeyObject): { keys: Array<PublicJwk & { kid: string; use: 'sig' }> } {
  const jwk = publicJwkOf(key);
  return { keys: [{ ...jwk, kid: jwkThumbprint(jwk), use: 'sig' }] };
}

/** RFC 9421 @authority: lowercase host, port only when not the scheme default (URL.host omits it). */
export function authorityOf(url: string): string {
  return new URL(url).host.toLowerCase();
}

function signatureBase(authority: string, agentValue: string, params: string): string {
  return [`"@authority": ${authority}`, `"signature-agent";key="${LABEL}": ${agentValue}`, `"@signature-params": ${params}`].join('\n');
}

/** Signature-Agent, Signature-Input and Signature headers for one request (one per redirect hop). */
export function signatureHeaders(key: KeyObject, url: string, now = Date.now(), nonce?: string): Record<string, string> {
  const created = Math.floor(now / 1000);
  const n = nonce ?? randomBytes(NONCE_BYTES).toString('base64');
  const keyid = jwkThumbprint(publicJwkOf(key));
  const agentValue = `"${SIGNATURE_AGENT}"`;
  const params =
    `("@authority" "signature-agent";key="${LABEL}");created=${created};expires=${created + VALIDITY_S}` +
    `;keyid="${keyid}";alg="ed25519";nonce="${n}";tag="${TAG}"`;
  const signature = sign(null, Buffer.from(signatureBase(authorityOf(url), agentValue, params)), key).toString('base64');
  return {
    'Signature-Agent': `${LABEL}=${agentValue}`,
    'Signature-Input': `${LABEL}=${params}`,
    Signature: `${LABEL}=:${signature}:`,
  };
}

/** Headers to add when the S8 switch is on and a key is configured; otherwise none. */
export function requestSignatureHeaders(url: string): Record<string, string> {
  if (!SCORING_POLICY.signRequests) return {};
  const key = scannerSigningKey();
  return key ? signatureHeaders(key, url) : {};
}

/** Minimal verifier for our own header shape (tests and self-checks). */
export function verifySignatureHeaders(publicKey: KeyObject, url: string, headers: Record<string, string>): boolean {
  try {
    const params = headers['Signature-Input'].slice(LABEL.length + 1);
    const agentValue = headers['Signature-Agent'].slice(LABEL.length + 1);
    const sig = Buffer.from(headers.Signature.slice(LABEL.length + 1).replace(/^:|:$/g, ''), 'base64');
    return verify(null, Buffer.from(signatureBase(authorityOf(url), agentValue, params)), publicKey, sig);
  } catch {
    return false;
  }
}
