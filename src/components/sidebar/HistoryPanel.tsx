import { Box, CircleDot, RotateCcw, Sparkles } from 'lucide-react';
import { findLatestUndoableSpin } from '../../domain/spin';
import { useI18n } from '../../i18n/I18nContext';
import type { SpinHistoryEntry, SpinMode } from '../../types/room';

interface HistoryPanelProps {
  history: SpinHistoryEntry[];
  canUndo: boolean;
  disabled?: boolean;
  onUndoLast: () => void;
}

function ModeBadgeIcon({ mode }: { mode: SpinMode }) {
  if (mode === 'cs2') {
    return <Box className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />;
  }
  if (mode === 'marbles') {
    return (
      <Sparkles className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
    );
  }
  return (
    <CircleDot className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
  );
}

export function HistoryPanel({
  history,
  canUndo,
  disabled = false,
  onUndoLast,
}: HistoryPanelProps) {
  const { lang, t } = useI18n();
  const latestUndoable = findLatestUndoableSpin(history);

  if (history.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 bg-[#081424]/35 px-4 py-8 text-center text-sm text-[#CBD5E1]">
        {t('emptyHistory')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {canUndo && latestUndoable && (
        <button
          type="button"
          disabled={disabled}
          onClick={onUndoLast}
          data-testid="history-undo-btn"
          className="btn-glass-danger flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-semibold sm:text-sm"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>
            {t('undoLastSpin')} ({latestUndoable.winnerName})
          </span>
        </button>
      )}

      <ul
        className="glass-scroll flex max-h-[450px] flex-col gap-2 overflow-y-auto pr-1"
        data-testid="history-list"
      >
        {history.map((entry) => {
          const formattedDate = new Intl.DateTimeFormat(
            lang === 'pl' ? 'pl-PL' : 'en-US',
            {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            },
          ).format(new Date(entry.timestamp));

          return (
            <li
              key={entry.spinId}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                entry.isReverted
                  ? 'border-white/10 bg-[#081424]/35 opacity-60'
                  : 'border-[#7DD3FC]/25 bg-[#0B2A4A]/50'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <ModeBadgeIcon mode={entry.mode} />
                <div className="min-w-0">
                  <p
                    className={`truncate text-sm font-semibold ${
                      entry.isReverted
                        ? 'text-[#CBD5E1] line-through'
                        : 'text-[#F8FAFC]'
                    }`}
                  >
                    {entry.winnerName}
                  </p>
                  <p className="text-[11px] text-[#CBD5E1]">{formattedDate}</p>
                </div>
              </div>

              {entry.isReverted && (
                <span className="shrink-0 rounded-md border border-[#FB7185]/35 bg-[#FB7185]/15 px-2 py-0.5 text-[11px] font-semibold text-[#FB7185]">
                  {t('revertedBadge')}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
