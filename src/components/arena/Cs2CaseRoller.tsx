import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import {
  buildCs2CaseRoll,
  classifyCs2Rarity,
  CS2_RARITY_COLORS,
  evaluateCs2Ease,
  type Cs2Rarity,
  type Cs2Tile,
} from '../../domain/cs2';
import {
  calculateParticipantProbabilities,
  getSortedActiveParticipants,
} from '../../domain/weights';
import { useI18n } from '../../i18n/I18nContext';
import type { Participant, SpinState } from '../../types/room';

interface Cs2CaseRollerProps {
  participants: Record<string, Participant>;
  decayFactor: number;
  activeSpin: SpinState | null;
  onSpinComplete: (spin: SpinState) => void;
  fullscreen?: boolean;
}

const IDLE_TILE_INDEX = 2;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface SpinProgressState {
  spinId: string;
  /** Fractional tile position so resizing/toggling fullscreen keeps exact alignment with the reticle. */
  tilePosition: number;
  landedIndex: number | null;
}

export function Cs2CaseRoller({
  participants,
  decayFactor,
  activeSpin,
  onSpinComplete,
  fullscreen = false,
}: Cs2CaseRollerProps) {
  const { t } = useI18n();
  const [spinProgress, setSpinProgress] = useState<SpinProgressState | null>(
    null,
  );
  const onCompleteRef = useRef(onSpinComplete);

  useEffect(() => {
    onCompleteRef.current = onSpinComplete;
  }, [onSpinComplete]);

  // Native tile dimensions (no blurry CSS transform: scale() upscaling on fullscreen!)
  const tileWidthPx = fullscreen ? 204 : 132;
  const tileGapPx = fullscreen ? 16 : 10;
  const tileStridePx = tileWidthPx + tileGapPx;

  const rarityLabel = (rarity: Cs2Rarity): string => {
    switch (rarity) {
      case 'gold':
        return t('rarityGold');
      case 'red':
        return t('rarityRed');
      case 'pink':
        return t('rarityPink');
      case 'purple':
        return t('rarityPurple');
      case 'blue':
        return t('rarityBlue');
    }
  };

  const roll = useMemo(() => {
    const active = getSortedActiveParticipants(participants);
    if (active.length === 0) {
      return null;
    }

    if (activeSpin && activeSpin.mode === 'cs2') {
      return buildCs2CaseRoll({
        participants,
        decayFactor,
        winnerId: activeSpin.winnerId,
        seed: activeSpin.seed,
      });
    }

    const probs = calculateParticipantProbabilities(participants, decayFactor);
    const previewTiles: Cs2Tile[] = Array.from({ length: 24 }, (_, idx) => {
      const p = active[idx % active.length]!;
      const prob = probs[p.id]?.probability ?? 0;
      return {
        index: idx,
        participant: p,
        probability: prob,
        rarity: classifyCs2Rarity(prob),
      };
    });
    return {
      tiles: previewTiles,
      winnerIndex: 4,
      subTileOffset: 0,
      finishStyle: 'standard' as const,
      durationMs: 6800,
    };
  }, [activeSpin, decayFactor, participants]);

  useEffect(() => {
    if (!activeSpin || activeSpin.mode !== 'cs2' || !roll) {
      return;
    }

    const startPos = IDLE_TILE_INDEX;
    const targetPos = roll.winnerIndex + roll.subTileOffset;

    if (prefersReducedMotion()) {
      const timer = window.setTimeout(() => {
        setSpinProgress({
          spinId: activeSpin.spinId,
          tilePosition: targetPos,
          landedIndex: roll.winnerIndex,
        });
        onCompleteRef.current(activeSpin);
      }, 120);
      return () => window.clearTimeout(timer);
    }

    let rafId = 0;
    let finishTimer = 0;
    const startTime = performance.now();
    let lastTileIdx = Math.round(startPos);

    const frame = (now: number) => {
      const elapsed = now - startTime;
      const tNorm = Math.min(1, Math.max(0, elapsed / roll.durationMs));
      const eased = evaluateCs2Ease(tNorm, roll.finishStyle);
      const currentPos = startPos + (targetPos - startPos) * eased;

      const currentTileIdx = Math.round(currentPos);
      if (currentTileIdx !== lastTileIdx) {
        lastTileIdx = currentTileIdx;
        // Deeper, crisper tick as the tape creeps slowly across the final boundaries
        soundEngine.playTick(440 + (1 - tNorm) * 260);
      }

      if (tNorm < 1) {
        setSpinProgress({
          spinId: activeSpin.spinId,
          tilePosition: currentPos,
          landedIndex: null,
        });
        rafId = window.requestAnimationFrame(frame);
      } else {
        setSpinProgress({
          spinId: activeSpin.spinId,
          tilePosition: targetPos,
          landedIndex: roll.winnerIndex,
        });
        // Hold briefly on edge finishes so viewers savor the millimeter stop before the modal
        const holdMs = roll.finishStyle === 'standard' ? 220 : 540;
        finishTimer = window.setTimeout(() => {
          onCompleteRef.current(activeSpin);
        }, holdMs);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (finishTimer) {
        window.clearTimeout(finishTimer);
      }
    };
  }, [activeSpin, roll]);

  const isCurrentCs2Spin =
    activeSpin?.mode === 'cs2' && spinProgress?.spinId === activeSpin.spinId;
  const tilePosition = isCurrentCs2Spin
    ? spinProgress.tilePosition
    : IDLE_TILE_INDEX;
  const offsetPx = tilePosition * tileStridePx;
  const landedWinnerIndex = isCurrentCs2Spin ? spinProgress.landedIndex : null;

  return (
    <div
      data-testid="cs2-visualization"
      className={`flex w-full flex-col items-center justify-center ${
        fullscreen ? 'h-full min-h-0 py-2' : 'py-6'
      }`}
    >
      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-[#7DD3FC]/35 bg-[#081424]/90 shadow-2xl select-none transition-all duration-200 ${
          fullscreen ? 'max-w-[94vw] py-12 sm:py-16' : 'max-w-2xl py-7'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-20 w-24 bg-gradient-to-r from-[#081424] to-transparent sm:w-32"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-20 w-24 bg-gradient-to-l from-[#081424] to-transparent sm:w-32"
        />

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-1/2 z-30 -translate-x-1/2 bg-[#FB7185] shadow-[0_0_18px_#FB7185] ${
            fullscreen ? 'w-1' : 'w-0.5'
          }`}
        >
          <div
            className={`absolute -top-0.5 left-1/2 -translate-x-1/2 rotate-45 bg-[#FB7185] ${
              fullscreen ? 'h-4 w-4' : 'h-3.5 w-3.5'
            }`}
          />
          <div
            className={`absolute -bottom-0.5 left-1/2 -translate-x-1/2 rotate-45 bg-[#FB7185] ${
              fullscreen ? 'h-4 w-4' : 'h-3.5 w-3.5'
            }`}
          />
        </div>

        <div className={`relative w-full ${fullscreen ? 'h-64' : 'h-40'}`}>
          <div
            className="absolute top-0 left-1/2 flex items-center will-change-transform"
            style={{
              gap: `${tileGapPx}px`,
              transform: `translate3d(${-(offsetPx + tileWidthPx / 2)}px, 0, 0)`,
            }}
          >
            {(roll?.tiles ?? []).map((tile) => {
              const rarityHex = CS2_RARITY_COLORS[tile.rarity];
              const isLanded = landedWinnerIndex === tile.index;
              const initials = tile.participant.name
                .slice(0, 2)
                .toUpperCase();

              return (
                <div
                  key={tile.index}
                  style={{
                    width: `${tileWidthPx}px`,
                    borderColor: isLanded
                      ? '#34D399'
                      : 'rgba(255, 255, 255, 0.18)',
                    background: `linear-gradient(180deg, rgba(11, 42, 74, 0.9) 0%, ${rarityHex}33 100%)`,
                  }}
                  className={`relative flex shrink-0 flex-col items-center justify-between overflow-hidden rounded-xl border transition-transform ${
                    fullscreen ? 'h-64 p-5' : 'h-40 p-3'
                  } ${isLanded ? 'scale-[1.04] ring-2 ring-[#34D399]' : ''}`}
                >
                  <span
                    className={`self-end rounded bg-[#081424]/80 font-bold text-[#7DD3FC] ${
                      fullscreen
                        ? 'px-2.5 py-1 text-xs'
                        : 'px-1.5 py-0.5 text-[10px]'
                    }`}
                  >
                    {(tile.probability * 100).toFixed(1)}%
                  </span>

                  <div
                    className={`flex items-center justify-center rounded-full border-2 border-white font-extrabold text-[#081424] shadow-md ${
                      fullscreen ? 'h-20 w-20 text-2xl' : 'h-12 w-12 text-sm'
                    }`}
                    style={{ backgroundColor: tile.participant.color }}
                  >
                    {initials}
                  </div>

                  <div className="w-full text-center">
                    <p
                      className={`truncate font-bold text-[#F8FAFC] ${
                        fullscreen ? 'text-lg' : 'text-xs'
                      }`}
                    >
                      {tile.participant.name}
                    </p>
                    <p
                      className={`truncate font-semibold ${
                        fullscreen ? 'mt-0.5 text-xs' : 'text-[10px]'
                      }`}
                      style={{ color: rarityHex }}
                    >
                      {rarityLabel(tile.rarity)}
                    </p>
                  </div>

                  <div
                    aria-hidden="true"
                    className={`absolute inset-x-0 bottom-0 ${
                      fullscreen ? 'h-2' : 'h-1.5'
                    }`}
                    style={{ backgroundColor: rarityHex }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
