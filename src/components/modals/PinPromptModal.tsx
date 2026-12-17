import * as Dialog from '@radix-ui/react-dialog';
import { KeyRound, Loader2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n/I18nContext';

interface PinPromptModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitPin: (pin: string) => Promise<boolean>;
}

function PinPromptForm({
  onClose,
  onSubmitPin,
}: Omit<PinPromptModalProps, 'open'>) {
  const { t } = useI18n();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifying(true);
    try {
      const ok = await onSubmitPin(pin.trim());
      if (!ok) {
        setError(t('wrongPinError'));
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-3"
    >
      <div>
        <label
          htmlFor="moderator-pin-input"
          className="mb-1 block text-xs font-semibold text-[#CBD5E1]"
        >
          {t('pinInputLabel')}
        </label>
        <input
          id="moderator-pin-input"
          type="password"
          inputMode="numeric"
          maxLength={4}
          autoFocus
          value={pin}
          data-testid="pin-prompt-input"
          onChange={(e) => setPin(e.target.value)}
          placeholder="••••"
          className="w-full rounded-xl border border-white/15 bg-[#081424]/75 px-3.5 py-2.5 text-center text-lg tracking-[0.4em] text-[#F8FAFC]"
        />
        {error && (
          <p
            data-testid="pin-prompt-error"
            className="mt-1.5 text-xs font-medium text-[#FB7185]"
          >
            {error}
          </p>
        )}
      </div>

      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="btn-glass-secondary px-4 py-2 text-sm font-medium"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={verifying || pin.trim().length !== 4}
          data-testid="pin-prompt-submit"
          className="btn-spin-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
        >
          {verifying && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>{verifying ? t('unlockingBtn') : t('unlockBtn')}</span>
        </button>
      </div>
    </form>
  );
}

export function PinPromptModal({
  open,
  onClose,
  onSubmitPin,
}: PinPromptModalProps) {
  const { t } = useI18n();

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#081424]/75 backdrop-blur-md" />
        <Dialog.Content
          data-testid="pin-prompt-modal"
          className="glass-modal animate-modal-pop fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 p-6 text-[#F8FAFC] focus:outline-none"
        >
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="inline-flex items-center gap-2 text-lg font-bold">
              <KeyRound className="h-5 w-5 text-[#7DD3FC]" aria-hidden="true" />
              <span>{t('pinPromptTitle')}</span>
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

          <Dialog.Description className="mb-4 text-xs text-[#CBD5E1]">
            {t('pinPromptDesc')}
          </Dialog.Description>

          {open && (
            <PinPromptForm onClose={onClose} onSubmitPin={onSubmitPin} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
