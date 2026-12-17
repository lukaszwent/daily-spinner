import type { Participant } from '../types/room';
import { createPrng } from './prng';
import {
  calculateParticipantProbabilities,
  getSortedActiveParticipants,
} from './weights';

export const CS2_TAPE_LENGTH = 72;
export const CS2_WINNER_INDEX = 58;

export type Cs2Rarity = 'gold' | 'red' | 'pink' | 'purple' | 'blue';
export type Cs2FinishStyle = 'standard' | 'edge-hold' | 'creep-over';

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
   * Sub-tile offset in [-0.42, 0.42] relative to tile center.
   * Positive -> near right edge (bordering next tile); negative -> near left edge (bordering previous tile).
   */
  subTileOffset: number;
  /**
   * Deterministic pacing variant (strictly forward deceleration, never rolls backward):
   * - 'standard': stops clearly inside the winner's tile.
   * - 'edge-hold': creeps close to the right edge of winner's tile and holds without crossing.
   * - 'creep-over': creeps slowly across the boundary from the previous tile onto winner's left edge.
   */
  finishStyle: Cs2FinishStyle;
  durationMs: number;
}

export function evaluateCs2Ease(
  rawT: number,
  finishStyle: Cs2FinishStyle,
): number {
  if (rawT <= 0) {
    return 0;
  }
  if (rawT >= 1) {
    return 1;
  }
  const rem = 1 - rawT;
  if (finishStyle === 'creep-over') {
    // Long agonizing CS-style creep tail crossing the final border in the last ~0.9s
    return 1 - (0.9 * Math.pow(rem, 5.0) + 0.1 * Math.pow(rem, 1.85));
  }
  if (finishStyle === 'edge-hold') {
    // Dramatic slow creep right up to the right border, stopping just short of crossing
    return 1 - (0.92 * Math.pow(rem, 4.8) + 0.08 * Math.pow(rem, 2.0));
  }
  return 1 - (0.96 * Math.pow(rem, 4.6) + 0.04 * Math.pow(rem, 2.2));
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
      finishStyle: 'standard',
      durationMs: 6800,
    };
  }

  const probabilities = calculateParticipantProbabilities(
    participants,
    decayFactor,
  );
  const rng = createPrng(seed ^ 0x517cc1b7);

  const pickByRoll = (roll: number, pool: Participant[]): Participant => {
    const totalProb = pool.reduce(
      (sum, p) => sum + (probabilities[p.id]?.probability ?? 0),
      0,
    );
    if (totalProb <= 0) {
      return pool[Math.floor(roll * pool.length)] ?? pool[0]!;
    }
    let cumulative = 0;
    const scaled = roll * totalProb;
    for (const participant of pool) {
      cumulative += probabilities[participant.id]?.probability ?? 0;
      if (scaled < cumulative) {
        return participant;
      }
    }
    return pool[pool.length - 1]!;
  };

  const winner =
    participants[winnerId] ??
    active.find((p) => p.id === winnerId) ??
    active[0]!;
  const others = active.filter((p) => p.id !== winner.id);

  const tiles: Cs2Tile[] = [];
  for (let i = 0; i < CS2_TAPE_LENGTH; i += 1) {
    let chosen: Participant;
    if (i === CS2_WINNER_INDEX) {
      chosen = winner;
    } else if (
      (i === CS2_WINNER_INDEX - 1 || i === CS2_WINNER_INDEX + 1) &&
      others.length > 0
    ) {
      // Ensure immediate neighbor tiles belong to different participants for crisp edge suspense
      chosen = pickByRoll(rng(), others);
    } else {
      chosen = pickByRoll(rng(), active);
    }
    const probability = probabilities[chosen.id]?.probability ?? 0;
    tiles.push({
      index: i,
      participant: chosen,
      probability,
      rarity: classifyCs2Rarity(probability),
    });
  }

  let finishStyle: Cs2FinishStyle = 'standard';
  let durationMs = 6800;
  let subTileOffset = Number(((rng() * 2 - 1) * 0.22).toFixed(4));

  if (others.length > 0) {
    const styleRoll = rng();
    if (styleRoll < 0.25) {
      // Stops right near the right edge of the winner's tile (almost crosses to next person)
      finishStyle = 'edge-hold';
      durationMs = 7600;
      subTileOffset = Number((0.36 + rng() * 0.06).toFixed(4));
    } else if (styleRoll < 0.45) {
      // Creeps slowly across the left border from the previous person onto winner's left edge
      finishStyle = 'creep-over';
      durationMs = 8200;
      subTileOffset = Number((-(0.36 + rng() * 0.06)).toFixed(4));
    }
  }

  return {
    tiles,
    winnerIndex: CS2_WINNER_INDEX,
    subTileOffset,
    finishStyle,
    durationMs,
  };
}
