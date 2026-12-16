import type { Participant } from '../types/room';
import { createPrng } from './prng';
import {
  calculateParticipantProbabilities,
  getSortedActiveParticipants,
} from './weights';

export const CS2_TAPE_LENGTH = 72;
export const CS2_WINNER_INDEX = 58;

export type Cs2Rarity = 'gold' | 'red' | 'pink' | 'purple' | 'blue';

export interface Cs2Tile {
  index: number;
  participant: Participant;
  probability: number;
  rarity: Cs2Rarity;
}

export interface Cs2CaseRoll {
  tiles: Cs2Tile[];
  winnerIndex: number;
  /**
   * Sub-tile offset in [-0.42, 0.42] relative to tile center for near-miss suspense.
   */
  subTileOffset: number;
}

export function classifyCs2Rarity(probability: number): Cs2Rarity {
  if (probability < 0.08) {
    return 'gold';
  }
  if (probability < 0.16) {
    return 'red';
  }
  if (probability < 0.24) {
    return 'pink';
  }
  if (probability < 0.35) {
    return 'purple';
  }
  return 'blue';
}

export const CS2_RARITY_COLORS: Record<Cs2Rarity, string> = {
  gold: '#FACC15',
  red: '#EF4444',
  pink: '#EC4899',
  purple: '#A855F7',
  blue: '#38BDF8',
};

export function buildCs2CaseRoll(params: {
  participants: Record<string, Participant>;
  decayFactor: number;
  winnerId: string;
  seed: number;
}): Cs2CaseRoll {
  const { participants, decayFactor, winnerId, seed } = params;
  const active = getSortedActiveParticipants(participants);
  if (active.length === 0) {
    return {
      tiles: [],
      winnerIndex: CS2_WINNER_INDEX,
      subTileOffset: 0,
    };
  }

  const probabilities = calculateParticipantProbabilities(
    participants,
    decayFactor,
  );
  const rng = createPrng(seed ^ 0x517cc1b7);

  const pickByRoll = (roll: number): Participant => {
    let cumulative = 0;
    for (const participant of active) {
      cumulative += probabilities[participant.id]?.probability ?? 0;
      if (roll < cumulative) {
        return participant;
      }
    }
    return active[active.length - 1]!;
  };

  const winner =
    participants[winnerId] ??
    active.find((p) => p.id === winnerId) ??
    active[0]!;

  const tiles: Cs2Tile[] = [];
  for (let i = 0; i < CS2_TAPE_LENGTH; i += 1) {
    const chosen = i === CS2_WINNER_INDEX ? winner : pickByRoll(rng());
    const probability = probabilities[chosen.id]?.probability ?? 0;
    tiles.push({
      index: i,
      participant: chosen,
      probability,
      rarity: classifyCs2Rarity(probability),
    });
  }

  // Bias slightly towards edges (-0.40..-0.18 or +0.18..+0.40) 65% of the time for dramatic CS2 near-miss
  const sign = rng() < 0.5 ? -1 : 1;
  const nearMissMode = rng() < 0.65;
  const magnitude = nearMissMode ? 0.18 + rng() * 0.22 : rng() * 0.18;
  const subTileOffset = Number((sign * magnitude).toFixed(4));

  return {
    tiles,
    winnerIndex: CS2_WINNER_INDEX,
    subTileOffset,
  };
}
