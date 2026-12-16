import { describe, expect, it } from 'vitest';
import type { Participant } from '../types/room';
import {
  buildWheelSlices,
  computeWheelTargetRotation,
  findSliceUnderPointer,
  WHEEL_POINTER_ANGLE_RAD,
} from './wheel';

function makeParticipant(
  id: string,
  name: string,
  effectiveCount: number,
  isActive = true,
): Participant {
  return {
    id,
    name,
    color: '#38BDF8',
    isActive,
    pickCount: effectiveCount,
    effectiveCount,
  };
}

describe('wheel geometry domain', () => {
  it('creates slices proportional to exponential decay probabilities summing to 2*PI and lands pointer inside winner slice for any seed', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 2), // weight 0.25 -> 1/13
      bartek: makeParticipant('bartek', 'Bartek', 0), // weight 1.0 -> 4/13
      celina: makeParticipant('celina', 'Celina', 0), // weight 1.0 -> 4/13
      dawid: makeParticipant('dawid', 'Dawid', 0), // weight 1.0 -> 4/13
      ewa: makeParticipant('ewa', 'Ewa', 0, false), // inactive -> excluded
    };

    const slices = buildWheelSlices(participants, 0.5);
    expect(slices).toHaveLength(4);
    expect(slices[0]?.startAngle).toBeCloseTo(0, 6);
    expect(slices[slices.length - 1]?.endAngle).toBeCloseTo(Math.PI * 2, 6);

    const aniaSlice = slices.find((s) => s.participant.id === 'ania')!;
    expect(aniaSlice.angleSpan).toBeCloseTo((Math.PI * 2) / 13, 6);

    // Across 100 seeds and every active winner, target rotation does 5-8 full turns and lands pointer strictly inside winner slice
    let currentRotation = 0;
    for (let seed = 1; seed <= 100; seed += 1) {
      for (const winnerId of ['ania', 'bartek', 'celina', 'dawid']) {
        const targetRotation = computeWheelTargetRotation({
          slices,
          winnerId,
          seed: seed * 101 + winnerId.charCodeAt(0),
          currentRotation,
        });

        const deltaTurns = (targetRotation - currentRotation) / (Math.PI * 2);
        expect(deltaTurns).toBeGreaterThanOrEqual(5);
        expect(deltaTurns).toBeLessThanOrEqual(9);

        const landed = findSliceUnderPointer(
          slices,
          targetRotation,
          WHEEL_POINTER_ANGLE_RAD,
        );
        expect(landed?.participant.id).toBe(winnerId);
      }
      currentRotation = (seed * 1.37) % (Math.PI * 2);
    }
  });
});
