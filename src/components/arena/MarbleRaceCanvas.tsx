import { useEffect, useMemo, useRef } from 'react';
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

function drawWorldFrame(
  canvas: HTMLCanvasElement,
  world: MarbleRaceWorld,
  finishLabel: string,
  winningParticipantId: string | null,
) {
  const ctx = get2dContext(canvas);
  if (!ctx) {
    return;
  }

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const targetW = MARBLE_WORLD_WIDTH * dpr;
  const targetH = MARBLE_WORLD_HEIGHT * dpr;
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, MARBLE_WORLD_WIDTH, MARBLE_WORLD_HEIGHT);

  const bg = ctx.createLinearGradient(0, 0, 0, MARBLE_WORLD_HEIGHT);
  bg.addColorStop(0, 'rgba(8, 20, 36, 0.85)');
  bg.addColorStop(1, 'rgba(11, 42, 74, 0.92)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, MARBLE_WORLD_WIDTH, MARBLE_WORLD_HEIGHT);

  const squareSize = 14;
  for (let x = 20; x < MARBLE_WORLD_WIDTH - 20; x += squareSize) {
    const isLight = Math.floor(x / squareSize) % 2 === 0;
    ctx.fillStyle = isLight
      ? 'rgba(52, 211, 153, 0.55)'
      : 'rgba(8, 20, 36, 0.75)';
    ctx.fillRect(x, world.finishY, squareSize, 10);
  }
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#34D399';
  ctx.textAlign = 'right';
  ctx.fillText(finishLabel, MARBLE_WORLD_WIDTH - 28, world.finishY - 6);

  for (const obs of world.obstacles) {
    const { x, y } = obs.body.position;
    if (obs.kind === 'peg') {
      const r = obs.radius ?? 7;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#7DD3FC';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
      ctx.stroke();
    } else if (obs.kind === 'wall') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(obs.body.angle);
      ctx.fillStyle = 'rgba(18, 62, 120, 0.65)';
      ctx.fillRect(
        -(obs.width ?? 20) / 2,
        -(obs.height ?? 100) / 2,
        obs.width ?? 20,
        obs.height ?? 100,
      );
      ctx.restore();
    } else {
      const w = obs.width ?? 80;
      const h = obs.height ?? 12;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(obs.body.angle);
      ctx.fillStyle =
        obs.kind === 'spinner' ? '#38BDF8' : 'rgba(125, 211, 252, 0.35)';
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const marble of world.marbles) {
    const { x, y } = marble.body.position;
    const isWinner = winningParticipantId === marble.participant.id;

    ctx.save();
    if (isWinner) {
      ctx.shadowColor = '#34D399';
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(x, y, MARBLE_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = marble.participant.color;
    ctx.fill();
    ctx.lineWidth = isWinner ? 2.5 : 1.75;
    ctx.strokeStyle = '#F8FAFC';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x - 3.5, y - 3.5, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fill();
    ctx.restore();
  }

  ctx.font = '700 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const marble of world.marbles) {
    const { x, y } = marble.body.position;
    const labelY = y - MARBLE_RADIUS - 10;
    const rawName = marble.participant.name;
    const label = rawName.length > 10 ? `${rawName.slice(0, 9)}…` : rawName;
    const textWidth = ctx.measureText(label).width;
    const pillW = textWidth + 10;
    const pillH = 15;

    ctx.fillStyle = 'rgba(8, 20, 36, 0.84)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - pillW / 2, labelY - pillH / 2, pillW, pillH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(label, x, labelY + 0.5);
  }

  ctx.restore();
}

export function MarbleRaceCanvas({
  participants,
  decayFactor,
  activeSpin,
  onSpinComplete,
}: MarbleRaceCanvasProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onSpinComplete);

  useEffect(() => {
    onCompleteRef.current = onSpinComplete;
  }, [onSpinComplete]);

  const allocations = useMemo(
    () => allocateMarblesByWeight(participants, decayFactor),
    [decayFactor, participants],
  );

  useEffect(() => {
    if (activeSpin && activeSpin.mode === 'marbles') {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const previewWorld = createMarbleRaceWorld(participants, decayFactor, 2026);
    drawWorldFrame(canvas, previewWorld, t('marblesFinishLine'), null);
    previewWorld.dispose();
  }, [activeSpin, decayFactor, participants, t]);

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

    let rafId = 0;
    let finishTimer = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastSoundMs = 0;
    let finishedWinner: string | null = null;

    const loop = (now: number) => {
      const frameDelta = Math.min(64, now - lastTime);
      lastTime = now;
      accumulator += frameDelta;

      while (accumulator >= MARBLE_FIXED_DT_MS && !finishedWinner) {
        accumulator -= MARBLE_FIXED_DT_MS;
        finishedWinner = world.step();

        const collisions = world.getLastStepCollisions();
        if (collisions > 0 && now - lastSoundMs > 75) {
          lastSoundMs = now;
          soundEngine.playMarbleClink(Math.min(1, collisions / 5));
        }
      }

      drawWorldFrame(canvas, world, t('marblesFinishLine'), finishedWinner);

      if (!finishedWinner) {
        rafId = window.requestAnimationFrame(loop);
      } else {
        finishTimer = window.setTimeout(() => {
          onCompleteRef.current(activeSpin);
        }, 420);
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

  return (
    <div
      data-testid="marbles-visualization"
      className="flex w-full flex-col items-center gap-3"
    >
      {allocations.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-[#CBD5E1]">
          <span className="font-semibold text-[#7DD3FC]">
            {t('marblesCountInfo')} ({totalMarbles}):
          </span>
          {allocations.map(({ participant, count }) => (
            <span
              key={participant.id}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#081424]/60 px-2 py-0.5 text-[11px] text-[#F8FAFC]"
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-white"
                style={{ backgroundColor: participant.color }}
              />
              <span>
                {participant.name} ×{count}
              </span>
            </span>
          ))}
        </div>
      )}

      <canvas
        ref={canvasRef}
        className="max-h-[440px] w-auto max-w-full rounded-2xl border border-[#7DD3FC]/30 shadow-2xl select-none"
        style={{
          aspectRatio: `${MARBLE_WORLD_WIDTH} / ${MARBLE_WORLD_HEIGHT}`,
        }}
      />
    </div>
  );
}
