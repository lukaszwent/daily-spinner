import { describe, expect, it } from 'vitest';
import { hashPin, isValidPinFormat, verifyPin } from './crypto';

describe('PIN crypto domain', () => {
  it('validates 4-digit PIN format and hashes/verifies SHA-256 hex digest accurately', async () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('0007')).toBe(true);
    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('12345')).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);

    // Known SHA-256 hex digest of ASCII "1234"
    const hash = await hashPin('1234');
    expect(hash).toBe(
      '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4',
    );
    await expect(verifyPin('1234', hash)).resolves.toBe(true);
    await expect(verifyPin('9999', hash)).resolves.toBe(false);
  });
});
