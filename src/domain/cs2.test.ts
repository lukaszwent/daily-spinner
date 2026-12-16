import { describe, expect, it } from 'vitest';
import type { Participant } from '../types/room';
import {
  buildCs2CaseRoll,
  classifyCs2Rarity,
  CS2_TAPE_LENGTH,
  CS2_WINNER_INDEX,
} from './cs2';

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

describe('CS2 Case tape domain', () => {
  it('generates deterministic 72-tile tape locking winnerId at target index with bounded near-miss offset and accurate rarity tiers', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 4), // very low probability -> gold/red rarity
      bartek: makeParticipant('bartek', 'Bartek', 1),
      celina: makeParticipant('celina', 'Celina', 0),
    };

    const rollA = buildCs2CaseRoll({
      participants,
      decayFactor: 0.5,
      winnerId: 'ania',
      seed: 777123,
    });
    const rollB = buildCs2CaseRoll({
      participants,
      decayFactor: 0.5,
      winnerId: 'ania',
      seed: 777123,
    });

    expect(rollA.tiles).toHaveLength(CS2_TAPE_LENGTH);
    expect(rollA).toEqual(rollB);
    expect(rollA.tiles[CS2_WINNER_INDEX]?.participant.id).toBe('ania');
    expect(Math.abs(rollA.subTileOffset)).toBeLessThanOrEqual(0.42);

    // Rarity tiers by probability
    expect(classifyCs2Rarity(0.04)).toBe('gold');
    expect(classifyCs2Rarity(0.11)).toBe('red');
    expect(classifyCs2Rarity(0.19)).toBe('pink');
    expect(classifyCs2Rarity(0.28)).toBe('purple');
    expect(classifyCs2Rarity(0.45)).toBe('blue');
  });
});
