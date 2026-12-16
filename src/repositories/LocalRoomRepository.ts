import { nanoid } from 'nanoid';
import {
  addParticipantToRoom,
  buildInitialRoom,
  executeRoomSpinTransaction,
  generateRoomId,
  removeParticipantFromRoom,
  sanitizeTeamName,
  toggleParticipantInRoom,
} from '../domain/roomMutations';
import { findLatestUndoableSpin, revertSpinOutcome } from '../domain/spin';
import type {
  RoomDocument,
  SpinHistoryEntry,
  SpinMode,
  SpinState,
} from '../types/room';
import type {
  CreateRoomInput,
  RoomRepository,
  UpdateRoomSettingsInput,
  WinnerResolver,
} from './RoomRepository';

const ROOM_KEY_PREFIX = 'daily_spinner_room:';
const HISTORY_KEY_PREFIX = 'daily_spinner_history:';
const CLIENT_ID_KEY = 'daily_spinner_local_uid';
const CHANNEL_NAME = 'daily_spinner_sync';

interface BroadcastMessage {
  type: 'room_updated' | 'history_updated';
  roomId: string;
}

export class LocalRoomRepository implements RoomRepository {
  public readonly kind = 'local' as const;
  private readonly roomListeners = new Map<
    string,
    Set<(room: RoomDocument | null) => void>
  >();
  private readonly historyListeners = new Map<
    string,
    Set<(entries: SpinHistoryEntry[]) => void>
  >();
  private readonly channel: BroadcastChannel | null;

