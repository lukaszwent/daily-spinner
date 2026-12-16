export type SpinMode = 'wheel' | 'cs2' | 'marbles';

export type SpinStatus = 'spinning' | 'completed';

export interface Participant {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  pickCount: number;
  effectiveCount: number;
}

export interface RoomMeta {
  teamName: string;
  decayFactor: number;
  createdAt: number;
  lastActiveAt: number;
  isLocked: boolean;
  pinHash: string | null;
  activeMode: SpinMode;
}

export interface SpinState {
  spinId: string;
  mode: SpinMode;
  winnerId: string;
  seed: number;
  startedAt: number;
  startedBy: string;
  status: SpinStatus;
}

export interface RoomDocument {
  meta: RoomMeta;
  participants: Record<string, Participant>;
  currentSpin: SpinState | null;
}

export interface SpinHistoryEntry {
  spinId: string;
  winnerId: string;
  winnerName: string;
  mode: SpinMode;
  timestamp: number;
  isReverted: boolean;
  previousEffectiveCounts: Record<string, number>;
}
