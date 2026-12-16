import type { RoomDocument, SpinMode } from '../types/room';
import { simulateMarbleRaceWinner } from './marbles';
import { pickWeightedWinnerId } from './spin';

export function resolveWinnerForMode(
  room: RoomDocument,
  mode: SpinMode,
  seed: number,
): string {
  if (mode === 'marbles') {
    return simulateMarbleRaceWinner(
      room.participants,
      room.meta.decayFactor,
      seed,
    ).winnerId;
  }
  return pickWeightedWinnerId(room.participants, room.meta.decayFactor, seed);
}
