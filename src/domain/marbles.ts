import Matter from 'matter-js';
import type { Participant } from '../types/room';
import { createPrng } from './prng';
import { getSortedActiveParticipants } from './weights';

const { Bodies, Body, Composite, Engine, Events } = Matter;

export const MARBLE_WORLD_WIDTH = 560;
export const MARBLE_WORLD_HEIGHT = 2240;
export const MARBLE_FINISH_Y = 2160;
export const MARBLE_RADIUS = 11;
export const MARBLE_FIXED_DT_MS = 1000 / 60;
export const MARBLE_MAX_STEPS = 2400; // 40s hard safety ceiling at 60Hz
const SOLO_STRAGGLER_GRACE_STEPS = 60; // ~1.0s once only 1 person has marbles left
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
  finishedAtStep: number | null;
}

export interface StaticObstacle {
  kind: 'wall' | 'peg' | 'ramp' | 'spinner' | 'gate' | 'bumper';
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
  getLastStepFinishes: () => number;
  getActiveMarbles: () => MarbleEntity[];
  getFinishedCount: () => number;
  getEndangeredParticipantId: () => string | null;
  isPhotoFinishZone: () => boolean;
  isSoloStragglerFinale: () => boolean;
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

interface KinematicSpinner {
  body: Matter.Body;
  angularSpeed: number;
}

interface KinematicGate {
  body: Matter.Body;
  centerX: number;
  y: number;
  amplitude: number;
  freq: number;
  phase: number;
}

interface MarbleProgressTracker {
  lowSpeedSteps: number;
  stallCount: number;
  maxY: number;
  lastMaxYStep: number;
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
    gravity: { x: 0, y: 0.68, scale: 0.001 },
    positionIterations: 6,
    velocityIterations: 4,
  });

  const obstacles: StaticObstacle[] = [];
  const spinners: KinematicSpinner[] = [];
  const gates: KinematicGate[] = [];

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
      friction: 0.018,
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
      restitution: 0.72,
    });
    Composite.add(engine.world, body);
    obstacles.push({ kind: 'peg', body, radius });
    return body;
  };

  const addBumper = (x: number, y: number, radius = 16): Matter.Body => {
    const body = Bodies.circle(x, y, radius, {
      id: allocId(),
      isStatic: true,
      friction: 0.005,
      restitution: 0.78,
    });
    Composite.add(engine.world, body);
    obstacles.push({ kind: 'bumper', body, radius });
    return body;
  };

  const addSpinner = (
    x: number,
    y: number,
    width: number,
    angularSpeed: number,
  ) => {
    const body = addRect('spinner', x, y, width, 11, rng() * Math.PI, 0.64);
    spinners.push({ body, angularSpeed });
  };

  const addMovingGate = (
    centerX: number,
    y: number,
    width: number,
    amplitude: number,
    freq: number,
  ) => {
    const phase = rng() * Math.PI * 2;
    const startX = centerX + Math.sin(phase) * amplitude;
    const body = addRect('gate', startX, y, width, 14, 0, 0.55);
    gates.push({ body, centerX, y, amplitude, freq, phase });
  };

  const addPegRow = (y: number, cols: number, spacing = 66) => {
    const rowWidth = (cols - 1) * spacing;
    const startX = (MARBLE_WORLD_WIDTH - rowWidth) / 2;
    for (let col = 0; col < cols; col += 1) {
      addPeg(startX + col * spacing, y, 7);
    }
  };

  // Outer boundary walls + ceiling guard (inner wall faces at x = 24 and x = 536)
  addRect('wall', 12, MARBLE_WORLD_HEIGHT / 2, 24, MARBLE_WORLD_HEIGHT + 240);
  addRect(
    'wall',
    MARBLE_WORLD_WIDTH - 12,
    MARBLE_WORLD_HEIGHT / 2,
    24,
    MARBLE_WORLD_HEIGHT + 240,
  );
  addRect('wall', MARBLE_WORLD_WIDTH / 2, -40, MARBLE_WORLD_WIDTH, 24);

  // STAGE 1 (y: 175..445) - Spacious Plinko Forest (>= 68px clear gaps)
  const stage1Rows = [175, 242, 309, 376, 443];
  stage1Rows.forEach((y, idx) => {
    addPegRow(y, idx % 2 === 0 ? 6 : 5, 82);
  });
  // Short steep wall wedges in wide 5-peg rows (sealed inside outer wall, >= 49px from nearest peg)
  for (const wy of [242, 376]) {
    addRect('ramp', 36, wy, 56, 12, 0.55, 0.14);
    addRect('ramp', MARBLE_WORLD_WIDTH - 36, wy, 56, 12, -0.55, 0.14);
  }

  // STAGE 2 (y: 555..780) - Steep Zig-Zag Funnel & Twin Windmills
  addRect('ramp', 92, 555, 165, 13, 0.48, 0.14);
  addRect('ramp', MARBLE_WORLD_WIDTH - 92, 555, 165, 13, -0.48, 0.14);
  addBumper(MARBLE_WORLD_WIDTH / 2, 635, 15);
  addSpinner(180, 770, 108, 0.04);
  addSpinner(MARBLE_WORLD_WIDTH - 180, 770, 108, -0.04);

  // STAGE 3 (y: 940..1210) - Moving Horizontal Gates (>= 60px wall clearance, 120px vertical spacing)
  addMovingGate(MARBLE_WORLD_WIDTH / 2, 945, 132, 130, 0.048);
  addPegRow(1070, 5, 82);
  addRect('ramp', 36, 1070, 56, 12, 0.55, 0.14);
  addRect('ramp', MARBLE_WORLD_WIDTH - 36, 1070, 56, 12, -0.55, 0.14);
  addMovingGate(MARBLE_WORLD_WIDTH / 2, 1195, 136, 126, 0.054);

  // STAGE 4 (y: 1350..1710) - Pinball Bumper Diamond & Triple Windmill Gauntlet
  addBumper(175, 1355, 17);
  addBumper(MARBLE_WORLD_WIDTH - 175, 1355, 17);
  addRect('ramp', 36, 1355, 56, 12, 0.55, 0.14);
  addRect('ramp', MARBLE_WORLD_WIDTH - 36, 1355, 56, 12, -0.55, 0.14);

  addBumper(105, 1445, 14);
  addBumper(MARBLE_WORLD_WIDTH / 2, 1445, 18);
  addBumper(MARBLE_WORLD_WIDTH - 105, 1445, 14);

  addSpinner(126, 1595, 90, 0.044);
  addSpinner(MARBLE_WORLD_WIDTH / 2, 1595, 94, -0.042);
  addSpinner(MARBLE_WORLD_WIDTH - 126, 1595, 90, -0.044);
  addPegRow(1705, 5, 82);

  // STAGE 5 (y: 1825..2160) - Steep Final Chicane, Last-Chance Bumpers & Wide Finish Funnel
  addRect('ramp', 92, 1825, 170, 13, 0.48, 0.14);
  addRect('ramp', MARBLE_WORLD_WIDTH - 92, 1825, 170, 13, -0.48, 0.14);
  addBumper(205, 1905, 14);
  addBumper(MARBLE_WORLD_WIDTH - 205, 1905, 14);
  addBumper(MARBLE_WORLD_WIDTH / 2, 1962, 13);

  // Steep final funnel (angle 0.50 rad, sealed inside outer walls, 172px jam-free throat)
  addRect('ramp', 104, 2048, 205, 14, 0.5, 0.12);
  addRect('ramp', MARBLE_WORLD_WIDTH - 104, 2048, 205, 14, -0.5, 0.12);

  // Build marble pool and deterministic Fisher-Yates shuffle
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
  const trackers = new Map<number, MarbleProgressTracker>();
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
    const y = 36 + row * 26 + jitterY;

    const body = Bodies.circle(x, y, MARBLE_RADIUS, {
      id: allocId(),
      restitution: 0.6,
      friction: 0.008,
      frictionAir: 0.011,
      density: 0.002,
      label: `marble:${participant.id}`,
    });
    Body.setVelocity(body, {
      x: (rng() - 0.5) * 1.9,
      y: 0.35 + rng() * 0.55,
    });
    Composite.add(engine.world, body);
    marbles.push({
      marbleIndex: idx,
      participant,
      body,
      finishedAtStep: null,
    });
    trackers.set(idx, {
      lowSpeedSteps: 0,
      stallCount: 0,
      maxY: y,
      lastMaxYStep: 0,
    });
  });

  let stepCollisions = 0;
  const onCollision = () => {
    stepCollisions += 1;
  };
  Events.on(engine, 'collisionStart', onCollision);

  let stepCount = 0;
  let lastStepFinishes = 0;
  let soloFinaleSteps = 0;
  let winnerId: string | null = null;

  const getActiveMarbles = (): MarbleEntity[] =>
    marbles.filter((m) => m.finishedAtStep === null);

  const getFinishedCount = (): number =>
    marbles.reduce((acc, m) => (m.finishedAtStep !== null ? acc + 1 : acc), 0);

  const getEndangeredParticipantId = (): string | null => {
    if (winnerId) {
      return winnerId;
    }
    const active = getActiveMarbles();
    if (active.length === 0) {
      return null;
    }
    let straggler = active[0]!;
    for (const m of active) {
      if (m.body.position.y < straggler.body.position.y) {
        straggler = m;
      }
    }
    return straggler.participant.id;
  };

  const isSoloStragglerFinale = (): boolean => {
    const active = getActiveMarbles();
    if (active.length === 0 || getFinishedCount() === 0) {
      return false;
    }
    const uniqueIds = new Set(active.map((m) => m.participant.id));
    return uniqueIds.size === 1;
  };

  const isPhotoFinishZone = (): boolean => {
    const active = getActiveMarbles();
    if (active.length < 2) {
      return false;
    }
    const uniqueIds = new Set(active.map((m) => m.participant.id));
    if (uniqueIds.size !== 2) {
      return false;
    }
    return active.every((m) => m.body.position.y >= MARBLE_FINISH_Y - 260);
  };

  const step = (): string | null => {
    if (winnerId) {
      return winnerId;
    }
    stepCollisions = 0;
    lastStepFinishes = 0;
    stepCount += 1;

    // Deterministically rotate kinematic windmills
    for (const sp of spinners) {
      Body.setAngle(sp.body, sp.body.angle + sp.angularSpeed);
      Body.setAngularVelocity(sp.body, sp.angularSpeed);
    }

    // Deterministically slide & tilt moving horizontal gates so marbles never surf flat tops
    for (const gate of gates) {
      const wave = Math.sin(stepCount * gate.freq + gate.phase);
      const nextX = gate.centerX + wave * gate.amplitude;
      const vx = nextX - gate.body.position.x;
      Body.setPosition(gate.body, { x: nextX, y: gate.y });
      Body.setVelocity(gate.body, { x: vx, y: 0 });
      Body.setAngle(gate.body, ( wave >= 0 ? 1 : -1 ) * 0.16 + wave * 0.12);
    }

    const currentActive = getActiveMarbles();

    // Anti-stall rescue when a marble loses kinetic energy OR gets juggled without downward progress
    for (const marble of currentActive) {
      const tracker = trackers.get(marble.marbleIndex)!;
      if (marble.body.position.y >= tracker.maxY + 28) {
        tracker.maxY = marble.body.position.y;
        tracker.lastMaxYStep = stepCount;
      }

      const vx = marble.body.velocity.x;
      const vy = marble.body.velocity.y;
      const speed = Math.hypot(vx, vy);

      if (stepCount > 20 && speed < 0.35) {
        tracker.lowSpeedSteps += 1;
      } else {
        tracker.lowSpeedSteps = 0;
      }

      const isJuggledTooLong = stepCount - tracker.lastMaxYStep >= 135;

      if (
        (tracker.lowSpeedSteps >= 18 || isJuggledTooLong) &&
        marble.body.position.y < MARBLE_FINISH_Y
      ) {
        tracker.stallCount += 1;
        tracker.lowSpeedSteps = 0;
        if (isJuggledTooLong) {
          tracker.lastMaxYStep = stepCount;
        }
        const towardCenter =
          marble.body.position.x < MARBLE_WORLD_WIDTH / 2 ? 1 : -1;
        const flip = tracker.stallCount % 2 === 0 ? -1 : 1;
        const inFunnelZone = marble.body.position.y > 1780;
        const pushDir =
          inFunnelZone ||
          Math.abs(marble.body.position.x - MARBLE_WORLD_WIDTH / 2) > 115
            ? towardCenter
            : towardCenter * flip;
        Body.setVelocity(marble.body, {
          x: pushDir * (2.1 + rng() * 1.1),
          y:
            inFunnelZone || isJuggledTooLong
              ? 2.2 + rng() * 0.8
              : -1.15 - rng() * 0.6,
        });
      }
    }

    Engine.update(engine, MARBLE_FIXED_DT_MS);

    // Eliminate marbles crossing finishY on this tick
    const newlyCrossed: MarbleEntity[] = [];
    for (const marble of currentActive) {
      if (marble.body.position.y >= MARBLE_FINISH_Y) {
        newlyCrossed.push(marble);
      }
    }

    if (newlyCrossed.length > 0) {
      // Deepest past finishY crossed earliest; shallowest crossed very last
      newlyCrossed.sort((a, b) => b.body.position.y - a.body.position.y);
      for (const marble of newlyCrossed) {
        marble.finishedAtStep = stepCount;
        Composite.remove(engine.world, marble.body);
      }
      lastStepFinishes = newlyCrossed.length;
    }

    const remaining = getActiveMarbles();

    if (remaining.length === 0 && newlyCrossed.length > 0) {
      // Very last marble to cross the line loses the race -> leads Daily!
      const lastMarble = newlyCrossed[newlyCrossed.length - 1]!;
      winnerId = lastMarble.participant.id;
      return winnerId;
    }

    const remainingUnique = new Set(remaining.map((m) => m.participant.id));
    if (getFinishedCount() > 0 && remainingUnique.size === 1) {
      soloFinaleSteps += 1;
      if (soloFinaleSteps >= SOLO_STRAGGLER_GRACE_STEPS) {
        winnerId = [...remainingUnique][0]!;
        return winnerId;
      }
    }

    if (!winnerId && stepCount >= MARBLE_MAX_STEPS && remaining.length > 0) {
      // Fallback: marble furthest behind (smallest Y) loses the race
      let straggler = remaining[0]!;
      for (const marble of remaining) {
        if (marble.body.position.y < straggler.body.position.y) {
          straggler = marble;
        }
      }
      winnerId = straggler.participant.id;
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
    getLastStepFinishes: () => lastStepFinishes,
    getActiveMarbles,
    getFinishedCount,
    getEndangeredParticipantId,
    isPhotoFinishZone,
    isSoloStragglerFinale,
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
