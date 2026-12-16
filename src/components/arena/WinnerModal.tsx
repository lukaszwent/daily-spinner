import * as Dialog from '@radix-ui/react-dialog';
import { RotateCcw, Trophy, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { Participant } from '../../types/room';

interface WinnerModalProps {
  winner: Participant | null;
  open: boolean;
  onClose: () => void;
  onUndo: () => void;
}

export function WinnerModal({
  winner,
  open,
  onClose,
  onUndo,
}: WinnerModalProps) {
  const { t } = useI18n();

  return (
    <Dialog.Root open={open && winner !== null} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#081424]/75 backdrop-blur-md" />
        <Dialog.Content
          data-testid="winner-modal"
          className="glass-modal animate-modal-pop fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 p-6 text-center text-[#F8FAFC] focus:outline-none"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeModal')}
            className="btn-glass-secondary absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-lg"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-white/80 shadow-lg"
            style={{
              backgroundColor: winner?.color ?? '#38BDF8',
              boxShadow: `0 0 36px ${winner?.color ?? '#38BDF8'}88`,
            }}
          >
            <Trophy className="h-8 w-8 text-[#081424]" aria-hidden="true" />
          </div>

          <Dialog.Description className="text-xs font-semibold tracking-wider text-[#7DD3FC] uppercase">
            {t('winnerModalBadge')}
          </Dialog.Description>

          <Dialog.Title
            data-testid="winner-modal-name"
            className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#F8FAFC]"
          >
            {winner?.name}
          </Dialog.Title>

          {winner && (
            <p className="mt-2 text-sm text-[#CBD5E1]">
              {t('winnerTotalPicks')}:{' '}
              <strong className="text-[#34D399]">{winner.pickCount}</strong>
            </p>
          )}

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onUndo}
              data-testid="winner-modal-undo"
              className="btn-glass-danger inline-flex flex-1 items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{t('undoFromModal')}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              data-testid="winner-modal-close"
              className="btn-spin-primary inline-flex flex-1 items-center justify-center px-4 py-2.5 text-sm font-semibold"
            >
              {t('closeModal')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
