import type { Participant } from '../types/room';

export interface ParticipantProbability {
  weight: number;
  probability: number;
}

export function getSortedActiveParticipants(
  participants: Record<string, Participant>,
): Participant[] {
  return Object.values(participants)
    .filter((participant) => participant.isActive)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function calculateParticipantProbabilities(
  participants: Record<string, Participant>,
  decayFactor = 0.5,
): Record<string, ParticipantProbability> {
  const entries = Object.values(participants);
  const rawWeights: Record<string, number> = {};
  let totalWeight = 0;

  for (const participant of entries) {
    if (!participant.isActive) {
      rawWeights[participant.id] = 0;
      continue;
    }
    const weight = Math.pow(decayFactor, participant.effectiveCount);
    rawWeights[participant.id] = weight;
    totalWeight += weight;
  }

  const result: Record<string, ParticipantProbability> = {};
  for (const participant of entries) {
    const weight = rawWeights[participant.id] ?? 0;
    result[participant.id] = {
      weight,
      probability: totalWeight > 0 ? weight / totalWeight : 0,
    };
  }

  return result;
}

export function normalizeEffectiveCounts(
  participants: Record<string, Participant>,
): Record<string, Participant> {
  const activeParticipants = Object.values(participants).filter(
    (participant) => participant.isActive,
  );

  if (activeParticipants.length === 0) {
    return { ...participants };
  }

  const minEffectiveCount = Math.min(
    ...activeParticipants.map((participant) => participant.effectiveCount),
  );

  if (minEffectiveCount < 1) {
    return { ...participants };
  }

  const next: Record<string, Participant> = {};
  for (const [id, participant] of Object.entries(participants)) {
    next[id] = participant.isActive
      ? {
          ...participant,
          effectiveCount: participant.effectiveCount - minEffectiveCount,
        }
      : { ...participant };
  }

  return next;
}

export function calculateNewParticipantEffectiveCount(
  participants: Record<string, Participant>,
): number {
  const activeParticipants = Object.values(participants).filter(
    (participant) => participant.isActive,
  );

  if (activeParticipants.length === 0) {
    return 0;
  }

  const sum = activeParticipants.reduce(
    (acc, participant) => acc + participant.effectiveCount,
    0,
  );

  return Math.round(sum / activeParticipants.length);
}