  constructor() {
    this.channel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(CHANNEL_NAME)
        : null;

    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<BroadcastMessage>) => {
        const msg = event.data;
        if (!msg || typeof msg.roomId !== 'string') {
          return;
        }
        if (msg.type === 'room_updated') {
          this.notifyRoomListeners(msg.roomId);
        } else if (msg.type === 'history_updated') {
          this.notifyHistoryListeners(msg.roomId);
        }
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (!event.key) {
          return;
        }
        if (event.key.startsWith(ROOM_KEY_PREFIX)) {
          const roomId = event.key.slice(ROOM_KEY_PREFIX.length);
          this.notifyRoomListeners(roomId);
        } else if (event.key.startsWith(HISTORY_KEY_PREFIX)) {
          const roomId = event.key.slice(HISTORY_KEY_PREFIX.length);
          this.notifyHistoryListeners(roomId);
        }
      });
    }
  }

  private getClientId(): string {
    let uid = localStorage.getItem(CLIENT_ID_KEY);
    if (!uid) {
      uid = `local_${nanoid(10)}`;
      localStorage.setItem(CLIENT_ID_KEY, uid);
    }
    return uid;
  }

  private readRoomSync(roomId: string): RoomDocument | null {
    const raw = localStorage.getItem(`${ROOM_KEY_PREFIX}${roomId}`);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as RoomDocument;
    } catch {
      return null;
    }
  }

  private writeRoomSync(roomId: string, room: RoomDocument): void {
    localStorage.setItem(`${ROOM_KEY_PREFIX}${roomId}`, JSON.stringify(room));
    this.notifyRoomListeners(roomId);
    this.channel?.postMessage({
      type: 'room_updated',
      roomId,
    } satisfies BroadcastMessage);
  }

  private readHistorySync(roomId: string): SpinHistoryEntry[] {
    const raw = localStorage.getItem(`${HISTORY_KEY_PREFIX}${roomId}`);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as SpinHistoryEntry[];
      return [...parsed].sort((a, b) => b.timestamp - a.timestamp);
    } catch {
      return [];
    }
  }

  private writeHistorySync(roomId: string, entries: SpinHistoryEntry[]): void {
    const sorted = [...entries].sort((a, b) => b.timestamp - a.timestamp);
    localStorage.setItem(
      `${HISTORY_KEY_PREFIX}${roomId}`,
      JSON.stringify(sorted),
    );
    this.notifyHistoryListeners(roomId);
    this.channel?.postMessage({
      type: 'history_updated',
      roomId,
    } satisfies BroadcastMessage);
  }

  private notifyRoomListeners(roomId: string): void {
    const listeners = this.roomListeners.get(roomId);
    if (!listeners || listeners.size === 0) {
      return;
    }
    const room = this.readRoomSync(roomId);
    for (const listener of listeners) {
      listener(room);
    }
  }

  private notifyHistoryListeners(roomId: string): void {
    const listeners = this.historyListeners.get(roomId);
    if (!listeners || listeners.size === 0) {
      return;
    }
    const history = this.readHistorySync(roomId);
    for (const listener of listeners) {
      listener(history);
    }
  }

  public async createRoom(
    input: CreateRoomInput,
  ): Promise<{ roomId: string; room: RoomDocument }> {
    const roomId = generateRoomId();
    const room = buildInitialRoom({
      teamName: input.teamName,
      initialParticipants: input.initialParticipants,
      decayFactor: input.decayFactor,
    });
    this.writeRoomSync(roomId, room);
    this.writeHistorySync(roomId, []);
    return { roomId, room };
  }

  public async getRoom(roomId: string): Promise<RoomDocument | null> {
    return this.readRoomSync(roomId);
  }

  public subscribeRoom(
    roomId: string,
    onRoom: (room: RoomDocument | null) => void,
  ): () => void {
    let set = this.roomListeners.get(roomId);
    if (!set) {
      set = new Set();
      this.roomListeners.set(roomId, set);
    }
    set.add(onRoom);
    onRoom(this.readRoomSync(roomId));

    return () => {
      set?.delete(onRoom);
    };
  }

  public subscribeHistory(
    roomId: string,
    onHistory: (entries: SpinHistoryEntry[]) => void,
  ): () => void {
    let set = this.historyListeners.get(roomId);
    if (!set) {
      set = new Set();
      this.historyListeners.set(roomId, set);
    }
    set.add(onHistory);
    onHistory(this.readHistorySync(roomId));

    return () => {
      set?.delete(onHistory);
    };
  }

  public async addParticipant(
    roomId: string,
    name: string,
    color?: string,
  ): Promise<void> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }
    const updated = addParticipantToRoom(room, name, color);
    this.writeRoomSync(roomId, updated);
  }

  public async toggleParticipantActive(
    roomId: string,
    participantId: string,
  ): Promise<void> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }
    const updated = toggleParticipantInRoom(room, participantId);
    this.writeRoomSync(roomId, updated);
  }

  public async removeParticipant(
    roomId: string,
    participantId: string,
  ): Promise<void> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }
    const updated = removeParticipantFromRoom(room, participantId);
    this.writeRoomSync(roomId, updated);
  }

  public async setActiveMode(roomId: string, mode: SpinMode): Promise<void> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }
    this.writeRoomSync(roomId, {
      ...room,
      meta: {
        ...room.meta,
        activeMode: mode,
        lastActiveAt: Date.now(),
      },
    });
  }

  public async updateRoomSettings(
    roomId: string,
    settings: UpdateRoomSettingsInput,
  ): Promise<void> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }
    const nextDecay =
      settings.decayFactor !== undefined &&
      settings.decayFactor > 0 &&
      settings.decayFactor < 1
        ? settings.decayFactor
        : room.meta.decayFactor;

    this.writeRoomSync(roomId, {
      ...room,
      meta: {
        ...room.meta,
        teamName:
          settings.teamName !== undefined
            ? sanitizeTeamName(settings.teamName)
            : room.meta.teamName,
        decayFactor: nextDecay,
        isLocked:
          settings.isLocked !== undefined
            ? settings.isLocked
            : room.meta.isLocked,
        pinHash:
          settings.pinHash !== undefined ? settings.pinHash : room.meta.pinHash,
        lastActiveAt: Date.now(),
      },
    });
  }

  public async startSpin(
    roomId: string,
    options?: {
      seed?: number;
      now?: number;
      resolveWinner?: WinnerResolver;
    },
  ): Promise<SpinState> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }

    const { updatedRoom, spinState, historyEntry } = executeRoomSpinTransaction(
      {
        room,
        startedBy: this.getClientId(),
        seed: options?.seed,
        now: options?.now,
        resolveWinner: options?.resolveWinner,
      },
    );

    const history = this.readHistorySync(roomId);
    this.writeHistorySync(roomId, [historyEntry, ...history]);
    this.writeRoomSync(roomId, updatedRoom);
    return spinState;
  }

  public async completeSpin(roomId: string, spinId: string): Promise<void> {
    const room = this.readRoomSync(roomId);
    if (!room || !room.currentSpin || room.currentSpin.spinId !== spinId) {
      return;
    }
    if (room.currentSpin.status === 'completed') {
      return;
    }
    this.writeRoomSync(roomId, {
      ...room,
      currentSpin: {
        ...room.currentSpin,
        status: 'completed',
      },
    });
  }

  public async undoLastSpin(roomId: string): Promise<SpinHistoryEntry | null> {
    const room = this.readRoomSync(roomId);
    if (!room) {
      throw new Error('Room not found.');
    }
    const history = this.readHistorySync(roomId);
    const target = findLatestUndoableSpin(history);
    if (!target) {
      return null;
    }

    const { updatedParticipants, updatedHistoryEntry } = revertSpinOutcome(
      room.participants,
      target,
    );

    const nextHistory = history.map((entry) =>
      entry.spinId === updatedHistoryEntry.spinId ? updatedHistoryEntry : entry,
    );

    const nextCurrentSpin =
      room.currentSpin?.spinId === updatedHistoryEntry.spinId
        ? null
        : room.currentSpin;

    this.writeHistorySync(roomId, nextHistory);
    this.writeRoomSync(roomId, {
      ...room,
      meta: {
        ...room.meta,
        lastActiveAt: Date.now(),
      },
      participants: updatedParticipants,
      currentSpin: nextCurrentSpin,
    });

    return updatedHistoryEntry;
  }
}
