import Matter from 'matter-js';
import type { Participant } from '../types/room';
import { createPrng } from './prng';
import { getSortedActiveParticipants } from './weights';

const { Bodies, Body, Composite, Engine, Events } = Matter;

export const MARBLE_WORLD_WIDTH = 560;
export const MARBLE_WORLD_HEIGHT = 760;
export const MARBLE_FINISH_Y = 695;
export const MARBLE_RADIUS = 11;
export const MARBLE_FIXED_DT_MS = 1000 / 60;
export const MARBLE_MAX_STEPS = 1200; // 20s hard safety ceiling
const MAX_MARBLES_PER_PERSON = 8;
const MAX_TOTAL_MARBLES = 36;

export interface MarbleAllocation {
  participant: Participant;
  count: number;
}

export interface MarbleEntity {
  marbleIndex: number;
  participant: Participant;
  body: Matter.Body;
}

export interface StaticObstacle {
  kind: 'wall' | 'peg' | 'ramp' | 'spinner';
  body: Matter.Body;
  radius?: number;
  width?: number;
  height?: number;
}

export interface MarbleRaceWorld {
  readonly width: number;
  readonly height: number;
  readonly finishY: number;
  readonly marbles: MarbleEntity[];
  readonly obstacles: StaticObstacle[];
  step: () => string | null;
  getStepCount: () => number;
  getLastStepCollisions: () => number;
  dispose: () => void;
}

export function allocateMarblesByWeight(
  participants: Record<string, Participant>,
  decayFactor = 0.5,
): MarbleAllocation[] {
  const active = getSortedActiveParticipants(participants);
  if (active.length === 0) {
    return [];
  }

  const weights = active.map((p) => Math.pow(decayFactor, p.effectiveCount));
  const minWeight = Math.min(...weights);
  const rawRatios = weights.map((w) => (minWeight > 0 ? w / minWeight : 1));
  const maxRatio = Math.max(...rawRatios);

  let scale =
    maxRatio > MAX_MARBLES_PER_PERSON ? MAX_MARBLES_PER_PERSON / maxRatio : 1;

  let counts = rawRatios.map((r) =>
    Math.max(1, Math.min(MAX_MARBLES_PER_PERSON, Math.round(r * scale))),
  );

  const total = counts.reduce((acc, c) => acc + c, 0);
  if (total > MAX_TOTAL_MARBLES) {
    scale *= MAX_TOTAL_MARBLES / total;
    counts = rawRatios.map((r) =>
      Math.max(1, Math.min(MAX_MARBLES_PER_PERSON, Math.round(r * scale))),
    );
  }

  return active.map((participant, idx) => ({
    participant,
    count: counts[idx] ?? 1,
  }));
}

