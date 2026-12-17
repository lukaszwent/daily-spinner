import {
  AlertCircle,
  ArrowLeft,
  Disc3,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Cs2CaseRoller } from '../components/arena/Cs2CaseRoller';
import { MarbleRaceCanvas } from '../components/arena/MarbleRaceCanvas';
import { WheelCanvas } from '../components/arena/WheelCanvas';
import { WinnerModal } from '../components/arena/WinnerModal';
import { Header } from '../components/layout/Header';
import { ModeSwitcher } from '../components/layout/ModeSwitcher';
import { PinPromptModal } from '../components/modals/PinPromptModal';
import { RoomSettingsModal } from '../components/modals/RoomSettingsModal';
import { SidebarPanel } from '../components/sidebar/SidebarPanel';
import { getSortedActiveParticipants } from '../domain/weights';
import { useModeratorUnlock } from '../hooks/useModeratorUnlock';
import { useRecentRooms } from '../hooks/useRecentRooms';
import { useRoomSession } from '../hooks/useRoomSession';
import { useI18n } from '../i18n/I18nContext';
import type { RoomRepository } from '../repositories/RoomRepository';

interface RoomPageProps {
  repository: RoomRepository;
}

export function RoomPage({ repository }: RoomPageProps) {
  const { roomId = '' } = useParams<{ roomId: string }>();
  const { t } = useI18n();
  const { recordRoomVisit } = useRecentRooms();

  const {
    room,
    displayParticipants,
    displayHistory,
    isLoading,
    errorMessage,
    animatingSpin,
    winnerModalSpin,
    canUndo,
    closeWinnerModal,
    finishSpinAnimation,
    triggerSpin,
    undoLast,
    addParticipant,
    toggleParticipant,
    removeParticipant,
    setActiveMode,
    updateSettings,
  } = useRoomSession(roomId, repository);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [startingSpinBusy, setStartingSpinBusy] = useState(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const {
    isSessionUnlocked,
    isPromptOpen,
    guardAction,
    submitPin,
    closePrompt,
  } = useModeratorUnlock(
    roomId,
    room?.meta.isLocked ?? false,
    room?.meta.pinHash ?? null,
  );

  useEffect(() => {
    if (room && roomId) {
      recordRoomVisit(roomId, room.meta.teamName);
    }
  }, [recordRoomVisit, room, roomId]);

  const handleSafeAction = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setActionError(err.message);
      }
    }
  };

  const handleTriggerSpin = async () => {
    setStartingSpinBusy(true);
    try {
      await handleSafeAction(triggerSpin);
    } finally {
      setStartingSpinBusy(false);
    }
  };

  const handleUndo = async () => {
    setUndoBusy(true);
    try {
      await handleSafeAction(undoLast);
    } finally {
      setUndoBusy(false);
    }
  };

  useEffect(() => {
    if (!isFullscreen) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col gap-6 px-4 py-6 sm:px-6">
        <Header repositoryKind={repository.kind} />
        <div
          role="status"
          aria-live="polite"
          data-testid="room-loading-state"
          className="glass-panel mx-auto my-auto flex w-full max-w-md flex-col items-center gap-5 px-8 py-10 text-center"
        >
          <div className="relative flex h-16 w-16 items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-spin rounded-full border-2 border-[#7DD3FC]/20 border-t-[#38BDF8] border-r-[#2563EB]"
            />
            <span
              aria-hidden="true"
              className="absolute inset-2 animate-pulse rounded-full bg-[#38BDF8]/15"
            />
            <Disc3
              className="h-7 w-7 animate-spin text-[#7DD3FC]"
              style={{ animationDuration: '2.4s' }}
              aria-hidden="true"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-base font-bold text-[#F8FAFC]">
              {t('loadingRoom')}
            </p>
            <p className="text-xs text-[#CBD5E1]">{t('loadingRoomHint')}</p>
          </div>

          <div
            aria-hidden="true"
            className="flex w-full flex-col gap-2 pt-1"
          >
            <div className="skeleton-shimmer h-2.5 w-full rounded-full" />
            <div className="skeleton-shimmer mx-auto h-2.5 w-3/4 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex min-h-screen flex-col gap-6 px-4 py-6 sm:px-6">
        <Header repositoryKind={repository.kind} />
        <div className="glass-panel mx-auto my-auto flex max-w-md flex-col items-center gap-4 p-8 text-center">
          <AlertCircle
            className="h-10 w-10 text-[#FB7185]"
            aria-hidden="true"
          />
          <h2 className="text-xl font-bold text-[#F8FAFC]">
            {t('roomNotFoundTitle')}
          </h2>
          <p className="text-sm text-[#CBD5E1]">{t('roomNotFoundDesc')}</p>
          <Link
            to="/"
            className="btn-spin-primary mt-2 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('backToHome')}</span>
          </Link>
        </div>
      </div>
    );
  }

  const activeMode = animatingSpin?.mode ?? room.meta.activeMode;
  const isSpinning = animatingSpin !== null || startingSpinBusy;
  const activeParticipants = getSortedActiveParticipants(displayParticipants);
  const canSpin = !isSpinning && activeParticipants.length > 0;

  const modalWinner = winnerModalSpin
    ? (room.participants[winnerModalSpin.winnerId] ?? null)
    : null;

  return (
    <div className="flex min-h-screen flex-col gap-5 px-4 py-5 sm:px-6">
      <Header
        teamName={room.meta.teamName}
        repositoryKind={repository.kind}
        activeMode={activeMode}
        isSpinning={isSpinning}
        isLocked={room.meta.isLocked}
        isSessionUnlocked={isSessionUnlocked}
        onSelectMode={(mode) => void handleSafeAction(() => setActiveMode(mode))}
        onOpenSettings={() =>
          guardAction(() => {
            setSettingsOpen(true);
          })
        }
      />

      {(errorMessage || actionError) && (
        <div
          role="alert"
          className="mx-auto flex w-full max-w-7xl items-center gap-2 rounded-xl border border-[#FB7185]/45 bg-[#FB7185]/15 px-4 py-2.5 text-xs font-medium text-[#FECDD3] sm:text-sm"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError ?? errorMessage}</span>
        </div>
      )}

      {isFullscreen && (
        <div
          aria-hidden="true"
          onClick={() => setIsFullscreen(false)}
          className="fixed inset-0 z-30 bg-[#040B16]/85 backdrop-blur-md"
        />
      )}

      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-5 lg:grid-cols-[1fr_400px]">
        {/* Central Arena (elevates smoothly into a Fullscreen Modal without remounting animations) */}
        <section
          role={isFullscreen ? 'dialog' : undefined}
          aria-modal={isFullscreen ? true : undefined}
          aria-label={isFullscreen ? room.meta.teamName : undefined}
          data-testid={isFullscreen ? 'arena-fullscreen-modal' : 'arena-panel'}
          className={`flex flex-col items-center justify-between ${
            isFullscreen
              ? 'glass-modal fixed inset-2 z-[35] gap-3 overflow-hidden p-3 sm:inset-3 sm:p-4'
              : 'glass-panel gap-6 p-5 sm:p-7'
          }`}
        >
          <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-[#081424]/55 px-3 py-1 text-xs font-semibold text-[#7DD3FC]">
              {isSpinning && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 animate-ping rounded-full bg-[#38BDF8]"
                />
              )}
              <span>
                {t('modeLabel')}:{' '}
                {activeMode === 'wheel'
                  ? t('modeWheel')
                  : activeMode === 'cs2'
                    ? t('modeCs2')
                    : t('modeMarbles')}
              </span>
            </span>

            <div className="flex items-center gap-2">
              {isFullscreen && (
                <ModeSwitcher
                  activeMode={activeMode}
                  disabled={isSpinning}
                  onSelectMode={(mode) =>
                    void handleSafeAction(() => setActiveMode(mode))
                  }
                />
              )}

              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                aria-label={
                  isFullscreen ? t('closeFullscreen') : t('openFullscreen')
                }
                title={
                  isFullscreen ? t('closeFullscreen') : t('openFullscreen')
                }
                data-testid="arena-fullscreen-toggle"
                className="btn-glass-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
              >
                {isFullscreen ? (
                  <Minimize2
                    className="h-4 w-4 text-[#7DD3FC]"
                    aria-hidden="true"
                  />
                ) : (
                  <Maximize2
                    className="h-4 w-4 text-[#7DD3FC]"
                    aria-hidden="true"
                  />
                )}
                <span className="hidden sm:inline">
                  {isFullscreen ? t('closeFullscreen') : t('openFullscreen')}
                </span>
              </button>
            </div>
          </div>

          <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
            {activeMode === 'wheel' && (
              <WheelCanvas
                participants={displayParticipants}
                decayFactor={room.meta.decayFactor}
                activeSpin={animatingSpin}
                onSpinComplete={finishSpinAnimation}
                fullscreen={isFullscreen}
              />
            )}

            {activeMode === 'cs2' && (
              <Cs2CaseRoller
                participants={displayParticipants}
                decayFactor={room.meta.decayFactor}
                activeSpin={animatingSpin}
                onSpinComplete={finishSpinAnimation}
                fullscreen={isFullscreen}
              />
            )}

            {activeMode === 'marbles' && (
              <MarbleRaceCanvas
                participants={displayParticipants}
                decayFactor={room.meta.decayFactor}
                activeSpin={animatingSpin}
                onSpinComplete={finishSpinAnimation}
                fullscreen={isFullscreen}
              />
            )}
          </div>

          <div className="flex w-full max-w-md shrink-0 flex-col items-center gap-2.5">
            {activeParticipants.length === 0 && (
              <p className="text-center text-xs text-[#CBD5E1] sm:text-sm">
                {t('noActiveParticipants')}
              </p>
            )}

            <button
              type="button"
              disabled={!canSpin}
              onClick={() => void handleTriggerSpin()}
              data-testid="spin-button"
              className={`btn-spin-primary inline-flex w-full items-center justify-center gap-2.5 px-8 text-lg font-extrabold tracking-wide ${
                isFullscreen ? 'py-3' : 'py-4'
              }`}
            >
              {isSpinning ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              )}
              <span>
                {isSpinning ? t('spinningButton') : t('spinButton')}
              </span>
            </button>

            {canUndo && (
              <button
                type="button"
                disabled={isSpinning || undoBusy}
                onClick={() => guardAction(() => void handleUndo())}
                data-testid="arena-undo-button"
                className="btn-glass-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#CBD5E1] hover:text-[#F8FAFC] sm:text-sm"
              >
                {undoBusy ? (
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#FB7185]"
                    aria-hidden="true"
                  />
                ) : (
                  <RotateCcw
                    className="h-4 w-4 text-[#FB7185]"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {undoBusy ? t('undoingSpin') : t('undoLastSpin')}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Right Sidebar (Participants & History) */}
        <SidebarPanel
          participants={displayParticipants}
          history={displayHistory}
          decayFactor={room.meta.decayFactor}
          canUndo={canUndo}
          disabled={isSpinning || undoBusy}
          onAddParticipant={(name) =>
            guardAction(() => handleSafeAction(() => addParticipant(name)))
          }
          onToggleParticipant={(id) =>
            guardAction(() => handleSafeAction(() => toggleParticipant(id)))
          }
          onRemoveParticipant={(id) =>
            guardAction(() => handleSafeAction(() => removeParticipant(id)))
          }
          onUndoLast={() => guardAction(() => void handleUndo())}
        />
      </main>

      <WinnerModal
        winner={modalWinner}
        open={winnerModalSpin !== null && modalWinner !== null}
        onClose={closeWinnerModal}
        onUndo={() => guardAction(() => void handleUndo())}
      />

      <RoomSettingsModal
        open={settingsOpen}
        meta={room.meta}
        onClose={() => setSettingsOpen(false)}
        onSave={(settings) => updateSettings(settings)}
      />

      <PinPromptModal
        open={isPromptOpen}
        onClose={closePrompt}
        onSubmitPin={submitPin}
      />
    </div>
  );
}
