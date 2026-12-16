import { beforeEach, describe, expect, it } from 'vitest';
import type { RoomDocument, SpinHistoryEntry } from '../types/room';
import { LocalRoomRepository } from './LocalRoomRepository';

describe('LocalRoomRepository', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates room with >=10 char nanoid, manages participants, runs transactional spin with cooldown, and undoes LIFO', async () => {
    const repo = new LocalRoomRepository();

    const { roomId, room } = await repo.createRoom({
      teamName: 'Core Team',
      initialParticipants: ['Ania', 'Bartek'],
    });

    expect(roomId.length).toBeGreaterThanOrEqual(10);
    expect(room.meta.teamName).toBe('Core Team');
    expect(Object.values(room.participants)).toHaveLength(2);

    let latestRoom: RoomDocument | null = null;
    let latestHistory: SpinHistoryEntry[] = [];

    const unsubRoom = repo.subscribeRoom(roomId, (next) => {
      latestRoom = next;
    });
    const unsubHistory = repo.subscribeHistory(roomId, (entries) => {
      latestHistory = entries;
    });

    // Add third participant -> gets rounded average effectiveCount (0)
    await repo.addParticipant(roomId, 'Celina');
    expect(Object.values(latestRoom!.participants)).toHaveLength(3);

    // Start spin at t = 10_000
    const spin = await repo.startSpin(roomId, { seed: 12345, now: 10_000 });
    expect(spin.status).toBe('spinning');
    expect(latestHistory).toHaveLength(1);
    expect(latestHistory[0]?.winnerId).toBe(spin.winnerId);

    // Double-click / race condition within 5s cooldown must be rejected
    await expect(
      repo.startSpin(roomId, { seed: 99999, now: 12_000 }),
    ).rejects.toThrow(/cooldown|spinning/i);

    await repo.completeSpin(roomId, spin.spinId);
    expect(latestRoom!.currentSpin?.status).toBe('completed');

    // Undo restores winner's pickCount and effectiveCount to 0 and marks entry reverted
    const undone = await repo.undoLastSpin(roomId);
    expect(undone?.spinId).toBe(spin.spinId);
    expect(undone?.isReverted).toBe(true);
    expect(latestRoom!.participants[spin.winnerId]?.pickCount).toBe(0);
    expect(latestRoom!.participants[spin.winnerId]?.effectiveCount).toBe(0);

    unsubRoom();
    unsubHistory();
  });
});
