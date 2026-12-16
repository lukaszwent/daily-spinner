import { useCallback, useRef, useState } from 'react';
import { verifyPin } from '../domain/crypto';

function getSessionUnlockKey(roomId: string, pinHash: string | null): string {
  return `daily_spinner_mod_unlock:${roomId}:${pinHash ?? 'none'}`;
}

export function useModeratorUnlock(
  roomId: string,
  isLocked: boolean,
  pinHash: string | null,
) {
  const [unlockedKey, setUnlockedKey] = useState<string | null>(() => {
    if (typeof window === 'undefined' || !pinHash) {
      return null;
    }
    const key = getSessionUnlockKey(roomId, pinHash);
    return sessionStorage.getItem(key) === 'true' ? key : null;
  });
  const [isPromptOpen, setIsPromptOpen] = useState(false);
  const pendingActionRef = useRef<(() => void | Promise<void>) | null>(null);

  const currentKey = getSessionUnlockKey(roomId, pinHash);
  const isSessionUnlocked =
    !isLocked ||
    !pinHash ||
    unlockedKey === currentKey ||
    (typeof window !== 'undefined' &&
      sessionStorage.getItem(currentKey) === 'true');

  const guardAction = useCallback(
    (action: () => void | Promise<void>) => {
      if (isSessionUnlocked) {
        void action();
        return;
      }
      pendingActionRef.current = action;
      setIsPromptOpen(true);
    },
    [isSessionUnlocked],
  );

  const submitPin = useCallback(
    async (candidatePin: string): Promise<boolean> => {
      if (!pinHash) {
        setIsPromptOpen(false);
        return true;
      }
      const ok = await verifyPin(candidatePin, pinHash);
      if (!ok) {
        return false;
      }
      sessionStorage.setItem(currentKey, 'true');
      setUnlockedKey(currentKey);
      setIsPromptOpen(false);
      const pending = pendingActionRef.current;
      pendingActionRef.current = null;
      if (pending) {
        await pending();
      }
      return true;
    },
    [currentKey, pinHash],
  );

  const closePrompt = useCallback(() => {
    pendingActionRef.current = null;
    setIsPromptOpen(false);
  }, []);

  return {
    isSessionUnlocked,
    isPromptOpen,
    guardAction,
    submitPin,
    closePrompt,
  };
}
