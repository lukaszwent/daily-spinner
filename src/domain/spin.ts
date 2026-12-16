import type { Participant, SpinHistoryEntry, SpinMode } from '../types/room';
import { createPrng } from './prng';
import {
  calculateParticipantProbabilities,
  getSortedActiveParticipants,
  normalizeEffectiveCounts,
} from './weights';

export function pickWeightedWinnerId(
  participants: Record<string, Participant>,
  decayFactor: number,
  seed: number,
): string {
  const active = getSortedActiveParticipants(participants);
  if (active.length === 0) {
    throw new Error('Cannot pick winner when there are no active participants.');
  }

  const probabilities = calculateParticipantProbabilities(
    participants,
    decayFactor,
  );
  const rng = createPrng(seed);
  const roll = rng();

  let cumulative = 0;
  for (const participant of active) {
    cumulative += probabilities[participant.id]?.probability ?? 0;
    if (roll < cumulative) {
      return participant.id;
    }
  }

  return active[active.length - 1]!.id;
}

export interface ApplySpinParams {
  participants: Record<string, Participant>;
  winnerId: string;
  spinId: string;
  mode: SpinMode;
  timestamp: number;
}

export interface ApplySpinResult {
  updatedParticipants: Record<string, Participant>;
  historyEntry: SpinHistoryEntry;
}

export function applySpinOutcome(params: ApplySpinParams): ApplySpinResult {
  const { participants, winnerId, spinId, mode, timestamp } = params;
  const winner = participants[winnerId];
  if (!winner) {
    throw new Error(`Winner ${winnerId} does not exist in participants.`);
  }

  const previousEffectiveCounts: Record<string, number> = {};
  for (const [id, participant] of Object.entries(participants)) {
    previousEffectiveCounts[id] = participant.effectiveCount;
  }

  const incremented: Record<string, Participant> = {
    ...participants,
    [winnerId]: {
      ...winner,
      pickCount: winner.pickCount + 1,
      effectiveCount: winner.effectiveCount + 1,
    },
  };

  const updatedParticipants = normalizeEffectiveCounts(incremented);

  const historyEntry: SpinHistoryEntry = {
    spinId,
    winnerId,
    winnerName: winner.name,
    mode,
    timestamp,
    isReverted: false,
    previousEffectiveCounts,
  };

  return {
    updatedParticipants,
    historyEntry,
  };
}

export function findLatestUndoableSpin(
  history: SpinHistoryEntry[],
): SpinHistoryEntry | null {
  const candidates = history.filter((entry) => !entry.isReverted);
  if (candidates.length === 0) {
    return null;
  }
  return candidates.reduce((latest, current) =>
    current.timestamp >= latest.timestamp ? current : latest,
  );
}

export interface RevertSpinResult {
  updatedParticipants: Record<string, Participant>;
  updatedHistoryEntry: SpinHistoryEntry;
}

export function revertSpinOutcome(
  participants: Record<string, Participant>,
  historyEntry: SpinHistoryEntry,
): RevertSpinResult {
  const updatedParticipants: Record<string, Participant> = {};

  for (const [id, participant] of Object.entries(participants)) {
    const restoredEffectiveCount =
      id in historyEntry.previousEffectiveCounts
        ? historyEntry.previousEffectiveCounts[id]!
        : participant.effectiveCount;

    const restoredPickCount =
      id === historyEntry.winnerId
        ? Math.max(0, participant.pickCount - 1)
        : participant.pickCount;

    updatedParticipants[id] = {
      ...participant,
      effectiveCount: restoredEffectiveCount,
      pickCount: restoredPickCount,
    };
  }

  return {
    updatedParticipants,
    updatedHistoryEntry: {
      ...historyEntry,
      isReverted: true,
    },
  };
}

export function resolvePreSpinParticipants(
  currentParticipants: Record<string, Participant>,
  cachedPreSpinParticipants: Record<string, Participant> | null,
  matchingHistoryEntry: SpinHistoryEntry | undefined,
): Record<string, Participant> {
  if (cachedPreSpinParticipants) {
    return cachedPreSpinParticipants;
  }
  if (matchingHistoryEntry && !matchingHistoryEntry.isReverted) {
    return revertSpinOutcome(currentParticipants, matchingHistoryEntry)
      .updatedParticipants;
  }
  return currentParticipants;
}
