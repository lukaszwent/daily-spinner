import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, Lock, Settings, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { hashPin, isValidPinFormat } from '../../domain/crypto';
import { useI18n } from '../../i18n/I18nContext';
import type { UpdateRoomSettingsInput } from '../../repositories/RoomRepository';
import type { RoomMeta } from '../../types/room';

interface RoomSettingsModalProps {
  open: boolean;
  meta: RoomMeta;
  onClose: () => void;
  onSave: (settings: UpdateRoomSettingsInput) => Promise<void>;
}

function RoomSettingsForm({
  meta,
  onClose,
  onSave,
}: Omit<RoomSettingsModalProps, 'open'>) {
  const { t } = useI18n();
  const [teamName, setTeamName] = useState(meta.teamName);
  const [decayFactor, setDecayFactor] = useState(String(meta.decayFactor));
  const [isLocked, setIsLocked] = useState(meta.isLocked);
  const [newPin, setNewPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPinError(null);

    let nextPinHash: string | null | undefined = undefined;
    if (!isLocked) {
      nextPinHash = null;
    } else if (newPin.trim().length > 0 || !meta.pinHash) {
      if (!isValidPinFormat(newPin.trim())) {
        setPinError(t('pinFormatError'));
        return;
      }
      nextPinHash = await hashPin(newPin.trim());
    }

    const parsedDecay = Number(decayFactor);
    const clampedDecay =
      Number.isFinite(parsedDecay) && parsedDecay >= 0.1 && parsedDecay <= 0.95
        ? parsedDecay
        : 0.5;

    setSaving(true);
    try {
      await onSave({
        teamName: teamName.trim() || meta.teamName,
        decayFactor: clampedDecay,
        isLocked,
        ...(nextPinHash !== undefined ? { pinHash: nextPinHash } : {}),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-4"
    >
      <div>
        <label
          htmlFor="settings-team-name"
          className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
        >
          {t('teamNameLabel')}
        </label>
        <input
          id="settings-team-name"
          type="text"
          maxLength={50}
          value={teamName}
          onChange={(e) => setTeamName(e.target.value)}
          className="w-full rounded-xl border border-white/15 bg-[#081424]/65 px-3.5 py-2 text-sm text-[#F8FAFC]"
        />
      </div>

      <div>
        <label
          htmlFor="settings-decay-factor"
          className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
        >
          {t('decayFactorLabel')}:{' '}
          <strong className="text-[#7DD3FC]">{decayFactor}</strong>
        </label>
        <input
          id="settings-decay-factor"
          type="range"
          min="0.2"
          max="0.85"
          step="0.05"
          value={decayFactor}
          onChange={(e) => setDecayFactor(e.target.value)}
          className="w-full accent-[#38BDF8]"
        />
        <p className="mt-1 text-xs text-[#CBD5E1]">{t('decayFactorHint')}</p>
      </div>

      <div className="rounded-xl border border-white/12 bg-[#081424]/45 p-3.5">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={isLocked}
            data-testid="settings-pin-toggle"
            onChange={(e) => setIsLocked(e.target.checked)}
            className="mt-1 h-4 w-4 rounded accent-[#38BDF8]"
          />
          <span className="flex-1">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-[#F8FAFC]">
              <Lock className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
              {t('pinProtectionLabel')}
            </span>
            <span className="mt-0.5 block text-xs text-[#CBD5E1]">
              {t('pinProtectionDesc')}
            </span>
          </span>
        </label>

        {isLocked && (
          <div className="mt-3">
            <label
              htmlFor="settings-new-pin"
              className="mb-1 block text-xs font-semibold text-[#CBD5E1]"
            >
              {t('newPinLabel')}
            </label>
            <input
              id="settings-new-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={newPin}
              data-testid="settings-pin-input"
              onChange={(e) => setNewPin(e.target.value)}
              placeholder={t('newPinPlaceholder')}
              className="w-full rounded-xl border border-white/15 bg-[#081424]/75 px-3.5 py-2 text-sm tracking-widest text-[#F8FAFC]"
            />
            {meta.pinHash && (
              <p className="mt-1 text-[11px] text-[#CBD5E1]">
                {t('keepExistingPinHint')}
              </p>
            )}
            {pinError && (
              <p className="mt-1 text-xs font-medium text-[#FB7185]">
                {pinError}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="btn-glass-secondary px-4 py-2 text-sm font-medium"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={saving}
          data-testid="settings-save-btn"
          className="btn-spin-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
        >
          {saving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>{saving ? t('savingSettings') : t('saveSettings')}</span>
        </button>
      </div>
    </form>
  );
}

export function RoomSettingsModal({
  open,
  meta,
  onClose,
  onSave,
}: RoomSettingsModalProps) {
  const { t } = useI18n();

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#081424]/75 backdrop-blur-md" />
        <Dialog.Content
          data-testid="room-settings-modal"
          aria-describedby={undefined}
          className="glass-modal animate-modal-pop fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 p-6 text-[#F8FAFC] focus:outline-none"
        >
          <div className="mb-5 flex items-center justify-between">
            <Dialog.Title className="inline-flex items-center gap-2 text-lg font-bold">
              <Settings className="h-5 w-5 text-[#7DD3FC]" aria-hidden="true" />
              <span>{t('settingsTitle')}</span>
            </Dialog.Title>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('cancel')}
              className="btn-glass-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {open && (
            <RoomSettingsForm meta={meta} onClose={onClose} onSave={onSave} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
