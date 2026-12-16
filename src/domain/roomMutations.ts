import { nanoid } from 'nanoid';
import { pickNextParticipantColor } from './colors';
import {
  applySpinOutcome,
  pickWeightedWinnerId,
} from './spin';
import {
  calculateNewParticipantEffectiveCount,
  getSortedActiveParticipants,
} from './weights';
import type {
  Participant,
  RoomDocument,
  SpinHistoryEntry,
  SpinMode,
  SpinState,
} from '../types/room';

export const SPIN_COOLDOWN_MS = 5000;
export const STALE_SPIN_TIMEOUT_MS = 12000;
export const MAX_PARTICIPANTS = 50;
export const MAX_PARTICIPANT_NAME_LENGTH = 24;
export const MAX_TEAM_NAME_LENGTH = 50;

export function generateRoomId(): string {
  return nanoid(10);
}

export function sanitizeTeamName(rawName: string): string {
  const trimmed = rawName.trim().slice(0, MAX_TEAM_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : 'Daily Standup';
}

export function sanitizeParticipantName(rawName: string): string {
  return rawName.trim().slice(0, MAX_PARTICIPANT_NAME_LENGTH);
}

export function buildInitialRoom(params: {
  teamName: string;
  initialParticipants?: string[];
  decayFactor?: number;
  now?: number;
}): RoomDocument {
  const now = params.now ?? Date.now();
  const decayFactor =
    params.decayFactor && params.decayFactor > 0 && params.decayFactor < 1
      ? params.decayFactor
      : 0.5;

  const participants: Record<string, Participant> = {};
  const usedColors: string[] = [];

  for (const rawName of params.initialParticipants ?? []) {
    const cleanName = sanitizeParticipantName(rawName);
    if (!cleanName || Object.keys(participants).length >= MAX_PARTICIPANTS) {
      continue;
    }
    const id = nanoid(8);
    const color = pickNextParticipantColor(usedColors);
    usedColors.push(color);
    participants[id] = {
      id,
      name: cleanName,
      color,
      isActive: true,
      pickCount: 0,
      effectiveCount: 0,
    };
  }

  return {
    meta: {
      teamName: sanitizeTeamName(params.teamName),
      decayFactor,
      createdAt: now,
      lastActiveAt: now,
      isLocked: false,
      pinHash: null,
      activeMode: 'wheel',
    },
    participants,
    currentSpin: null,
  };
}

export function addParticipantToRoom(
  room: RoomDocument,
  rawName: string,
  customColor?: string,
  now = Date.now(),
): RoomDocument {
  const cleanName = sanitizeParticipantName(rawName);
  if (!cleanName) {
    throw new Error('Participant name cannot be empty.');
  }
  if (Object.keys(room.participants).length >= MAX_PARTICIPANTS) {
    throw new Error(`Maximum of ${MAX_PARTICIPANTS} participants reached.`);
  }

  const usedColors = Object.values(room.participants).map((p) => p.color);
  const color = customColor || pickNextParticipantColor(usedColors);
  const effectiveCount = calculateNewParticipantEffectiveCount(
    room.participants,
  );
  const id = nanoid(8);

  return {
    ...room,
    meta: {
      ...room.meta,
      lastActiveAt: now,
    },
    participants: {
      ...room.participants,
      [id]: {
        id,
        name: cleanName,
        color,
        isActive: true,
        pickCount: 0,
        effectiveCount,
      },
    },
  };
}

export function toggleParticipantInRoom(
  room: RoomDocument,
  participantId: string,
  now = Date.now(),
): RoomDocument {
  const target = room.participants[participantId];
  if (!target) {
    return room;
  }

  return {
    ...room,
    meta: {
      ...room.meta,
      lastActiveAt: now,
    },
    participants: {
      ...room.participants,
      [participantId]: {
        ...target,
        isActive: !target.isActive,
      },
    },
  };
}

export function removeParticipantFromRoom(
  room: RoomDocument,
  participantId: string,
  now = Date.now(),
): RoomDocument {
  if (!(participantId in room.participants)) {
    return room;
  }

  const nextParticipants = { ...room.participants };
  delete nextParticipants[participantId];

  return {
    ...room,
    meta: {
      ...room.meta,
      lastActiveAt: now,
    },
    participants: nextParticipants,
  };
}

export function generateSpinSeed(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0]! || 1;
}

export function executeRoomSpinTransaction(params: {
  room: RoomDocument;
  startedBy: string;
  seed?: number;
  now?: number;
  resolveWinner?: (room: RoomDocument, mode: SpinMode, seed: number) => string;
}): {
  updatedRoom: RoomDocument;
  spinState: SpinState;
  historyEntry: SpinHistoryEntry;
} {
  const { room, startedBy } = params;
  const now = params.now ?? Date.now();
  const active = getSortedActiveParticipants(room.participants);

  if (active.length === 0) {
    throw new Error('At least one active participant is required to spin.');
  }

  if (room.currentSpin) {
    const elapsed = now - room.currentSpin.startedAt;
    if (
      room.currentSpin.status === 'spinning' &&
      elapsed < STALE_SPIN_TIMEOUT_MS
    ) {
      throw new Error('A spin is already in progress (spinning).');
    }
    if (elapsed < SPIN_COOLDOWN_MS) {
      throw new Error('Spin cooldown active. Please wait a few seconds.');
    }
  }

  const seed = params.seed ?? generateSpinSeed();
  const mode = room.meta.activeMode;
  const winnerId = params.resolveWinner
    ? params.resolveWinner(room, mode, seed)
    : pickWeightedWinnerId(room.participants, room.meta.decayFactor, seed);

  const spinId = nanoid(10);
  const { updatedParticipants, historyEntry } = applySpinOutcome({
    participants: room.participants,
    winnerId,
    spinId,
    mode,
    timestamp: now,
  });

  const spinState: SpinState = {
    spinId,
    mode,
    winnerId,
    seed,
    startedAt: now,
    startedBy,
    status: 'spinning',
  };

  const updatedRoom: RoomDocument = {
    meta: {
      ...room.meta,
      lastActiveAt: now,
    },
    participants: updatedParticipants,
    currentSpin: spinState,
  };

  return {
    updatedRoom,
    spinState,
    historyEntry,
  };
}
