import type { Timestamp } from 'firebase/firestore';
import type { Participant, SpinMode, SpinStatus } from './room';

export interface FirestoreRoomDocument {
  meta: {
    teamName: string;
    decayFactor: number;
    createdAt: Timestamp;
    lastActiveAt: Timestamp;
    isLocked: boolean;
    pinHash: string | null;
    activeMode: SpinMode;
  };
  participants: Record<string, Participant>;
  currentSpin: {
    spinId: string;
    mode: SpinMode;
    winnerId: string;
    seed: number;
    startedAt: Timestamp;
    startedBy: string;
    status: SpinStatus;
  } | null;
}

export interface FirestoreSpinHistoryEntry {
  spinId: string;
  winnerId: string;
  winnerName: string;
  mode: SpinMode;
  timestamp: Timestamp;
  isReverted: boolean;
  previousEffectiveCounts: Record<string, number>;
}
