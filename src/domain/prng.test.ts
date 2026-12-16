import { describe, expect, it } from 'vitest';
import { createPrng } from './prng';

describe('createPrng', () => {
  it('produces identical sequence of floats in [0, 1) for the same seed and diverges for different seeds', () => {
    const rngA1 = createPrng(20261216);
    const rngA2 = createPrng(20261216);
    const rngB = createPrng(99999999);

    const seqA1 = Array.from({ length: 20 }, () => rngA1());
    const seqA2 = Array.from({ length: 20 }, () => rngA2());
    const seqB = Array.from({ length: 20 }, () => rngB());

    expect(seqA1).toEqual(seqA2);
    expect(seqA1).not.toEqual(seqB);

    for (const value of seqA1) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
