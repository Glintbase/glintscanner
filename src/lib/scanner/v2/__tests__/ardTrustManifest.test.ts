import { describe, expect, it } from 'vitest';
import { evaluateArdTrustManifest } from '../probes/discovery';

describe('ard-trust-manifest (evidence-only)', () => {
  it('earns nothing for a declared but unverifiable trust manifest', () => {
    const r = evaluateArdTrustManifest({ entries: [], trustManifest: { signedBy: 'Registry', algorithm: 'ed25519' } });
    expect(r.status).toBe('skip');
    expect(r.earnedPoints).toBe(0);
    expect(r.message).not.toMatch(/\bverified in\b/i);
    expect(r.message).toMatch(/not verified/);
  });

  it('treats signature and attestation blocks the same way', () => {
    for (const ard of [{ signature: 'abc' }, { attestation: { by: 'x' } }]) {
      const r = evaluateArdTrustManifest(ard);
      expect(r.status).toBe('skip');
      expect(r.earnedPoints).toBe(0);
    }
  });

  it('is n/a without a declaration or without an ARD file', () => {
    expect(evaluateArdTrustManifest({ entries: [] }).status).toBe('na');
    expect(evaluateArdTrustManifest(null).status).toBe('na');
    expect(evaluateArdTrustManifest(undefined).earnedPoints).toBe(0);
  });
});
