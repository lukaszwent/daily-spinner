import { AlertTriangle, Check, Flame, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import {
  allocateMarblesByWeight,
  createMarbleRaceWorld,
  MARBLE_FIXED_DT_MS,
  MARBLE_RADIUS,
  MARBLE_WORLD_HEIGHT,
  MARBLE_WORLD_WIDTH,
  type MarbleRaceWorld,
} from '../../domain/marbles';
import { useI18n } from '../../i18n/I18nContext';
import type { Participant, SpinState } from '../../types/room';

interface MarbleRaceCanvasProps {
  participants: Record<string, Participant>;
  decayFactor: number;
  activeSpin: SpinState | null;
  onSpinComplete: (spin: SpinState) => void;
  fullscreen?: boolean;
}

const VIEWPORT_WIDTH = 560;
const VIEWPORT_HEIGHT = 500;
const TRAIL_LENGTH = 7;

interface TrailPoint {
  x: number;
  y: number;
}

interface EscapeBurst {
  x: number;
  y: number;
  color: string;
  age: number;
}

interface LiveHudSnapshot {
  spinId: string | null;
  activeCounts: Record<string, number>;
  totalActive: number;
  endangeredId: string | null;
  photoFinish: boolean;
  soloFinale: boolean;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function get2dContext(
  canvas: HTMLCanvasElement | null,
): CanvasRenderingContext2D | null {
  if (!canvas) {
    return null;
  }
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

interface DrawFrameOptions {
  canvas: HTMLCanvasElement;
  world: MarbleRaceWorld;
  cameraCenterY: number;
  highRes: boolean;
  finishLabel: string;
  dangerTag: string;
  winningParticipantId: string | null;
  endangeredParticipantId: string | null;
  trails: Map<number, TrailPoint[]>;
  bursts: EscapeBurst[];
  pulsePhase: number;
}

function drawWorldFrame({
  canvas,
  world,
  cameraCenterY,
  highRes,
  finishLabel,
  dangerTag,
  winningParticipantId,
  endangeredParticipantId,
  trails,
  bursts,
  pulsePhase,
}: DrawFrameOptions) {
  const ctx = get2dContext(canvas);
  if (!ctx) {
    return;
  }

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  // Render at higher internal pixel density in fullscreen without cropping the left/right track walls
  const renderScale = Math.min(3, dpr * (highRes ? 1.75 : 1.15));
  const targetW = Math.round(VIEWPORT_WIDTH * renderScale);
  const targetH = Math.round(VIEWPORT_HEIGHT * renderScale);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(renderScale, renderScale);
  ctx.clearRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

  // Viewport background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, VIEWPORT_HEIGHT);
  bg.addColorStop(0, 'rgba(6, 16, 30, 0.96)');
  bg.addColorStop(1, 'rgba(11, 42, 74, 0.96)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

  const visibleWorldH = VIEWPORT_HEIGHT;
  const minCamY = visibleWorldH / 2 - 20;
  const maxCamY = MARBLE_WORLD_HEIGHT - visibleWorldH / 2 + 20;
  const clampedCamY = Math.min(
    Math.max(cameraCenterY, minCamY),
    Math.max(minCamY, maxCamY),
  );

  // World-space camera transform (full 100% track width always visible)
  ctx.save();
  ctx.translate(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2);
  ctx.translate(-MARBLE_WORLD_WIDTH / 2, -clampedCamY);

  // Subtle horizontal depth lines & stage markers so camera movement reads clearly
  ctx.lineWidth = 1;
  for (let y = 100; y < MARBLE_WORLD_HEIGHT; y += 140) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.06)';
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(MARBLE_WORLD_WIDTH - 24, y);
    ctx.stroke();
  }

  const stageMarkers = [
    { y: 125, label: '01 · PLINKO' },
    { y: 515, label: '02 · MŁYNKI' },
    { y: 915, label: '03 · ZAPORY' },
    { y: 1340, label: '04 · PINBALL' },
    { y: 1805, label: '05 · FINAŁ' },
  ];
  ctx.font = '700 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(125, 211, 252, 0.25)';
  for (const marker of stageMarkers) {
    ctx.fillText(marker.label, 34, marker.y);
  }

  // Safe Zone / Finish line checkerboard
  const squareSize = 14;
  for (let x = 24; x < MARBLE_WORLD_WIDTH - 24; x += squareSize) {
    const isLight = Math.floor(x / squareSize) % 2 === 0;
    ctx.fillStyle = isLight
      ? 'rgba(52, 211, 153, 0.65)'
      : 'rgba(8, 20, 36, 0.85)';
    ctx.fillRect(x, world.finishY, squareSize, 12);
  }
  const finishGlow = ctx.createLinearGradient(
    0,
    world.finishY,
    0,
    world.finishY + 65,
  );
  finishGlow.addColorStop(0, 'rgba(52, 211, 153, 0.24)');
  finishGlow.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = finishGlow;
  ctx.fillRect(24, world.finishY + 12, MARBLE_WORLD_WIDTH - 48, 55);

  ctx.font = '800 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#34D399';
  ctx.textAlign = 'center';
  ctx.fillText(finishLabel, MARBLE_WORLD_WIDTH / 2, world.finishY - 8);

  // Escape bursts at finish line
  for (const burst of bursts) {
    const alpha = Math.max(0, 1 - burst.age / 22);
    const radius = MARBLE_RADIUS + burst.age * 1.45;
    ctx.save();
    ctx.strokeStyle = burst.color;
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Draw obstacles
  for (const obs of world.obstacles) {
    const { x, y } = obs.body.position;
    if (obs.kind === 'peg') {
      const r = obs.radius ?? 7;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#7DD3FC';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.stroke();
    } else if (obs.kind === 'bumper') {
      const r = obs.radius ?? 16;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 113, 133, 0.22)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FB7185';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FDE047';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#FFF1F2';
      ctx.fill();
      ctx.restore();
    } else if (obs.kind === 'wall') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(obs.body.angle);
      ctx.fillStyle = 'rgba(18, 62, 120, 0.72)';
      ctx.fillRect(
        -(obs.width ?? 24) / 2,
        -(obs.height ?? 100) / 2,
        obs.width ?? 24,
        obs.height ?? 100,
      );
      ctx.restore();
    } else if (obs.kind === 'gate') {
      const w = obs.width ?? 140;
      const h = obs.height ?? 14;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(obs.body.angle);
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();

      // Center indicator dot on moving gate
      ctx.fillStyle = '#081424';
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const w = obs.width ?? 80;
      const h = obs.height ?? 12;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(obs.body.angle);
      ctx.fillStyle =
        obs.kind === 'spinner' ? '#38BDF8' : 'rgba(125, 211, 252, 0.36)';
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 5);
      ctx.fill();
      ctx.stroke();

      if (obs.kind === 'spinner') {
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  const activeMarbles = world.getActiveMarbles();

  // Identify exact highest (last-place) marble to highlight
  let stragglerMarbleIndex: number | null = null;
  let minActiveY = Infinity;
  for (const m of activeMarbles) {
    if (m.body.position.y < minActiveY) {
      minActiveY = m.body.position.y;
      stragglerMarbleIndex = m.marbleIndex;
    }
  }

  // Draw motion trails
  for (const marble of activeMarbles) {
    const pts = trails.get(marble.marbleIndex);
    if (!pts || pts.length < 2) {
      continue;
    }
    for (let i = 0; i < pts.length - 1; i += 1) {
      const pt = pts[i]!;
      const ratio = (i + 1) / pts.length;
      ctx.save();
      ctx.globalAlpha = ratio * 0.28;
      ctx.fillStyle = marble.participant.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, MARBLE_RADIUS * ratio * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Draw active marbles
  const pulse = 0.5 + 0.5 * Math.sin(pulsePhase);
  for (const marble of activeMarbles) {
    const { x, y } = marble.body.position;
    const isStraggler = marble.marbleIndex === stragglerMarbleIndex;
    const isLoserSelected = winningParticipantId === marble.participant.id;

    ctx.save();
    if (isStraggler || isLoserSelected) {
      ctx.beginPath();
      ctx.arc(x, y, MARBLE_RADIUS + 5 + pulse * 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.shadowColor = '#FB7185';
      ctx.shadowBlur = 16;
    }

    ctx.beginPath();
    ctx.arc(x, y, MARBLE_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = marble.participant.color;
    ctx.fill();
    ctx.lineWidth = isStraggler || isLoserSelected ? 2.6 : 1.75;
    ctx.strokeStyle = isStraggler ? '#FECDD3' : '#F8FAFC';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x - 3.5, y - 3.5, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.fill();
    ctx.restore();
  }

  // Draw name labels & straggler danger badge
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const marble of activeMarbles) {
    const { x, y } = marble.body.position;
    const isStraggler =
      marble.marbleIndex === stragglerMarbleIndex &&
      endangeredParticipantId !== null;
    const labelY = y - MARBLE_RADIUS - 11;
    const rawName = marble.participant.name;
    const shortName = rawName.length > 10 ? `${rawName.slice(0, 9)}…` : rawName;
    const label = isStraggler ? `⚠ ${shortName}` : shortName;

    ctx.font = '700 10px Inter, system-ui, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const pillW = textWidth + 11;
    const pillH = 15;

    ctx.fillStyle = isStraggler
      ? 'rgba(136, 19, 55, 0.92)'
      : 'rgba(8, 20, 36, 0.86)';
    ctx.strokeStyle = isStraggler
      ? 'rgba(251, 113, 133, 0.9)'
      : 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = isStraggler ? 1.4 : 1;
    ctx.beginPath();
    ctx.roundRect(x - pillW / 2, labelY - pillH / 2, pillW, pillH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isStraggler ? '#FFE4E6' : '#F8FAFC';
    ctx.fillText(label, x, labelY + 0.5);

    if (isStraggler && dangerTag) {
      const tagY = labelY - 14;
      ctx.font = '800 8px Inter, system-ui, sans-serif';
      const tagW = ctx.measureText(dangerTag).width + 8;
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.roundRect(x - tagW / 2, tagY - 5.5, tagW, 11, 4);
      ctx.fill();
      ctx.fillStyle = '#081424';
      ctx.fillText(dangerTag, x, tagY);
    }
  }

  ctx.restore();

  // Screen-space vertical Minimap on right edge
  const mapX = VIEWPORT_WIDTH - 19;
  const mapY = 16;
  const mapW = 10;
  const mapH = VIEWPORT_HEIGHT - 32;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 20, 36, 0.82)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mapX, mapY, mapW, mapH, 5);
  ctx.fill();
  ctx.stroke();

  // Finish marker on minimap
  const finishRatio = world.finishY / MARBLE_WORLD_HEIGHT;
  const finishMapY = mapY + finishRatio * mapH;
  ctx.fillStyle = '#34D399';
  ctx.fillRect(mapX + 1, finishMapY, mapW - 2, 2.5);

  // Camera window indicator on minimap
  const viewTopRatio = Math.max(
    0,
    (clampedCamY - visibleWorldH / 2) / MARBLE_WORLD_HEIGHT,
  );
  const viewHeightRatio = Math.min(
    1 - viewTopRatio,
    visibleWorldH / MARBLE_WORLD_HEIGHT,
  );
  ctx.fillStyle = 'rgba(125, 211, 252, 0.18)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(
    mapX - 1,
    mapY + viewTopRatio * mapH,
    mapW + 2,
    Math.max(12, viewHeightRatio * mapH),
    3,
  );
  ctx.fill();
  ctx.stroke();

  // Active marble dots on minimap
  for (const marble of activeMarbles) {
    const my =
      mapY +
      Math.min(1, Math.max(0, marble.body.position.y / MARBLE_WORLD_HEIGHT)) *
        mapH;
    const isStraggler = marble.marbleIndex === stragglerMarbleIndex;
    ctx.beginPath();
    ctx.arc(mapX + mapW / 2, my, isStraggler ? 3.4 : 2.3, 0, Math.PI * 2);
    ctx.fillStyle = isStraggler ? '#FB7185' : marble.participant.color;
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

export function MarbleRaceCanvas({
  participants,
  decayFactor,
  activeSpin,
  onSpinComplete,
  fullscreen = false,
}: MarbleRaceCanvasProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onSpinComplete);
  const fullscreenRef = useRef(fullscreen);
  const [hud, setHud] = useState<LiveHudSnapshot | null>(null);

  useEffect(() => {
    onCompleteRef.current = onSpinComplete;
  }, [onSpinComplete]);

  useEffect(() => {
    fullscreenRef.current = fullscreen;
  }, [fullscreen]);

  const allocations = useMemo(
    () => allocateMarblesByWeight(participants, decayFactor),
    [decayFactor, participants],
  );

  // Idle preview frame
  useEffect(() => {
    if (activeSpin && activeSpin.mode === 'marbles') {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const previewWorld = createMarbleRaceWorld(participants, decayFactor, 2026);
    drawWorldFrame({
      canvas,
      world: previewWorld,
      cameraCenterY: VIEWPORT_HEIGHT / 2,
      highRes: fullscreen,
      finishLabel: t('marblesFinishLine'),
      dangerTag: '',
      winningParticipantId: null,
      endangeredParticipantId: null,
      trails: new Map(),
      bursts: [],
      pulsePhase: 0,
    });
    previewWorld.dispose();
  }, [activeSpin, decayFactor, fullscreen, participants, t]);

  // Live deterministic race loop
  useEffect(() => {
    if (!activeSpin || activeSpin.mode !== 'marbles') {
      return;
    }

    const canvas = canvasRef.current;
    const has2dContext = get2dContext(canvas) !== null;
    if (!canvas || !has2dContext || prefersReducedMotion()) {
      const timer = window.setTimeout(() => {
        onCompleteRef.current(activeSpin);
      }, 120);
      return () => window.clearTimeout(timer);
    }

    const world = createMarbleRaceWorld(
      participants,
      decayFactor,
      activeSpin.seed,
    );

    const trails = new Map<number, TrailPoint[]>();
    const bursts: EscapeBurst[] = [];
    let cameraCenterY = VIEWPORT_HEIGHT / 2;
    let rafId = 0;
    let finishTimer = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastSoundMs = 0;
    let lastHudUpdateMs = 0;
    let pulsePhase = 0;
    let finishedWinner: string | null = null;

    // Record pre-step positions so crossing marbles spawn bursts at finish line
    const lastPositions = new Map<number, { x: number; color: string }>();

    const pushHudSnapshot = (now: number, force = false) => {
      if (!force && now - lastHudUpdateMs < 110) {
        return;
      }
      lastHudUpdateMs = now;
      const active = world.getActiveMarbles();
      const counts: Record<string, number> = {};
      for (const m of active) {
        counts[m.participant.id] = (counts[m.participant.id] ?? 0) + 1;
      }
      setHud({
        spinId: activeSpin.spinId,
        activeCounts: counts,
        totalActive: active.length,
        endangeredId: world.getEndangeredParticipantId(),
        photoFinish: world.isPhotoFinishZone(),
        soloFinale: world.isSoloStragglerFinale(),
      });
    };

    pushHudSnapshot(performance.now(), true);

    const loop = (now: number) => {
      const rawDelta = Math.min(64, now - lastTime);
      lastTime = now;

      // Dynamic time-scale: dramatic slow-mo in 2-person photo-finish zone, brisk wrap-up when solo straggler remains
      let timeScale = 1;
      if (world.isPhotoFinishZone()) {
        timeScale = 0.45;
      } else if (world.isSoloStragglerFinale()) {
        timeScale = 1.65;
      }

      accumulator += rawDelta * timeScale;
      pulsePhase += rawDelta * 0.009;

      while (accumulator >= MARBLE_FIXED_DT_MS && !finishedWinner) {
        accumulator -= MARBLE_FIXED_DT_MS;

        lastPositions.clear();
        for (const m of world.getActiveMarbles()) {
          lastPositions.set(m.marbleIndex, {
            x: m.body.position.x,
            color: m.participant.color,
          });
        }

        finishedWinner = world.step();

        // Update trails for remaining active marbles
        for (const m of world.getActiveMarbles()) {
          const list = trails.get(m.marbleIndex) ?? [];
          list.push({ x: m.body.position.x, y: m.body.position.y });
          if (list.length > TRAIL_LENGTH) {
            list.shift();
          }
          trails.set(m.marbleIndex, list);
        }

        // Spawn bursts & play escape chime for marbles that just crossed finishY
        if (world.getLastStepFinishes() > 0) {
          soundEngine.playMarbleEscape();
          const stepNow = world.getStepCount();
          for (const m of world.marbles) {
            if (m.finishedAtStep === stepNow) {
              const prev = lastPositions.get(m.marbleIndex);
              trails.delete(m.marbleIndex);
              bursts.push({
                x: prev?.x ?? MARBLE_WORLD_WIDTH / 2,
                y: world.finishY,
                color: prev?.color ?? m.participant.color,
                age: 0,
              });
            }
          }
        }

        for (let i = bursts.length - 1; i >= 0; i -= 1) {
          const b = bursts[i]!;
          b.age += 1;
          if (b.age > 22) {
            bursts.splice(i, 1);
          }
        }

        const collisions = world.getLastStepCollisions();
        if (collisions > 0 && now - lastSoundMs > 75) {
          lastSoundMs = now;
          soundEngine.playMarbleClink(Math.min(1, collisions / 5));
        }
      }

      // Smoothly track the straggler pack (top-most active marbles) so the danger zone stays framed
      const active = world.getActiveMarbles();
      if (active.length > 0) {
        const sortedByY = [...active].sort(
          (a, b) => a.body.position.y - b.body.position.y,
        );
        const stragglerY = sortedByY[0]!.body.position.y;
        const packSample = sortedByY.slice(0, Math.min(3, sortedByY.length));
        const avgTopPackY =
          packSample.reduce((s, m) => s + m.body.position.y, 0) /
          packSample.length;
        const desiredCamY = stragglerY * 0.55 + avgTopPackY * 0.45 + 115;
        cameraCenterY += (desiredCamY - cameraCenterY) * 0.11;
      } else {
        cameraCenterY += (world.finishY - 80 - cameraCenterY) * 0.14;
      }

      drawWorldFrame({
        canvas,
        world,
        cameraCenterY,
        highRes: fullscreenRef.current,
        finishLabel: t('marblesFinishLine'),
        dangerTag: t('marblesDangerTag'),
        winningParticipantId: finishedWinner,
        endangeredParticipantId: world.getEndangeredParticipantId(),
        trails,
        bursts,
        pulsePhase,
      });

      pushHudSnapshot(now, Boolean(finishedWinner));

      if (!finishedWinner) {
        rafId = window.requestAnimationFrame(loop);
      } else {
        finishTimer = window.setTimeout(() => {
          onCompleteRef.current(activeSpin);
        }, 560);
      }
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (finishTimer) {
        window.clearTimeout(finishTimer);
      }
      world.dispose();
    };
  }, [activeSpin, decayFactor, participants, t]);

  const totalMarbles = allocations.reduce((sum, a) => sum + a.count, 0);
  const isLiveRace =
    activeSpin?.mode === 'marbles' && hud?.spinId === activeSpin.spinId;
  const endangeredParticipant =
    isLiveRace && hud.endangeredId
      ? (participants[hud.endangeredId] ?? null)
      : null;

  return (
    <div
      data-testid="marbles-visualization"
      className={`flex w-full flex-col items-center justify-center ${
        fullscreen ? 'h-full min-h-0 gap-2' : 'gap-3'
      }`}
    >
      {/* Rule & Live Danger HUD */}
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FB7185]/35 bg-[#FB7185]/12 px-3 py-1 font-semibold text-[#FECDD3]">
          <AlertTriangle className="h-3.5 w-3.5 text-[#FB7185]" aria-hidden="true" />
          <span>{t('marblesRuleHint')}</span>
        </span>

        {isLiveRace && endangeredParticipant && (
          <span className="inline-flex animate-pulse items-center gap-1.5 rounded-full border border-[#FB7185]/55 bg-[#881337]/70 px-3 py-1 font-bold text-[#FFE4E6]">
            <span>{t('marblesEndangeredLabel')}:</span>
            <span
              className="h-2.5 w-2.5 rounded-full border border-white"
              style={{ backgroundColor: endangeredParticipant.color }}
            />
            <span>{endangeredParticipant.name}</span>
          </span>
        )}

        {isLiveRace && hud.photoFinish && (
          <span className="inline-flex animate-bounce items-center gap-1 rounded-full border border-[#FBBF24]/65 bg-[#F59E0B]/25 px-3 py-1 font-extrabold tracking-wide text-[#FDE68A]">
            <Flame className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
            <span>{t('marblesPhotoFinish')}</span>
          </span>
        )}

        {isLiveRace && !hud.photoFinish && hud.soloFinale && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#FB7185]/65 bg-[#FB7185]/25 px-3 py-1 font-extrabold tracking-wide text-[#FFE4E6]">
            <span>{t('marblesLastOnTrack')}</span>
          </span>
        )}
      </div>

      {allocations.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-1.5 text-xs text-[#CBD5E1]">
          <span className="font-semibold text-[#7DD3FC]">
            {t('marblesCountInfo')} (
            {isLiveRace ? `${hud.totalActive}/${totalMarbles}` : totalMarbles}):
          </span>
          {allocations.map(({ participant, count }) => {
            const remaining = isLiveRace
              ? (hud.activeCounts[participant.id] ?? 0)
              : count;
            const isSafe = isLiveRace && remaining === 0;
            const isEndangered =
              isLiveRace && hud.endangeredId === participant.id;

            return (
              <span
                key={participant.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-all ${
                  isSafe
                    ? 'border-[#34D399]/45 bg-[#064E3B]/55 text-[#A7F3D0] opacity-80'
                    : isEndangered
                      ? 'border-[#FB7185]/70 bg-[#881337]/55 font-bold text-[#FFE4E6]'
                      : 'border-white/15 bg-[#081424]/65 text-[#F8FAFC]'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-white"
                  style={{ backgroundColor: participant.color }}
                />
                <span>
                  {participant.name}{' '}
                  {isLiveRace ? `${remaining}/${count}` : `×${count}`}
                </span>
                {isSafe && (
                  <Check
                    className="h-3 w-3 text-[#34D399]"
                    aria-label={t('marblesSafeBadge')}
                  />
                )}
              </span>
            );
          })}
          {isLiveRace && (
            <span className="sr-only" aria-live="polite">
              <ShieldCheck className="inline h-3 w-3" />
            </span>
          )}
        </div>
      )}

      <div
        className={`flex w-full items-center justify-center ${
          fullscreen ? 'min-h-0 flex-1' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          className={`rounded-2xl border border-[#7DD3FC]/35 shadow-2xl select-none ${
            fullscreen
              ? 'h-full max-h-full w-auto max-w-full'
              : 'max-h-[480px] w-auto max-w-full'
          }`}
          style={{
            aspectRatio: `${VIEWPORT_WIDTH} / ${VIEWPORT_HEIGHT}`,
          }}
        />
      </div>
    </div>
  );
}
