import {
  Check,
  Disc3,
  Globe,
  Link2,
  Lock,
  LockOpen,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSound } from '../../audio/SoundContext';
import { useI18n } from '../../i18n/I18nContext';
import type { SpinMode } from '../../types/room';
import { ModeSwitcher } from './ModeSwitcher';

interface HeaderProps {
  teamName?: string;
  repositoryKind: 'firestore' | 'local';
  activeMode?: SpinMode;
  isSpinning?: boolean;
  isLocked?: boolean;
  isSessionUnlocked?: boolean;
  onSelectMode?: (mode: SpinMode) => void;
  onOpenSettings?: () => void;
}

export function Header({
  teamName,
  repositoryKind,
  activeMode,
  isSpinning = false,
  isLocked = false,
  isSessionUnlocked = false,
  onSelectMode,
  onOpenSettings,
}: HeaderProps) {
  const { lang, toggleLang, t } = useI18n();
  const { isMuted, toggleMute } = useSound();
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <header className="glass-panel mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 rounded-xl px-1.5 py-1 text-[#F8FAFC] hover:opacity-90"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#38BDF8] to-[#2563EB] shadow-md">
            <Disc3 className="h-5 w-5 text-white" aria-hidden="true" />
          </span>
          <span className="text-lg font-bold tracking-tight">
            {t('appTitle')}
          </span>
        </Link>

        {teamName && (
          <>
            <span className="text-[#7DD3FC]/40" aria-hidden="true">
              /
            </span>
            <h1
              data-testid="room-team-name"
              className="truncate text-base font-semibold text-[#F8FAFC] sm:text-lg"
            >
              {teamName}
            </h1>
          </>
        )}

        {isLocked && (
          <span
            className={`hidden items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium md:inline-flex ${
              isSessionUnlocked
                ? 'border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]'
                : 'border-[#7DD3FC]/35 bg-[#0B2A4A]/60 text-[#7DD3FC]'
            }`}
          >
            {isSessionUnlocked ? (
              <LockOpen className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Lock className="h-3 w-3" aria-hidden="true" />
            )}
            {isSessionUnlocked ? t('unlockedSessionBadge') : t('lockedBadge')}
          </span>
        )}

        <span
          className={`hidden rounded-full border px-2.5 py-0.5 text-[11px] font-medium lg:inline-flex ${
            repositoryKind === 'firestore'
              ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]'
              : 'border-[#7DD3FC]/30 bg-[#123E78]/45 text-[#CBD5E1]'
          }`}
        >
          {repositoryKind === 'firestore'
            ? t('cloudModeBadge')
            : t('localModeBadge')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {teamName && (
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="btn-glass-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium sm:text-sm"
          >
            {copied ? (
              <>
                <Check
                  className="h-4 w-4 text-[#34D399]"
                  aria-hidden="true"
                />
                <span className="text-[#34D399]">{t('linkCopied')}</span>
              </>
            ) : (
              <>
                <Link2
                  className="h-4 w-4 text-[#7DD3FC]"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{t('copyLink')}</span>
              </>
            )}
          </button>
        )}

        {activeMode && onSelectMode && (
          <ModeSwitcher
            activeMode={activeMode}
            disabled={isSpinning}
            onSelectMode={onSelectMode}
          />
        )}

        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? t('unmuteAudio') : t('muteAudio')}
          title={isMuted ? t('unmuteAudio') : t('muteAudio')}
          className="btn-glass-secondary inline-flex h-9 w-9 items-center justify-center"
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4 text-[#FB7185]" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={toggleLang}
          aria-label={t('switchLanguageAria')}
          data-testid="language-toggle"
          className="btn-glass-secondary inline-flex h-9 items-center gap-1.5 px-2.5 text-xs font-semibold uppercase"
        >
          <Globe className="h-3.5 w-3.5 text-[#7DD3FC]" aria-hidden="true" />
          <span>{lang}</span>
        </button>

        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            disabled={isSpinning}
            aria-label={t('roomSettings')}
            title={t('roomSettings')}
            data-testid="open-settings-btn"
            className="btn-glass-secondary inline-flex h-9 w-9 items-center justify-center"
          >
            <Settings className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
