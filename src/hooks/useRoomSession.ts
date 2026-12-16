import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { resolveWinnerForMode } from '../domain/resolveWinner';
import {
  findLatestUndoableSpin,
  resolvePreSpinParticipants,
} from '../domain/spin';
import type {
  RoomRepository,
  UpdateRoomSettingsInput,
} from '../repositories/RoomRepository';
import type {
  Participant,
  RoomDocument,
  SpinHistoryEntry,
  SpinMode,
  SpinState,
} from '../types/room';

const ACTIVE_SPIN_FRESHNESS_MS = 12000;

interface FrozenSnapshot {
  spinId: string;
  participants: Record<string, Participant>;
}

export function useRoomSession(roomId: string, repository: RoomRepository) {
  const [loadedRoomId, setLoadedRoomId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomDocument | null>(null);
  const [history, setHistory] = useState<SpinHistoryEntry[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [animatingSpin, setAnimatingSpin] = useState<SpinState | null>(null);
  const [winnerModalSpin, setWinnerModalSpin] = useState<SpinState | null>(
    null,
  );
  const [frozenSpinParticipants, setFrozenSpinParticipants] =
    useState<FrozenSnapshot | null>(null);

  const handledSpinIdsRef = useRef<Set<string>>(new Set());
  const initialSnapshotHandledRef = useRef(false);
  const lastIdleParticipantsRef = useRef<Record<string, Participant> | null>(
    null,
  );

  useEffect(() => {
    handledSpinIdsRef.current.clear();
    initialSnapshotHandledRef.current = false;
    lastIdleParticipantsRef.current = null;

    const unsubRoom = repository.subscribeRoom(
      roomId,
      (nextRoom) => {
        setRoom(nextRoom);
        setLoadedRoomId(roomId);

        if (!nextRoom) {
          return;
        }

        const spin = nextRoom.currentSpin;
        const isFirstLoad = !initialSnapshotHandledRef.current;
        initialSnapshotHandledRef.current = true;

        if (!spin) {
          lastIdleParticipantsRef.current = nextRoom.participants;
          return;
        }

        const isFreshSpinning =
          spin.status === 'spinning' &&
          Date.now() - spin.startedAt < ACTIVE_SPIN_FRESHNESS_MS;

        if (isFirstLoad && !isFreshSpinning) {
          handledSpinIdsRef.current.add(spin.spinId);
          lastIdleParticipantsRef.current = nextRoom.participants;
          return;
        }

        if (!handledSpinIdsRef.current.has(spin.spinId) && isFreshSpinning) {
          handledSpinIdsRef.current.add(spin.spinId);
          if (lastIdleParticipantsRef.current) {
            setFrozenSpinParticipants({
              spinId: spin.spinId,
              participants: lastIdleParticipantsRef.current,
            });
          }
          setWinnerModalSpin(null);
          setAnimatingSpin(spin);
          return;
        }

        if (spin.status === 'completed') {
          lastIdleParticipantsRef.current = nextRoom.participants;
        }
      },
      (err) => {
        setErrorMessage(err.message);
        setLoadedRoomId(roomId);
      },
    );

    const unsubHistory = repository.subscribeHistory(
      roomId,
      (entries) => {
        setHistory(entries);
      },
      (err) => {
        setErrorMessage(err.message);
      },
    );

    return () => {
      unsubRoom();
      unsubHistory();
    };
  }, [repository, roomId]);

  useEffect(() => {
    if (room && !animatingSpin) {
      lastIdleParticipantsRef.current = room.participants;
    }
  }, [animatingSpin, room]);

  const isLoading = loadedRoomId !== roomId;

  const displayParticipants = useMemo<Record<string, Participant>>(() => {
    if (!room) {
      return {};
    }
    if (!animatingSpin) {
      return room.participants;
    }
    const cached =
      frozenSpinParticipants?.spinId === animatingSpin.spinId
        ? frozenSpinParticipants.participants
        : null;
    const matchingHistory = history.find(
      (entry) => entry.spinId === animatingSpin.spinId,
    );
    return resolvePreSpinParticipants(
      room.participants,
      cached,
      matchingHistory,
    );
  }, [animatingSpin, frozenSpinParticipants, history, room]);

  const displayHistory = useMemo<SpinHistoryEntry[]>(() => {
    if (!animatingSpin) {
      return history;
    }
    return history.filter((entry) => entry.spinId !== animatingSpin.spinId);
  }, [animatingSpin, history]);

  const finishSpinAnimation = useCallback(
    (spin: SpinState) => {
      setAnimatingSpin((current) =>
        current?.spinId === spin.spinId ? null : current,
      );
      setFrozenSpinParticipants(null);
      setWinnerModalSpin(spin);
      soundEngine.playWinnerFanfare();
      void repository.completeSpin(roomId, spin.spinId).catch(() => undefined);
    },
    [repository, roomId],
  );

  const triggerSpin = useCallback(async () => {
    if (!room || animatingSpin) {
      return;
    }
    setErrorMessage(null);
    const preSpinSnapshot = room.participants;
    const spinState = await repository.startSpin(roomId, {
      resolveWinner: resolveWinnerForMode,
    });
    setFrozenSpinParticipants({
      spinId: spinState.spinId,
      participants: preSpinSnapshot,
    });
    if (!handledSpinIdsRef.current.has(spinState.spinId)) {
      handledSpinIdsRef.current.add(spinState.spinId);
      setWinnerModalSpin(null);
      setAnimatingSpin(spinState);
    }
  }, [animatingSpin, repository, room, roomId]);

  const undoLast = useCallback(async () => {
    setErrorMessage(null);
    setWinnerModalSpin(null);
    await repository.undoLastSpin(roomId);
  }, [repository, roomId]);

  const addParticipant = useCallback(
    async (name: string) => {
      setErrorMessage(null);
      await repository.addParticipant(roomId, name);
    },
    [repository, roomId],
  );

  const toggleParticipant = useCallback(
    async (participantId: string) => {
      setErrorMessage(null);
      await repository.toggleParticipantActive(roomId, participantId);
    },
    [repository, roomId],
  );

  const removeParticipant = useCallback(
    async (participantId: string) => {
      setErrorMessage(null);
      await repository.removeParticipant(roomId, participantId);
    },
    [repository, roomId],
  );

  const setActiveMode = useCallback(
    async (mode: SpinMode) => {
      if (animatingSpin) {
        return;
      }
      setErrorMessage(null);
      await repository.setActiveMode(roomId, mode);
    },
    [animatingSpin, repository, roomId],
  );

  const updateSettings = useCallback(
    async (settings: UpdateRoomSettingsInput) => {
      setErrorMessage(null);
      await repository.updateRoomSettings(roomId, settings);
    },
    [repository, roomId],
  );

  const canUndo = useMemo(
    () => !animatingSpin && findLatestUndoableSpin(displayHistory) !== null,
    [animatingSpin, displayHistory],
  );

  return {
    room,
    displayParticipants,
    displayHistory,
    isLoading,
    errorMessage,
    animatingSpin,
    winnerModalSpin,
    canUndo,
    closeWinnerModal: () => setWinnerModalSpin(null),
    finishSpinAnimation,
    triggerSpin,
    undoLast,
    addParticipant,
    toggleParticipant,
    removeParticipant,
    setActiveMode,
    updateSettings,
  };
}
