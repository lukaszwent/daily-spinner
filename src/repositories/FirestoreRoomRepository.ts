import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
} from 'firebase/app-check';
import { getAuth, signInAnonymously, type Auth } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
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
  FirestoreRoomDocument,
  FirestoreSpinHistoryEntry,
} from '../types/firestore';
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

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  appCheckSiteKey?: string;
}

function toRoomDocument(wire: FirestoreRoomDocument): RoomDocument {
  return {
    meta: {
      teamName: wire.meta.teamName,
      decayFactor: wire.meta.decayFactor,
      createdAt: wire.meta.createdAt.toMillis(),
      lastActiveAt: wire.meta.lastActiveAt.toMillis(),
      isLocked: wire.meta.isLocked,
      pinHash: wire.meta.pinHash,
      activeMode: wire.meta.activeMode,
    },
    participants: wire.participants ?? {},
    currentSpin: wire.currentSpin
      ? {
          spinId: wire.currentSpin.spinId,
          mode: wire.currentSpin.mode,
          winnerId: wire.currentSpin.winnerId,
          seed: wire.currentSpin.seed,
          startedAt: wire.currentSpin.startedAt.toMillis(),
          startedBy: wire.currentSpin.startedBy,
          status: wire.currentSpin.status,
        }
      : null,
  };
}

function toFirestoreRoomDocument(room: RoomDocument): FirestoreRoomDocument {
  return {
    meta: {
      teamName: room.meta.teamName,
      decayFactor: room.meta.decayFactor,
      createdAt: Timestamp.fromMillis(room.meta.createdAt),
      lastActiveAt: Timestamp.fromMillis(room.meta.lastActiveAt),
      isLocked: room.meta.isLocked,
      pinHash: room.meta.pinHash,
      activeMode: room.meta.activeMode,
    },
    participants: room.participants,
    currentSpin: room.currentSpin
      ? {
          spinId: room.currentSpin.spinId,
          mode: room.currentSpin.mode,
          winnerId: room.currentSpin.winnerId,
          seed: room.currentSpin.seed,
          startedAt: Timestamp.fromMillis(room.currentSpin.startedAt),
          startedBy: room.currentSpin.startedBy,
          status: room.currentSpin.status,
        }
      : null,
  };
}

function toSpinHistoryEntry(wire: FirestoreSpinHistoryEntry): SpinHistoryEntry {
  return {
    spinId: wire.spinId,
    winnerId: wire.winnerId,
    winnerName: wire.winnerName,
    mode: wire.mode,
    timestamp: wire.timestamp.toMillis(),
    isReverted: wire.isReverted,
    previousEffectiveCounts: wire.previousEffectiveCounts ?? {},
  };
}

function toFirestoreHistoryEntry(
  entry: SpinHistoryEntry,
): FirestoreSpinHistoryEntry {
  return {
    spinId: entry.spinId,
    winnerId: entry.winnerId,
    winnerName: entry.winnerName,
    mode: entry.mode,
    timestamp: Timestamp.fromMillis(entry.timestamp),
    isReverted: entry.isReverted,
    previousEffectiveCounts: entry.previousEffectiveCounts,
  };
}

export class FirestoreRoomRepository implements RoomRepository {
  public readonly kind = 'firestore' as const;
  private readonly app: FirebaseApp;
  private readonly db: Firestore;
  private readonly auth: Auth;
  private authPromise: Promise<string> | null = null;

