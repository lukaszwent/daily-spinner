import { describe, expect, it } from 'vitest';
import type { Participant } from '../types/room';
import {
  buildCs2CaseRoll,
  classifyCs2Rarity,
  CS2_TAPE_LENGTH,
  CS2_WINNER_INDEX,
  evaluateCs2Ease,
  type Cs2FinishStyle,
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

describe('CS2 Case / Lucky Reel tape domain', () => {
  it('generates deterministic 72-tile tape locking winnerId at target index with bounded offset and accurate rarity tiers', () => {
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
    // Neighbor tiles on both sides must differ from winner so edge bait is visually distinct
    expect(rollA.tiles[CS2_WINNER_INDEX - 1]?.participant.id).not.toBe('ania');
    expect(rollA.tiles[CS2_WINNER_INDEX + 1]?.participant.id).not.toBe('ania');

    // Rarity tiers by probability
    expect(classifyCs2Rarity(0.04)).toBe('gold');
    expect(classifyCs2Rarity(0.11)).toBe('red');
    expect(classifyCs2Rarity(0.19)).toBe('pink');
    expect(classifyCs2Rarity(0.28)).toBe('purple');
    expect(classifyCs2Rarity(0.45)).toBe('blue');
  });

  it('produces all three monotonic finish styles (standard, edge-hold, creep-over) with matching edge offsets and zero rollback', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 0),
      bartek: makeParticipant('bartek', 'Bartek', 0),
      celina: makeParticipant('celina', 'Celina', 1),
    };

    const seenStyles = new Set<Cs2FinishStyle>();
    for (let i = 1; i <= 120; i += 1) {
      const roll = buildCs2CaseRoll({
        participants,
        decayFactor: 0.5,
        winnerId: 'ania',
        seed: 50000 + i * 3571,
      });
      seenStyles.add(roll.finishStyle);
      expect(roll.tiles[CS2_WINNER_INDEX - 1]?.participant.id).not.toBe('ania');
      expect(roll.tiles[CS2_WINNER_INDEX + 1]?.participant.id).not.toBe('ania');

      if (roll.finishStyle === 'edge-hold') {
        expect(roll.subTileOffset).toBeGreaterThanOrEqual(0.35);
        expect(roll.subTileOffset).toBeLessThanOrEqual(0.42);
      } else if (roll.finishStyle === 'creep-over') {
        expect(roll.subTileOffset).toBeLessThanOrEqual(-0.35);
        expect(roll.subTileOffset).toBeGreaterThanOrEqual(-0.42);
      } else {
        expect(Math.abs(roll.subTileOffset)).toBeLessThanOrEqual(0.24);
      }
    }

    expect(seenStyles.has('standard')).toBe(true);
    expect(seenStyles.has('edge-hold')).toBe(true);
    expect(seenStyles.has('creep-over')).toBe(true);

    // Easing curves must be strictly monotonic from 0 to 1 (no cofka / rollback)
    const styles: Cs2FinishStyle[] = ['standard', 'edge-hold', 'creep-over'];
    for (const style of styles) {
      expect(evaluateCs2Ease(0, style)).toBe(0);
      expect(evaluateCs2Ease(1, style)).toBe(1);
      let prev = 0;
      for (let step = 1; step <= 100; step += 1) {
        const val = evaluateCs2Ease(step / 100, style);
        expect(val).toBeGreaterThan(prev);
        expect(val).toBeLessThanOrEqual(1);
        prev = val;
      }
    }
  });
});