export function createMarbleRaceWorld(
  participants: Record<string, Participant>,
  decayFactor: number,
  seed: number,
): MarbleRaceWorld {
  const rng = createPrng(seed ^ 0xa5a5a5a5);
  let nextId = 1000;
  const allocId = () => {
    nextId += 1;
    return nextId;
  };

  const engine = Engine.create({
    enableSleeping: false,
    gravity: { x: 0, y: 0.92, scale: 0.001 },
    positionIterations: 6,
    velocityIterations: 4,
  });

  const obstacles: StaticObstacle[] = [];

  const addRect = (
    kind: StaticObstacle['kind'],
    x: number,
    y: number,
    width: number,
    height: number,
    angle = 0,
    restitution = 0.45,
  ): Matter.Body => {
    const body = Bodies.rectangle(x, y, width, height, {
      id: allocId(),
      isStatic: true,
      angle,
      friction: 0.02,
      restitution,
    });
    Composite.add(engine.world, body);
    obstacles.push({ kind, body, width, height });
    return body;
  };

  const addPeg = (x: number, y: number, radius = 7): Matter.Body => {
    const body = Bodies.circle(x, y, radius, {
      id: allocId(),
      isStatic: true,
      friction: 0.01,
      restitution: 0.68,
    });
    Composite.add(engine.world, body);
    obstacles.push({ kind: 'peg', body, radius });
    return body;
  };

  // Outer boundary walls
  addRect('wall', 10, MARBLE_WORLD_HEIGHT / 2, 20, MARBLE_WORLD_HEIGHT + 100);
  addRect(
    'wall',
    MARBLE_WORLD_WIDTH - 10,
    MARBLE_WORLD_HEIGHT / 2,
    20,
    MARBLE_WORLD_HEIGHT + 100,
  );

  // Upper side deflectors to keep marbles away from dead corners
  addRect('ramp', 52, 210, 110, 12, 0.42);
  addRect('ramp', MARBLE_WORLD_WIDTH - 52, 210, 110, 12, -0.42);
  addRect('ramp', 52, 430, 115, 12, 0.45);
  addRect('ramp', MARBLE_WORLD_WIDTH - 52, 430, 115, 12, -0.45);

  // Staggered Plinko peg rows
  const pegRows = [155, 225, 295, 365, 495];
  pegRows.forEach((y, rowIdx) => {
    const isEven = rowIdx % 2 === 0;
    const cols = isEven ? 7 : 6;
    const spacing = 68;
    const rowWidth = (cols - 1) * spacing;
    const startX = (MARBLE_WORLD_WIDTH - rowWidth) / 2;
    for (let col = 0; col < cols; col += 1) {
      addPeg(startX + col * spacing, y, 7);
    }
  });

  // Two rotating spinners mid-course
  const spinnerLeft = addRect('spinner', 185, 430, 96, 10, rng() * Math.PI, 0.6);
  const spinnerRight = addRect(
    'spinner',
    MARBLE_WORLD_WIDTH - 185,
    430,
    96,
    10,
    rng() * Math.PI,
    0.6,
  );

  // Bottom funnel guiding toward the finish gate (gate width ~ 130px)
  addRect('ramp', 115, 610, 215, 14, 0.38, 0.35);
  addRect('ramp', MARBLE_WORLD_WIDTH - 115, 610, 215, 14, -0.38, 0.35);

  // Build marble pool and deterministic Fisher-Yates shuffle so participants share start lanes fairly
  const allocations = allocateMarblesByWeight(participants, decayFactor);
  const pool: Participant[] = [];
  for (const item of allocations) {
    for (let k = 0; k < item.count; k += 1) {
      pool.push(item.participant);
    }
  }

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const marbles: MarbleEntity[] = [];
  const cols = Math.min(8, Math.max(1, pool.length));
  const laneSpacing = 44;
  const gridWidth = (cols - 1) * laneSpacing;
  const baseStartX = (MARBLE_WORLD_WIDTH - gridWidth) / 2;

  pool.forEach((participant, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const jitterX = (rng() - 0.5) * 12;
    const jitterY = (rng() - 0.5) * 6;
    const x = baseStartX + col * laneSpacing + jitterX;
    const y = 44 + row * 28 + jitterY;

    const body = Bodies.circle(x, y, MARBLE_RADIUS, {
      id: allocId(),
      restitution: 0.58,
      friction: 0.008,
      frictionAir: 0.006,
      density: 0.002,
      label: `marble:${participant.id}`,
    });
    Body.setVelocity(body, {
      x: (rng() - 0.5) * 1.8,
      y: 0.4 + rng() * 0.6,
    });
    Composite.add(engine.world, body);
    marbles.push({
      marbleIndex: idx,
      participant,
      body,
    });
  });

  let stepCollisions = 0;
  const onCollision = () => {
    stepCollisions += 1;
  };
  Events.on(engine, 'collisionStart', onCollision);

  let stepCount = 0;
  let winnerId: string | null = null;

  const step = (): string | null => {
    if (winnerId) {
      return winnerId;
    }
    stepCollisions = 0;
    stepCount += 1;

    // Deterministically rotate kinematic spinners
    Body.setAngle(spinnerLeft, spinnerLeft.angle + 0.048);
    Body.setAngularVelocity(spinnerLeft, 0.048);
    Body.setAngle(spinnerRight, spinnerRight.angle - 0.048);
    Body.setAngularVelocity(spinnerRight, -0.048);

    // Gentle anti-stall impulse if a marble balances perfectly atop a horizontal peg
    for (const marble of marbles) {
      const vx = marble.body.velocity.x;
      const vy = marble.body.velocity.y;
      if (
        stepCount > 30 &&
        Math.abs(vx) < 0.04 &&
        Math.abs(vy) < 0.04 &&
        marble.body.position.y < MARBLE_FINISH_Y
      ) {
        const pushDir = marble.body.position.x < MARBLE_WORLD_WIDTH / 2 ? 1 : -1;
        Body.setVelocity(marble.body, {
          x: pushDir * (0.65 + rng() * 0.4),
          y: 0.8,
        });
      }
    }

    Engine.update(engine, MARBLE_FIXED_DT_MS);

    // Check if any marble crossed finishY; tie-break by highest Y (deepest past line)
    let bestY = MARBLE_FINISH_Y;
    for (const marble of marbles) {
      if (marble.body.position.y >= bestY) {
        bestY = marble.body.position.y;
        winnerId = marble.participant.id;
      }
    }

    if (!winnerId && stepCount >= MARBLE_MAX_STEPS && marbles.length > 0) {
      // Fallback: furthest down the course wins
      let leader = marbles[0]!;
      for (const marble of marbles) {
        if (marble.body.position.y > leader.body.position.y) {
          leader = marble;
        }
      }
      winnerId = leader.participant.id;
    }

    return winnerId;
  };

  const dispose = () => {
    Events.off(engine, 'collisionStart', onCollision);
    Composite.clear(engine.world, false);
    Engine.clear(engine);
  };

  return {
    width: MARBLE_WORLD_WIDTH,
    height: MARBLE_WORLD_HEIGHT,
    finishY: MARBLE_FINISH_Y,
    marbles,
    obstacles,
    step,
    getStepCount: () => stepCount,
    getLastStepCollisions: () => stepCollisions,
    dispose,
  };
}

export function simulateMarbleRaceWinner(
  participants: Record<string, Participant>,
  decayFactor: number,
  seed: number,
): { winnerId: string; finishStep: number } {
  const world = createMarbleRaceWorld(participants, decayFactor, seed);
  if (world.marbles.length === 0) {
    world.dispose();
    throw new Error('Cannot simulate marble race with no active participants.');
  }

  let winnerId: string | null = null;
  while (!winnerId) {
    winnerId = world.step();
  }
  const finishStep = world.getStepCount();
  world.dispose();

  return {
    winnerId,
    finishStep,
  };
}
