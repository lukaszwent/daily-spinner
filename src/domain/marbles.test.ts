import { describe, expect, it } from 'vitest';
import type { Participant } from '../types/room';
import {
  allocateMarblesByWeight,
  createMarbleRaceWorld,
  simulateMarbleRaceWinner,
} from './marbles';

function makeParticipant(
  id: string,
  name: string,
  effectiveCount: number,
  isActive = true,
): Participant {
  return {
    id,
    name,
    color: '#38BDF8',
    isActive,
    pickCount: effectiveCount,
    effectiveCount,
  };
}

describe('Marble Race Multi-Marble physics domain', () => {
  it('allocates 1 to 8 marbles per active participant proportionally to weight', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 2), // weight 0.25 -> 1 marble
      bartek: makeParticipant('bartek', 'Bartek', 1), // weight 0.5 -> 2 marbles
      celina: makeParticipant('celina', 'Celina', 0), // weight 1.0 -> 4 marbles
      dawid: makeParticipant('dawid', 'Dawid', 0, false), // inactive -> 0
    };

    const allocations = allocateMarblesByWeight(participants, 0.5);
    expect(allocations).toEqual([
      { participant: participants.ania, count: 1 },
      { participant: participants.bartek, count: 2 },
      { participant: participants.celina, count: 4 },
    ]);
  });

  it('eliminates early finishers and selects the owner of the last remaining marble on the extended multi-stage course', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 2), // 1 marble
      bartek: makeParticipant('bartek', 'Bartek', 1), // 2 marbles
      celina: makeParticipant('celina', 'Celina', 0), // 4 marbles
    };

    const sim1 = simulateMarbleRaceWinner(participants, 0.5, 20261217);
    const sim2 = simulateMarbleRaceWinner(participants, 0.5, 20261217);

    expect(sim1.winnerId).toBe(sim2.winnerId);
    expect(sim1.finishStep).toBe(sim2.finishStep);
    // Extended ~2200px course lasts substantially longer than old ~200-step sprint (>= 8 seconds at 60Hz)
    expect(sim1.finishStep).toBeGreaterThanOrEqual(480);

    // Step-by-step live world must NOT stop when the first marble crosses finishY;
    // early finishers leave the active set, and the last remaining participant becomes winnerId.
    const liveWorld = createMarbleRaceWorld(participants, 0.5, 20261217);
    expect(
      liveWorld.obstacles.some((o) => o.kind === 'gate'),
    ).toBe(true);
    expect(
      liveWorld.obstacles.some((o) => o.kind === 'bumper'),
    ).toBe(true);

    let firstFinisherParticipantId: string | null = null;
    let firstFinishStep: number | null = null;
    let liveWinner: string | null = null;
    let stepCount = 0;

    while (!liveWinner && stepCount < 3000) {
      stepCount += 1;
      liveWinner = liveWorld.step();
      if (firstFinishStep === null && liveWorld.getFinishedCount() > 0) {
        firstFinishStep = stepCount;
        const firstFinisher = liveWorld.marbles.find(
          (m) => m.finishedAtStep !== null,
        );
        firstFinisherParticipantId = firstFinisher?.participant.id ?? null;
        // Race continues past the first finisher because multiple participants still have marbles on track
        expect(liveWinner).toBeNull();
        expect(liveWorld.getActiveMarbles().length).toBeLessThan(
          liveWorld.marbles.length,
        );
      }
    }

    expect(firstFinishStep).not.toBeNull();
    expect(firstFinisherParticipantId).not.toBeNull();
    expect(stepCount).toBeGreaterThan(firstFinishStep!);
    expect(liveWinner).toBe(sim1.winnerId);
    expect(stepCount).toBe(sim1.finishStep);

    // Every participant other than the selected loser must have zero active marbles left on track
    const remainingOther = liveWorld
      .getActiveMarbles()
      .filter((m) => m.participant.id !== liveWinner);
    expect(remainingOther).toHaveLength(0);

    liveWorld.dispose();
  });

  it('favors higher-weight participants proportionally under last-marble-loses rule across seeds', () => {
    const participants: Record<string, Participant> = {
      low: makeParticipant('low', 'LowWeight', 2), // weight 0.25 -> 1 marble (20%)
      high: makeParticipant('high', 'HighWeight', 0), // weight 1.0 -> 4 marbles (80%)
    };

    let highWins = 0;
    const trials = 40;
    for (let i = 1; i <= trials; i += 1) {
      const { winnerId } = simulateMarbleRaceWinner(
        participants,
        0.5,
        90000 + i * 7919,
      );
      if (winnerId === 'high') {
        highWins += 1;
      }
    }

    // Expected ~32/40 (80%); should comfortably exceed 55% (> 22/40)
    expect(highWins).toBeGreaterThan(22);
  });

  it('never traps or blocks marbles in obstacle pockets across crowded multi-marble races', () => {
    const participants: Record<string, Participant> = {
      p1: makeParticipant('p1', 'Ania', 0),
      p2: makeParticipant('p2', 'Bartek', 0),
      p3: makeParticipant('p3', 'Celina', 0),
      p4: makeParticipant('p4', 'Dawid', 1),
      p5: makeParticipant('p5', 'Ewa', 1),
      p6: makeParticipant('p6', 'Filip', 2),
    };

    for (let seed = 1001; seed <= 1050; seed += 1) {
      const world = createMarbleRaceWorld(participants, 0.5, seed);
      const startYByMarble = new Map<number, { refStep: number; refY: number }>();
      for (const m of world.marbles) {
        startYByMarble.set(m.marbleIndex, {
          refStep: 0,
          refY: m.body.position.y,
        });
      }

      let winner: string | null = null;
      while (!winner) {
        winner = world.step();
        const step = world.getStepCount();
        for (const m of world.getActiveMarbles()) {
          const rec = startYByMarble.get(m.marbleIndex)!;
          if (m.body.position.y >= rec.refY + 45) {
            rec.refY = m.body.position.y;
            rec.refStep = step;
          }
          // No active marble may ever sit trapped without advancing down the course within 240 ticks (4s)
          expect(
            step - rec.refStep,
            `seed=${seed} marble=${m.marbleIndex} at (${Math.round(m.body.position.x)}, ${Math.round(m.body.position.y)}) v=(${m.body.velocity.x.toFixed(2)}, ${m.body.velocity.y.toFixed(2)}) refY=${Math.round(rec.refY)}`,
          ).toBeLessThanOrEqual(240);
        }
      }

      expect(world.getStepCount()).toBeLessThan(1800);
      world.dispose();
    }
  });
});
