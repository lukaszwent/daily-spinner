import { describe, expect, it } from 'vitest';
import type { Participant, SpinHistoryEntry } from '../types/room';
import {
  applySpinOutcome,
  findLatestUndoableSpin,
  pickWeightedWinnerId,
  resolvePreSpinParticipants,
  revertSpinOutcome,
} from './spin';

function makeParticipant(
  id: string,
  name: string,
  effectiveCount: number,
  pickCount = effectiveCount,
  isActive = true,
): Participant {
  return {
    id,
    name,
    color: '#38BDF8',
    isActive,
    pickCount,
    effectiveCount,
  };
}

describe('spin and LIFO undo domain', () => {
  it('picks winner deterministically from seed and records pre-normalization snapshot in history', () => {
    // Ania already has effectiveCount 1, Bartek has 0. If Bartek wins, both reach 1 -> normalizes to 0, 0!
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 1, 5),
      bartek: makeParticipant('bartek', 'Bartek', 0, 4),
    };

    const outcome = applySpinOutcome({
      participants,
      winnerId: 'bartek',
      spinId: 'spin-1',
      mode: 'wheel',
      timestamp: 1700000000000,
    });

    // Bartek won: pickCount 4 -> 5, effectiveCount 0 -> 1, then both normalized (1, 1) -> (0, 0)
    expect(outcome.updatedParticipants.ania?.effectiveCount).toBe(0);
    expect(outcome.updatedParticipants.ania?.pickCount).toBe(5);
    expect(outcome.updatedParticipants.bartek?.effectiveCount).toBe(0);
    expect(outcome.updatedParticipants.bartek?.pickCount).toBe(5);

    // Snapshot preserves pre-spin effectiveCounts (ania: 1, bartek: 0)
    expect(outcome.historyEntry.previousEffectiveCounts).toEqual({
      ania: 1,
      bartek: 0,
    });
  });

  it('supports multi-step LIFO undo across normalization, newly added joiners, and deleted winners', () => {
    const initial: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 1, 5),
      bartek: makeParticipant('bartek', 'Bartek', 0, 4),
    };

    // Spin 1: Bartek wins -> triggers normalization to (0, 0)
    const spin1 = applySpinOutcome({
      participants: initial,
      winnerId: 'bartek',
      spinId: 'spin-1',
      mode: 'wheel',
      timestamp: 1000,
    });

    // Spin 2: Ania wins -> effectiveCounts become (ania: 1, bartek: 0)
    const spin2 = applySpinOutcome({
      participants: spin1.updatedParticipants,
      winnerId: 'ania',
      spinId: 'spin-2',
      mode: 'cs2',
      timestamp: 2000,
    });

    // Now Celina joins after Spin 2 with effectiveCount 1
    const withCelina: Record<string, Participant> = {
      ...spin2.updatedParticipants,
      celina: makeParticipant('celina', 'Celina', 1, 0),
    };

    const history: SpinHistoryEntry[] = [spin1.historyEntry, spin2.historyEntry];

    // First LIFO undo should pick spin-2
    const latest1 = findLatestUndoableSpin(history);
    expect(latest1?.spinId).toBe('spin-2');

    const undo1 = revertSpinOutcome(withCelina, latest1!);
    expect(undo1.updatedParticipants.ania?.effectiveCount).toBe(0);
    expect(undo1.updatedParticipants.ania?.pickCount).toBe(5);
    // Celina joined after spin-2, so her effectiveCount stays untouched (1)
    expect(undo1.updatedParticipants.celina?.effectiveCount).toBe(1);
    expect(undo1.updatedHistoryEntry.isReverted).toBe(true);

    // Second LIFO undo should pick spin-1 and restore pre-normalization (ania: 1, bartek: 0)
    // Suppose Bartek left the team before undo-2 -> should safely ignore missing bartek without throwing!
    const withoutBartek: Record<string, Participant> = {
      ania: undo1.updatedParticipants.ania!,
      celina: undo1.updatedParticipants.celina!,
    };
    const historyAfterUndo1 = [spin1.historyEntry, undo1.updatedHistoryEntry];
    const latest2 = findLatestUndoableSpin(historyAfterUndo1);
    expect(latest2?.spinId).toBe('spin-1');

    const undo2 = revertSpinOutcome(withoutBartek, latest2!);
    expect(undo2.updatedParticipants.ania?.effectiveCount).toBe(1);
    expect(undo2.updatedParticipants.celina?.effectiveCount).toBe(1);
    expect(undo2.updatedParticipants.bartek).toBeUndefined();
  });

  it('picks weighted winner deterministically from seed following exponential decay distribution', () => {
    const participants: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 3), // weight 0.125 (1/9)
      bartek: makeParticipant('bartek', 'Bartek', 0), // weight 1.0 (8/9)
    };

    const winnerA = pickWeightedWinnerId(participants, 0.5, 424242);
    const winnerB = pickWeightedWinnerId(participants, 0.5, 424242);
    expect(winnerA).toBe(winnerB);

    // Sample 900 seeds -> Bartek should win roughly ~88.9% of the time (well above 80%)
    let bartekWins = 0;
    for (let seed = 1; seed <= 900; seed += 1) {
      if (pickWeightedWinnerId(participants, 0.5, seed * 7919) === 'bartek') {
        bartekWins += 1;
      }
    }
    expect(bartekWins).toBeGreaterThan(740);
    expect(bartekWins).toBeLessThan(860);
  });

  it('reconstructs exact pre-spin participants during active spin animation to prevent UI spoilers and physics drift', () => {
    const preSpin: Record<string, Participant> = {
      ania: makeParticipant('ania', 'Ania', 1, 5),
      bartek: makeParticipant('bartek', 'Bartek', 0, 4),
    };
    const { updatedParticipants, historyEntry } = applySpinOutcome({
      participants: preSpin,
      winnerId: 'bartek',
      spinId: 'spin-99',
      mode: 'marbles',
      timestamp: 5000,
    });

    // Reconstructed from historyEntry matches preSpin even after normalization wiped effectiveCounts to (0, 0)
    const reconstructed = resolvePreSpinParticipants(
      updatedParticipants,
      null,
      historyEntry,
    );
    expect(reconstructed).toEqual(preSpin);
  });
});