  constructor(config: FirebaseEnvConfig) {
    const existing = getApps()[0];
    this.app =
      existing ??
      initializeApp({
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        projectId: config.projectId,
        storageBucket: config.storageBucket,
        messagingSenderId: config.messagingSenderId,
        appId: config.appId,
      });

    if (!existing && config.appCheckSiteKey && typeof window !== 'undefined') {
      initializeAppCheck(this.app, {
        provider: new ReCaptchaV3Provider(config.appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    }

    this.db = getFirestore(this.app);
    this.auth = getAuth(this.app);
  }

  private async ensureAuthUid(): Promise<string> {
    if (this.auth.currentUser) {
      return this.auth.currentUser.uid;
    }
    if (!this.authPromise) {
      this.authPromise = signInAnonymously(this.auth)
        .then((cred) => cred.user.uid)
        .finally(() => {
          this.authPromise = null;
        });
    }
    return this.authPromise;
  }

  public async createRoom(
    input: CreateRoomInput,
  ): Promise<{ roomId: string; room: RoomDocument }> {
    await this.ensureAuthUid();
    const roomId = generateRoomId();
    const room = buildInitialRoom({
      teamName: input.teamName,
      initialParticipants: input.initialParticipants,
      decayFactor: input.decayFactor,
    });

    const roomRef = doc(this.db, 'rooms', roomId);
    await setDoc(roomRef, toFirestoreRoomDocument(room));
    return { roomId, room };
  }

  public async getRoom(roomId: string): Promise<RoomDocument | null> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) {
      return null;
    }
    return toRoomDocument(snap.data() as FirestoreRoomDocument);
  }

  public subscribeRoom(
    roomId: string,
    onRoom: (room: RoomDocument | null) => void,
    onError?: (error: Error) => void,
  ): () => void {
    let unsubscribeSnapshot: (() => void) | null = null;
    let cancelled = false;

    void this.ensureAuthUid()
      .then(() => {
        if (cancelled) {
          return;
        }
        const roomRef = doc(this.db, 'rooms', roomId);
        unsubscribeSnapshot = onSnapshot(
          roomRef,
          (snap) => {
            if (!snap.exists()) {
              onRoom(null);
              return;
            }
            onRoom(toRoomDocument(snap.data() as FirestoreRoomDocument));
          },
          (err) => {
            onError?.(err);
          },
        );
      })
      .catch((err: unknown) => {
        if (err instanceof Error) {
          onError?.(err);
        }
      });

    return () => {
      cancelled = true;
      unsubscribeSnapshot?.();
    };
  }

  public subscribeHistory(
    roomId: string,
    onHistory: (entries: SpinHistoryEntry[]) => void,
    onError?: (error: Error) => void,
  ): () => void {
    let unsubscribeSnapshot: (() => void) | null = null;
    let cancelled = false;

    void this.ensureAuthUid()
      .then(() => {
        if (cancelled) {
          return;
        }
        const historyQuery = query(
          collection(this.db, 'rooms', roomId, 'history'),
          orderBy('timestamp', 'desc'),
          limit(30),
        );
        unsubscribeSnapshot = onSnapshot(
          historyQuery,
          (querySnap) => {
            const entries = querySnap.docs.map((docSnap) =>
              toSpinHistoryEntry(docSnap.data() as FirestoreSpinHistoryEntry),
            );
            onHistory(entries);
          },
          (err) => {
            onError?.(err);
          },
        );
      })
      .catch((err: unknown) => {
        if (err instanceof Error) {
          onError?.(err);
        }
      });

    return () => {
      cancelled = true;
      unsubscribeSnapshot?.();
    };
  }

  public async addParticipant(
    roomId: string,
    name: string,
    color?: string,
  ): Promise<void> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found.');
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      const updated = addParticipantToRoom(room, name, color);
      tx.set(roomRef, toFirestoreRoomDocument(updated));
    });
  }

  public async toggleParticipantActive(
    roomId: string,
    participantId: string,
  ): Promise<void> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found.');
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      const updated = toggleParticipantInRoom(room, participantId);
      tx.set(roomRef, toFirestoreRoomDocument(updated));
    });
  }

  public async removeParticipant(
    roomId: string,
    participantId: string,
  ): Promise<void> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found.');
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      const updated = removeParticipantFromRoom(room, participantId);
      tx.set(roomRef, toFirestoreRoomDocument(updated));
    });
  }

  public async setActiveMode(roomId: string, mode: SpinMode): Promise<void> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found.');
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      tx.set(
        roomRef,
        toFirestoreRoomDocument({
          ...room,
          meta: {
            ...room.meta,
            activeMode: mode,
            lastActiveAt: Date.now(),
          },
        }),
      );
    });
  }

  public async updateRoomSettings(
    roomId: string,
    settings: UpdateRoomSettingsInput,
  ): Promise<void> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found.');
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      const nextDecay =
        settings.decayFactor !== undefined &&
        settings.decayFactor > 0 &&
        settings.decayFactor < 1
          ? settings.decayFactor
          : room.meta.decayFactor;

      tx.set(
        roomRef,
        toFirestoreRoomDocument({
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
              settings.pinHash !== undefined
                ? settings.pinHash
                : room.meta.pinHash,
            lastActiveAt: Date.now(),
          },
        }),
      );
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
    const uid = await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);

    return runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('Room not found.');
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      const { updatedRoom, spinState, historyEntry } =
        executeRoomSpinTransaction({
          room,
          startedBy: uid,
          seed: options?.seed,
          now: options?.now,
          resolveWinner: options?.resolveWinner,
        });

      const historyRef = doc(
        this.db,
        'rooms',
        roomId,
        'history',
        historyEntry.spinId,
      );
      tx.set(roomRef, toFirestoreRoomDocument(updatedRoom));
      tx.set(historyRef, toFirestoreHistoryEntry(historyEntry));
      return spinState;
    });
  }

  public async completeSpin(roomId: string, spinId: string): Promise<void> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        return;
      }
      const room = toRoomDocument(snap.data() as FirestoreRoomDocument);
      if (
        !room.currentSpin ||
        room.currentSpin.spinId !== spinId ||
        room.currentSpin.status === 'completed'
      ) {
        return;
      }
      tx.set(
        roomRef,
        toFirestoreRoomDocument({
          ...room,
          currentSpin: {
            ...room.currentSpin,
            status: 'completed',
          },
        }),
      );
    });
  }

  public async undoLastSpin(roomId: string): Promise<SpinHistoryEntry | null> {
    await this.ensureAuthUid();
    const roomRef = doc(this.db, 'rooms', roomId);
    const historyQuery = query(
      collection(this.db, 'rooms', roomId, 'history'),
      orderBy('timestamp', 'desc'),
      limit(30),
    );
    const historySnaps = await getDocs(historyQuery);
    const entries = historySnaps.docs.map((d) =>
      toSpinHistoryEntry(d.data() as FirestoreSpinHistoryEntry),
    );
    const latest = findLatestUndoableSpin(entries);
    if (!latest) {
      return null;
    }

    const historyRef = doc(this.db, 'rooms', roomId, 'history', latest.spinId);

    return runTransaction(this.db, async (tx) => {
      const [roomSnap, targetSnap] = await Promise.all([
        tx.get(roomRef),
        tx.get(historyRef),
      ]);
      if (!roomSnap.exists() || !targetSnap.exists()) {
        return null;
      }
      const currentTarget = toSpinHistoryEntry(
        targetSnap.data() as FirestoreSpinHistoryEntry,
      );
      if (currentTarget.isReverted) {
        return null;
      }

      const room = toRoomDocument(roomSnap.data() as FirestoreRoomDocument);
      const { updatedParticipants, updatedHistoryEntry } = revertSpinOutcome(
        room.participants,
        currentTarget,
      );

      const nextCurrentSpin =
        room.currentSpin?.spinId === updatedHistoryEntry.spinId
          ? null
          : room.currentSpin;

      tx.set(
        roomRef,
        toFirestoreRoomDocument({
          ...room,
          meta: {
            ...room.meta,
            lastActiveAt: Date.now(),
          },
          participants: updatedParticipants,
          currentSpin: nextCurrentSpin,
        }),
      );
      tx.set(historyRef, toFirestoreHistoryEntry(updatedHistoryEntry));
      return updatedHistoryEntry;
    });
  }
}
