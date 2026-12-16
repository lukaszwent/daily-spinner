import { History, Users } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import type { Participant, SpinHistoryEntry } from '../../types/room';
import { HistoryPanel } from './HistoryPanel';
import { ParticipantsPanel } from './ParticipantsPanel';

interface SidebarPanelProps {
  participants: Record<string, Participant>;
  history: SpinHistoryEntry[];
  decayFactor: number;
  canUndo: boolean;
  disabled?: boolean;
  onAddParticipant: (name: string) => void;
  onToggleParticipant: (id: string) => void;
  onRemoveParticipant: (id: string) => void;
  onUndoLast: () => void;
}

export function SidebarPanel({
  participants,
  history,
  decayFactor,
  canUndo,
  disabled = false,
  onAddParticipant,
  onToggleParticipant,
  onRemoveParticipant,
  onUndoLast,
}: SidebarPanelProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<'participants' | 'history'>(
    'participants',
  );

  const activeCount = Object.values(participants).filter(
    (p) => p.isActive,
  ).length;
  const totalCount = Object.keys(participants).length;

  return (
    <aside className="glass-panel flex flex-col gap-4 p-4 sm:p-5">
      <div
        role="tablist"
        className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#081424]/60 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'participants'}
          onClick={() => setActiveTab('participants')}
          data-testid="tab-participants"
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === 'participants'
              ? 'bg-[#2563EB] text-[#F8FAFC] shadow'
              : 'text-[#CBD5E1] hover:text-[#F8FAFC]'
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>
            {t('tabParticipants')} ({activeCount}/{totalCount})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          data-testid="tab-history"
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === 'history'
              ? 'bg-[#2563EB] text-[#F8FAFC] shadow'
              : 'text-[#CBD5E1] hover:text-[#F8FAFC]'
          }`}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          <span className="truncate">{t('tabHistory')}</span>
        </button>
      </div>

      {activeTab === 'participants' ? (
        <ParticipantsPanel
          participants={participants}
          decayFactor={decayFactor}
          disabled={disabled}
          onAddParticipant={onAddParticipant}
          onToggleParticipant={onToggleParticipant}
          onRemoveParticipant={onRemoveParticipant}
        />
      ) : (
        <HistoryPanel
          history={history}
          canUndo={canUndo}
          disabled={disabled}
          onUndoLast={onUndoLast}
        />
      )}
    </aside>
  );
}
