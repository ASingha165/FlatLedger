import { describe, expect, it } from 'vitest';
import {
  hashPinPbkdf2,
  sha256Hex,
  signHmacSession,
  verifyHmacSession,
  verifyPinPbkdf2,
} from '../worker/src/crypto';

describe('Cloudflare Worker Crypto (PBKDF2 PIN & HMAC Sessions)', () => {
  it('hashes a 6-digit PIN with random salt and verifies correctly', async () => {
    const hash1 = await hashPinPbkdf2('482910');
    const hash2 = await hashPinPbkdf2('482910');
    expect(hash1).not.toBe(hash2); // unique random salt
    expect(await verifyPinPbkdf2('482910', hash1)).toBe(true);
    expect(await verifyPinPbkdf2('482911', hash1)).toBe(false);
  });

  it('signs and verifies short-lived HMAC sessions and rejects expired or tampered tokens', async () => {
    const secret = 'test-session-secret-32-bytes-long';
    const validToken = await signHmacSession(
      {
        buildingId: 'default-building',
        csrfToken: 'csrf123',
        sessionVersion: 1,
        exp: Date.now() + 60_000,
      },
      secret
    );
    const verified = await verifyHmacSession<{ buildingId: string; exp: number }>(
      validToken,
      secret
    );
    expect(verified?.buildingId).toBe('default-building');

    const tampered = `${validToken.slice(0, -2)}aa`;
    expect(await verifyHmacSession(tampered, secret)).toBeNull();

    const expiredToken = await signHmacSession(
      {
        buildingId: 'default-building',
        exp: Date.now() - 1000,
      },
      secret
    );
    expect(await verifyHmacSession(expiredToken, secret)).toBeNull();
  });

  it('hashes recovery tokens deterministically with SHA-256', async () => {
    const h1 = await sha256Hex('token-abc');
    const h2 = await sha256Hex('token-abc');
    const h3 = await sha256Hex('token-xyz');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1.length).toBe(64);
  });
});
