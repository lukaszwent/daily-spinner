import { CheckCircle2, CircleOff, Trash2, UserPlus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { calculateParticipantProbabilities } from '../../domain/weights';
import { useI18n } from '../../i18n/I18nContext';
import type { Participant } from '../../types/room';

interface ParticipantsPanelProps {
  participants: Record<string, Participant>;
  decayFactor: number;
  disabled?: boolean;
  onAddParticipant: (name: string) => void;
  onToggleParticipant: (id: string) => void;
  onRemoveParticipant: (id: string) => void;
}

export function ParticipantsPanel({
  participants,
  decayFactor,
  disabled = false,
  onAddParticipant,
  onToggleParticipant,
  onRemoveParticipant,
}: ParticipantsPanelProps) {
  const { t } = useI18n();
  const [newName, setNewName] = useState('');

  const probabilities = useMemo(
    () => calculateParticipantProbabilities(participants, decayFactor),
    [decayFactor, participants],
  );

  const sortedParticipants = useMemo(() => {
    return Object.values(participants).sort((a, b) => {
      if (a.isActive !== b.isActive) {
        return a.isActive ? -1 : 1;
      }
      const probDiff =
        (probabilities[b.id]?.probability ?? 0) -
        (probabilities[a.id]?.probability ?? 0);
      if (Math.abs(probDiff) > 1e-6) {
        return probDiff;
      }
      return a.name.localeCompare(b.name);
    });
  }, [participants, probabilities]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || disabled) {
      return;
    }
    onAddParticipant(trimmed);
    setNewName('');
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={newName}
          maxLength={24}
          disabled={disabled}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={t('addParticipantPlaceholder')}
          data-testid="add-participant-input"
          className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#081424]/60 px-3.5 py-2 text-sm text-[#F8FAFC] placeholder-[#CBD5E1]/55 focus:border-[#38BDF8]"
        />
        <button
          type="submit"
          disabled={disabled || newName.trim().length === 0}
          data-testid="add-participant-submit"
          className="btn-spin-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>{t('addParticipantBtn')}</span>
        </button>
      </form>

      {sortedParticipants.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#081424]/35 px-4 py-8 text-center text-sm text-[#CBD5E1]">
          {t('emptyParticipants')}
        </div>
      ) : (
        <ul
          className="glass-scroll flex max-h-[460px] flex-col gap-2.5 overflow-y-auto pr-1"
          data-testid="participants-list"
        >
          {sortedParticipants.map((participant) => {
            const stat = probabilities[participant.id] ?? {
              weight: 0,
              probability: 0,
            };
            const percentText = `${(stat.probability * 100).toFixed(1)}%`;

            return (
              <li
                key={participant.id}
                data-testid={`participant-row-${participant.name}`}
                className={`rounded-xl border p-3 transition-colors ${
                  participant.isActive
                    ? 'border-[#7DD3FC]/30 bg-[#0B2A4A]/55'
                    : 'border-white/10 bg-[#081424]/45 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-full border-2 border-white shadow-sm"
                      style={{ backgroundColor: participant.color }}
                    />
                    <span className="truncate text-sm font-semibold text-[#F8FAFC]">
                      {participant.name}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      data-testid={`participant-prob-${participant.name}`}
                      className="rounded-md border border-[#7DD3FC]/35 bg-[#123E78]/60 px-2 py-0.5 text-xs font-bold text-[#7DD3FC]"
                    >
                      {percentText}
                    </span>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onToggleParticipant(participant.id)}
                      aria-label={`${t('toggleActiveAria')}: ${participant.name}`}
                      data-testid={`toggle-participant-${participant.name}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                        participant.isActive
                          ? 'border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]'
                          : 'border-white/15 bg-white/5 text-[#CBD5E1]'
                      }`}
                    >
                      {participant.isActive ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <CircleOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {participant.isActive
                          ? t('activeToday')
                          : t('inactiveToday')}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRemoveParticipant(participant.id)}
                      aria-label={`${t('removeParticipantAria')}: ${participant.name}`}
                      data-testid={`remove-participant-${participant.name}`}
                      className="btn-glass-danger inline-flex h-7 w-7 items-center justify-center rounded-lg"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#081424]/80">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#2563EB] transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(0, stat.probability * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="shrink-0 text-[11px] text-[#CBD5E1]">
                    {t('picksCountLabel')}:{' '}
                    <strong className="text-[#F8FAFC]">
                      {participant.pickCount}
                    </strong>{' '}
                    · c={participant.effectiveCount}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
