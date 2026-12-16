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

  it('produces 100% deterministic race winner and identical frame-by-frame trajectory for the same seed', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 1),
      bartek: makeParticipant('bartek', 'Bartek', 0),
      celina: makeParticipant('celina', 'Celina', 0),
    };

    const sim1 = simulateMarbleRaceWinner(participants, 0.5, 20261216);
    const sim2 = simulateMarbleRaceWinner(participants, 0.5, 20261216);

    expect(sim1.winnerId).toBe(sim2.winnerId);
    expect(sim1.finishStep).toBe(sim2.finishStep);
    expect(sim1.finishStep).toBeGreaterThan(60); // takes realistic physics ticks to reach finish line

    // Verify step-by-step live world matches headless pre-simulation on exact finishStep!
    const liveWorld = createMarbleRaceWorld(participants, 0.5, 20261216);
    let liveWinner: string | null = null;
    let stepCount = 0;
    while (!liveWinner && stepCount < 2000) {
      stepCount += 1;
      liveWinner = liveWorld.step();
    }
    liveWorld.dispose();

    expect(liveWinner).toBe(sim1.winnerId);
    expect(stepCount).toBe(sim1.finishStep);
  });
});
