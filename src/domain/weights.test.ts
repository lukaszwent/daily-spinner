import { describe, expect, it } from 'vitest';
import type { Participant } from '../types/room';
import {
  calculateNewParticipantEffectiveCount,
  calculateParticipantProbabilities,
  normalizeEffectiveCounts,
} from './weights';

function makeParticipant(
  id: string,
  name: string,
  effectiveCount: number,
  isActive = true,
  pickCount = effectiveCount,
): Participant {
  return {
    id,
    name,
    color: '#38BDF8',
    isActive,
    pickCount,
    effectiveCount,
  };
}

describe('weights domain', () => {
  it('computes exponential decay weights and probabilities matching the spec 4-person worked example', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 2),
      bartek: makeParticipant('bartek', 'Bartek', 0),
      celina: makeParticipant('celina', 'Celina', 0),
      dawid: makeParticipant('dawid', 'Dawid', 0),
    };

    const stats = calculateParticipantProbabilities(participants, 0.5);

    expect(stats.ania?.weight).toBeCloseTo(0.25, 6);
    expect(stats.ania?.probability).toBeCloseTo(1 / 13, 6); // ~7.7%
    expect(stats.bartek?.weight).toBeCloseTo(1.0, 6);
    expect(stats.bartek?.probability).toBeCloseTo(4 / 13, 6); // ~30.8%
    expect(stats.celina?.probability).toBeCloseTo(4 / 13, 6);
    expect(stats.dawid?.probability).toBeCloseTo(4 / 13, 6);
  });

  it('excludes inactive participants from weight sum and freezes their effectiveCount during normalization', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 2, true, 12),
      bartek: makeParticipant('bartek', 'Bartek', 3, true, 15),
      celina: makeParticipant('celina', 'Celina', 5, false, 9), // on vacation (inactive)
    };

    const statsBefore = calculateParticipantProbabilities(participants, 0.5);
    expect(statsBefore.celina?.probability).toBe(0);
    // Ania weight 0.25, Bartek weight 0.125 -> Ania 2/3, Bartek 1/3
    expect(statsBefore.ania?.probability).toBeCloseTo(2 / 3, 6);
    expect(statsBefore.bartek?.probability).toBeCloseTo(1 / 3, 6);

    const normalized = normalizeEffectiveCounts(participants);

    // Active min was 2 -> Ania becomes 0, Bartek becomes 1; pickCounts unchanged; inactive Celina stays frozen at 5
    expect(normalized.ania?.effectiveCount).toBe(0);
    expect(normalized.ania?.pickCount).toBe(12);
    expect(normalized.bartek?.effectiveCount).toBe(1);
    expect(normalized.bartek?.pickCount).toBe(15);
    expect(normalized.celina?.effectiveCount).toBe(5);

    // Probabilities after normalization are mathematically identical
    const statsAfter = calculateParticipantProbabilities(normalized, 0.5);
    expect(statsAfter.ania?.probability).toBeCloseTo(2 / 3, 6);
    expect(statsAfter.bartek?.probability).toBeCloseTo(1 / 3, 6);
  });

  it('computes rounded average effectiveCount of active participants for a new joiner', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 0, true),
      bartek: makeParticipant('bartek', 'Bartek', 1, true),
      celina: makeParticipant('celina', 'Celina', 4, true),
      dawid: makeParticipant('dawid', 'Dawid', 10, false), // inactive ignored
    };

    // Active counts: 0, 1, 4 -> avg = 5/3 = 1.666 -> rounded = 2
    expect(calculateNewParticipantEffectiveCount(participants)).toBe(2);
    expect(calculateNewParticipantEffectiveCount({})).toBe(0);
  });
});
