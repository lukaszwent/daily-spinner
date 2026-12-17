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

const TILE_WIDTH_PX = 132;
const TILE_GAP_PX = 10;
const TILE_STRIDE_PX = TILE_WIDTH_PX + TILE_GAP_PX;
const IDLE_OFFSET_PX = 2 * TILE_STRIDE_PX;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface SpinProgressState {
  spinId: string;
  offsetPx: number;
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

    const startOffset = IDLE_OFFSET_PX;
    const targetOffset =
      (roll.winnerIndex + roll.subTileOffset) * TILE_STRIDE_PX;

    if (prefersReducedMotion()) {
      const timer = window.setTimeout(() => {
        setSpinProgress({
          spinId: activeSpin.spinId,
          offsetPx: targetOffset,
          landedIndex: roll.winnerIndex,
        });
        onCompleteRef.current(activeSpin);
      }, 120);
      return () => window.clearTimeout(timer);
    }

    let rafId = 0;
    let finishTimer = 0;
    const startTime = performance.now();
    let lastTileIdx = Math.round(startOffset / TILE_STRIDE_PX);

    const frame = (now: number) => {
      const elapsed = now - startTime;
      const tNorm = Math.min(1, Math.max(0, elapsed / roll.durationMs));
      const eased = evaluateCs2Ease(tNorm, roll.finishStyle);
      const currentPx = startOffset + (targetOffset - startOffset) * eased;

      const currentTileIdx = Math.round(currentPx / TILE_STRIDE_PX);
      if (currentTileIdx !== lastTileIdx) {
        lastTileIdx = currentTileIdx;
        // Deeper, crisper tick as the tape creeps slowly across the final boundaries
        soundEngine.playTick(440 + (1 - tNorm) * 260);
      }

      if (tNorm < 1) {
        setSpinProgress({
          spinId: activeSpin.spinId,
          offsetPx: currentPx,
          landedIndex: null,
        });
        rafId = window.requestAnimationFrame(frame);
      } else {
        setSpinProgress({
          spinId: activeSpin.spinId,
          offsetPx: targetOffset,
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
  const offsetPx = isCurrentCs2Spin ? spinProgress.offsetPx : IDLE_OFFSET_PX;
  const landedWinnerIndex = isCurrentCs2Spin ? spinProgress.landedIndex : null;

  return (
    <div
      data-testid="cs2-visualization"
      className="flex w-full flex-col items-center justify-center py-6"
    >
      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-[#7DD3FC]/30 bg-[#081424]/85 shadow-2xl select-none transition-all duration-200 ${
          fullscreen ? 'max-w-6xl py-16 sm:py-24' : 'max-w-2xl py-7'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-20 w-24 bg-gradient-to-r from-[#081424] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-20 w-24 bg-gradient-to-l from-[#081424] to-transparent"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-0.5 -translate-x-1/2 bg-[#FB7185] shadow-[0_0_16px_#FB7185]"
        >
          <div className="absolute -top-0.5 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 bg-[#FB7185]" />
          <div className="absolute -bottom-0.5 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 bg-[#FB7185]" />
        </div>

        <div
          className={`relative h-40 w-full origin-center transition-transform duration-200 ${
            fullscreen ? 'scale-125 sm:scale-150' : 'scale-100'
          }`}
        >
          <div
            className="absolute top-0 left-1/2 flex items-center will-change-transform"
            style={{
              gap: `${TILE_GAP_PX}px`,
              transform: `translate3d(${-(offsetPx + TILE_WIDTH_PX / 2)}px, 0, 0)`,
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
                    width: `${TILE_WIDTH_PX}px`,
                    borderColor: isLanded
                      ? '#34D399'
                      : 'rgba(255, 255, 255, 0.14)',
                    background: `linear-gradient(180deg, rgba(11, 42, 74, 0.82) 0%, ${rarityHex}26 100%)`,
                  }}
                  className={`relative flex h-40 shrink-0 flex-col items-center justify-between overflow-hidden rounded-xl border p-3 transition-transform ${
                    isLanded ? 'scale-105 ring-2 ring-[#34D399]' : ''
                  }`}
                >
                  <span className="self-end rounded bg-[#081424]/70 px-1.5 py-0.5 text-[10px] font-bold text-[#7DD3FC]">
                    {(tile.probability * 100).toFixed(1)}%
                  </span>

                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white text-sm font-extrabold text-[#081424] shadow-md"
                    style={{ backgroundColor: tile.participant.color }}
                  >
                    {initials}
                  </div>

                  <div className="w-full text-center">
                    <p className="truncate text-xs font-bold text-[#F8FAFC]">
                      {tile.participant.name}
                    </p>
                    <p
                      className="truncate text-[10px] font-semibold"
                      style={{ color: rarityHex }}
                    >
                      {rarityLabel(tile.rarity)}
                    </p>
                  </div>

                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-1.5"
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
