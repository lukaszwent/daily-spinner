import type {
  RoomDocument,
  SpinHistoryEntry,
  SpinMode,
  SpinState,
} from '../types/room';

export interface CreateRoomInput {
  teamName: string;
  initialParticipants?: string[];
  decayFactor?: number;
}

export interface UpdateRoomSettingsInput {
  teamName?: string;
  decayFactor?: number;
  isLocked?: boolean;
  pinHash?: string | null;
}

export type WinnerResolver = (
  room: RoomDocument,
  mode: SpinMode,
  seed: number,
) => string;

export interface RoomRepository {
  readonly kind: 'firestore' | 'local';
  createRoom(input: CreateRoomInput): Promise<{ roomId: string; room: RoomDocument }>;
  getRoom(roomId: string): Promise<RoomDocument | null>;
  subscribeRoom(
    roomId: string,
    onRoom: (room: RoomDocument | null) => void,
    onError?: (error: Error) => void,
  ): () => void;
  subscribeHistory(
    roomId: string,
    onHistory: (entries: SpinHistoryEntry[]) => void,
    onError?: (error: Error) => void,
  ): () => void;
  addParticipant(roomId: string, name: string, color?: string): Promise<void>;
  toggleParticipantActive(roomId: string, participantId: string): Promise<void>;
  removeParticipant(roomId: string, participantId: string): Promise<void>;
  setActiveMode(roomId: string, mode: SpinMode): Promise<void>;
  updateRoomSettings(roomId: string, settings: UpdateRoomSettingsInput): Promise<void>;
  startSpin(
    roomId: string,
    options?: {
      seed?: number;
      now?: number;
      resolveWinner?: WinnerResolver;
    },
  ): Promise<SpinState>;
  completeSpin(roomId: string, spinId: string): Promise<void>;
  undoLastSpin(roomId: string): Promise<SpinHistoryEntry | null>;
}
