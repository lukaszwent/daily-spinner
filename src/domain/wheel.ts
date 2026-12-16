import type { Participant } from '../types/room';
import { createPrng } from './prng';
import {
  calculateParticipantProbabilities,
  getSortedActiveParticipants,
} from './weights';

const TWO_PI = Math.PI * 2;

/**
 * Pointer sits at 12 o'clock (-PI / 2 rad in standard HTML5 Canvas coordinates).
 */
export const WHEEL_POINTER_ANGLE_RAD = -Math.PI / 2;

export interface WheelSlice {
  participant: Participant;
  probability: number;
  startAngle: number;
  endAngle: number;
  angleSpan: number;
}

export function normalizeAngleRad(angle: number): number {
  const mod = angle % TWO_PI;
  return mod < 0 ? mod + TWO_PI : mod;
}

export function buildWheelSlices(
  participants: Record<string, Participant>,
  decayFactor = 0.5,
): WheelSlice[] {
  const active = getSortedActiveParticipants(participants);
  if (active.length === 0) {
    return [];
  }

  const probabilities = calculateParticipantProbabilities(
    participants,
    decayFactor,
  );
  const slices: WheelSlice[] = [];
  let cursor = 0;

  active.forEach((participant, index) => {
    const probability = probabilities[participant.id]?.probability ?? 0;
    const isLast = index === active.length - 1;
    const endAngle = isLast ? TWO_PI : cursor + probability * TWO_PI;
    const angleSpan = Math.max(0, endAngle - cursor);

    slices.push({
      participant,
      probability,
      startAngle: cursor,
      endAngle,
      angleSpan,
    });
    cursor = endAngle;
  });

  return slices;
}

export function findSliceUnderPointer(
  slices: WheelSlice[],
  wheelRotationRad: number,
  pointerAngleRad = WHEEL_POINTER_ANGLE_RAD,
): WheelSlice | null {
  if (slices.length === 0) {
    return null;
  }
  const localAngle = normalizeAngleRad(pointerAngleRad - wheelRotationRad);
  for (const slice of slices) {
    if (localAngle >= slice.startAngle && localAngle < slice.endAngle) {
      return slice;
    }
  }
  return slices[slices.length - 1] ?? null;
}

export function computeWheelTargetRotation(params: {
  slices: WheelSlice[];
  winnerId: string;
  seed: number;
  currentRotation?: number;
  pointerAngleRad?: number;
}): number {
  const {
    slices,
    winnerId,
    seed,
    currentRotation = 0,
    pointerAngleRad = WHEEL_POINTER_ANGLE_RAD,
  } = params;

  const targetSlice = slices.find((s) => s.participant.id === winnerId);
  if (!targetSlice) {
    throw new Error(`Winner slice ${winnerId} not found on wheel.`);
  }

  const rng = createPrng(seed ^ 0x9e3779b9);
  const extraFullSpins = 5 + Math.floor(rng() * 4); // 5, 6, 7, or 8 full turns
  const sliceOffsetRatio = 0.16 + rng() * 0.68; // safely within [16%, 84%] of slice width
  const targetLocalAngle =
    targetSlice.startAngle + targetSlice.angleSpan * sliceOffsetRatio;

  // We need (targetLocalAngle + finalRotation) === pointerAngleRad (mod 2*PI)
  const desiredMod = normalizeAngleRad(pointerAngleRad - targetLocalAngle);
  const currentMod = normalizeAngleRad(currentRotation);
  let forwardDelta = desiredMod - currentMod;
  if (forwardDelta <= 0) {
    forwardDelta += TWO_PI;
  }

  return currentRotation + extraFullSpins * TWO_PI + forwardDelta;
}
