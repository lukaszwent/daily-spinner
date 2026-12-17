import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import {
  buildWheelSlices,
  computeWheelTargetRotation,
  findSliceUnderPointer,
  WHEEL_POINTER_ANGLE_RAD,
} from '../../domain/wheel';
import type { Participant, SpinState } from '../../types/room';

interface WheelCanvasProps {
  participants: Record<string, Participant>;
  decayFactor: number;
  activeSpin: SpinState | null;
  onSpinComplete: (spin: SpinState) => void;
  fullscreen?: boolean;
}

const SPIN_DURATION_MS = 5200;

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

export function WheelCanvas({
  participants,
  decayFactor,
  activeSpin,
  onSpinComplete,
  fullscreen = false,
}: WheelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const pointerKickRef = useRef<number>(0);
  const onCompleteRef = useRef(onSpinComplete);

  useEffect(() => {
    onCompleteRef.current = onSpinComplete;
  }, [onSpinComplete]);

  const [renderTick, setRenderTick] = useState(0);

  const slices = useMemo(
    () => buildWheelSlices(participants, decayFactor),
    [decayFactor, participants],
  );

  useEffect(() => {
    const ctx = get2dContext(canvasRef.current);
    const canvas = canvasRef.current;
    if (!ctx || !canvas) {
      return;
    }

    const size = fullscreen ? 840 : 480;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const pixelScale = Math.min(3, dpr * (fullscreen ? 1.25 : 1));
    const targetW = Math.round(size * pixelScale);
    const targetH = Math.round(size * pixelScale);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(pixelScale, pixelScale);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2 + (fullscreen ? 14 : 9);
    const radius = fullscreen ? 360 : 204;

    const outerGlow = ctx.createRadialGradient(
      cx,
      cy,
      radius - 12,
      cx,
      cy,
      radius + 30,
    );
    outerGlow.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
    outerGlow.addColorStop(1, 'rgba(8, 20, 36, 0)');
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, radius + (fullscreen ? 10 : 8), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11, 42, 74, 0.9)';
    ctx.fill();
    ctx.lineWidth = fullscreen ? 3 : 2.5;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.stroke();

    if (slices.length === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 76, 129, 0.42)';
      ctx.fill();
    } else {
      const rot = rotationRef.current;

      for (const slice of slices) {
        const start = slice.startAngle + rot;
        const end = slice.endAngle + rot;

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, start, end);
        ctx.closePath();

        ctx.fillStyle = slice.participant.color;
        ctx.fill();

        const sliceGrad = ctx.createRadialGradient(
          cx,
          cy,
          fullscreen ? 34 : 24,
          cx,
          cy,
          radius,
        );
        sliceGrad.addColorStop(0, 'rgba(8, 20, 36, 0.28)');
        sliceGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.04)');
        sliceGrad.addColorStop(1, 'rgba(8, 20, 36, 0.22)');
        ctx.fillStyle = sliceGrad;
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.stroke();

        const minLabelAngle = fullscreen ? 0.085 : 0.14;
        if (slice.angleSpan >= minLabelAngle) {
          const mid = (start + end) / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(mid);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          const baseFont = fullscreen ? 20 : 14;
          const fontSize =
            slice.angleSpan < 0.16
              ? baseFont - 5
              : slice.angleSpan < 0.28
                ? baseFont - 2.5
                : baseFont;
          ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
          const maxChars = fullscreen ? 18 : 14;
          const label =
            slice.participant.name.length > maxChars
              ? `${slice.participant.name.slice(0, maxChars - 1)}…`
              : slice.participant.name;

          ctx.lineWidth = fullscreen ? 5.2 : 3.8;
          ctx.strokeStyle = 'rgba(4, 11, 22, 0.92)';
          ctx.strokeText(label, radius - (fullscreen ? 28 : 19), 0);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(label, radius - (fullscreen ? 28 : 19), 0);
          ctx.restore();
        }
      }

      const pegCount = Math.min(28, Math.max(8, slices.length * 2));
      for (let i = 0; i < pegCount; i += 1) {
        const angle = rot + (i / pegCount) * Math.PI * 2;
        const px = cx + Math.cos(angle) * (radius + 2.5);
        const py = cy + Math.sin(angle) * (radius + 2.5);
        ctx.beginPath();
        ctx.arc(px, py, fullscreen ? 3.8 : 3, 0, Math.PI * 2);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
      }
    }

    ctx.beginPath();
    ctx.arc(cx, cy, fullscreen ? 36 : 28, 0, Math.PI * 2);
    ctx.fillStyle = '#081424';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#7DD3FC';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, fullscreen ? 13 : 10, 0, Math.PI * 2);
    ctx.fillStyle = '#38BDF8';
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy - radius - (fullscreen ? 14 : 12));
    ctx.rotate(pointerKickRef.current);
    const pScale = fullscreen ? 1.25 : 1;
    ctx.scale(pScale, pScale);
    ctx.beginPath();
    ctx.moveTo(-13, -10);
    ctx.lineTo(13, -10);
    ctx.lineTo(0, 20);
    ctx.closePath();
    ctx.fillStyle = '#F8FAFC';
    ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2563EB';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [fullscreen, renderTick, slices]);

  useEffect(() => {
    if (!activeSpin || activeSpin.mode !== 'wheel' || slices.length === 0) {
      return;
    }

    const startRotation = rotationRef.current;
    let targetRotation = startRotation;
    try {
      targetRotation = computeWheelTargetRotation({
        slices,
        winnerId: activeSpin.winnerId,
        seed: activeSpin.seed,
        currentRotation: startRotation,
      });
    } catch {
      onCompleteRef.current(activeSpin);
      return;
    }

    const has2dContext = get2dContext(canvasRef.current) !== null;
    if (!has2dContext || prefersReducedMotion()) {
      rotationRef.current = targetRotation;
      const timer = window.setTimeout(() => {
        setRenderTick((v) => v + 1);
        onCompleteRef.current(activeSpin);
      }, 120);
      return () => window.clearTimeout(timer);
    }

    let rafId = 0;
    const startTime = performance.now();
    let lastSliceId =
      findSliceUnderPointer(slices, startRotation, WHEEL_POINTER_ANGLE_RAD)
        ?.participant.id ?? null;

    const frame = (now: number) => {
      const elapsed = now - startTime;
      const tNorm = Math.min(1, Math.max(0, elapsed / SPIN_DURATION_MS));
      const eased = 1 - Math.pow(1 - tNorm, 4.4);
      const currentRot =
        startRotation + (targetRotation - startRotation) * eased;

      rotationRef.current = currentRot;

      const currentSliceId =
        findSliceUnderPointer(slices, currentRot, WHEEL_POINTER_ANGLE_RAD)
          ?.participant.id ?? null;
      if (currentSliceId && currentSliceId !== lastSliceId) {
        lastSliceId = currentSliceId;
        pointerKickRef.current = -0.26 * (1 - tNorm * 0.65);
        soundEngine.playTick(560 + (1 - tNorm) * 180);
      } else {
        pointerKickRef.current *= 0.84;
      }

      setRenderTick((v) => v + 1);

      if (tNorm < 1) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        pointerKickRef.current = 0;
        setRenderTick((v) => v + 1);
        onCompleteRef.current(activeSpin);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeSpin, slices]);

  return (
    <div
      data-testid="wheel-visualization"
      className={`flex w-full flex-col items-center justify-center ${
        fullscreen ? 'h-full min-h-0' : ''
      }`}
    >
      <canvas
        ref={canvasRef}
        className={`aspect-square select-none ${
          fullscreen
            ? 'h-full max-h-full w-auto max-w-full'
            : 'w-full max-w-[390px]'
        }`}
      />
    </div>
  );
}
