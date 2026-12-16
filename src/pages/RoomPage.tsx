import { AlertCircle, ArrowLeft, Play, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Cs2CaseRoller } from '../components/arena/Cs2CaseRoller';
import { MarbleRaceCanvas } from '../components/arena/MarbleRaceCanvas';
import { WheelCanvas } from '../components/arena/WheelCanvas';
import { WinnerModal } from '../components/arena/WinnerModal';
import { Header } from '../components/layout/Header';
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

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col gap-6 px-4 py-6 sm:px-6">
        <Header repositoryKind={repository.kind} />
        <div className="glass-panel mx-auto my-auto max-w-md px-8 py-10 text-center text-sm text-[#CBD5E1]">
          {t('loadingRoom')}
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
  const isSpinning = animatingSpin !== null;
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

      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-5 lg:grid-cols-[1fr_400px]">
        {/* Central Arena */}
        <section className="glass-panel flex flex-col items-center justify-between gap-6 p-5 sm:p-7">
          <div className="flex w-full items-center justify-between">
            <span className="rounded-full border border-[#7DD3FC]/30 bg-[#081424]/55 px-3 py-1 text-xs font-semibold text-[#7DD3FC]">
              {t('modeLabel')}:{' '}
              {activeMode === 'wheel'
                ? t('modeWheel')
                : activeMode === 'cs2'
                  ? t('modeCs2')
                  : t('modeMarbles')}
            </span>
          </div>

          <div className="flex w-full flex-1 items-center justify-center">
            {activeMode === 'wheel' && (
              <WheelCanvas
                participants={displayParticipants}
                decayFactor={room.meta.decayFactor}
                activeSpin={animatingSpin}
                onSpinComplete={finishSpinAnimation}
              />
            )}

            {activeMode === 'cs2' && (
              <Cs2CaseRoller
                participants={displayParticipants}
                decayFactor={room.meta.decayFactor}
                activeSpin={animatingSpin}
                onSpinComplete={finishSpinAnimation}
              />
            )}

            {activeMode === 'marbles' && (
              <MarbleRaceCanvas
                participants={displayParticipants}
                decayFactor={room.meta.decayFactor}
                activeSpin={animatingSpin}
                onSpinComplete={finishSpinAnimation}
              />
            )}
          </div>

          <div className="flex w-full max-w-md flex-col items-center gap-3">
            {activeParticipants.length === 0 && (
              <p className="text-center text-xs text-[#CBD5E1] sm:text-sm">
                {t('noActiveParticipants')}
              </p>
            )}

            <button
              type="button"
              disabled={!canSpin}
              onClick={() => void handleSafeAction(triggerSpin)}
              data-testid="spin-button"
              className="btn-spin-primary inline-flex w-full items-center justify-center gap-2.5 px-8 py-4 text-lg font-extrabold tracking-wide"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              <span>
                {isSpinning ? t('spinningButton') : t('spinButton')}
              </span>
            </button>

            {canUndo && (
              <button
                type="button"
                disabled={isSpinning}
                onClick={() =>
                  guardAction(() => handleSafeAction(undoLast))
                }
                data-testid="arena-undo-button"
                className="btn-glass-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#CBD5E1] hover:text-[#F8FAFC] sm:text-sm"
              >
                <RotateCcw className="h-4 w-4 text-[#FB7185]" aria-hidden="true" />
                <span>{t('undoLastSpin')}</span>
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
          disabled={isSpinning}
          onAddParticipant={(name) =>
            guardAction(() => handleSafeAction(() => addParticipant(name)))
          }
          onToggleParticipant={(id) =>
            guardAction(() => handleSafeAction(() => toggleParticipant(id)))
          }
          onRemoveParticipant={(id) =>
            guardAction(() => handleSafeAction(() => removeParticipant(id)))
          }
          onUndoLast={() => guardAction(() => handleSafeAction(undoLast))}
        />
      </main>

      <WinnerModal
        winner={modalWinner}
        open={winnerModalSpin !== null && modalWinner !== null}
        onClose={closeWinnerModal}
        onUndo={() => guardAction(() => handleSafeAction(undoLast))}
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
