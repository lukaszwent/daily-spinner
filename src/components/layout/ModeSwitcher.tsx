import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Box,
  Check,
  ChevronDown,
  CircleDot,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { SpinMode } from '../../types/room';

interface ModeSwitcherProps {
  activeMode: SpinMode;
  disabled?: boolean;
  onSelectMode: (mode: SpinMode) => void;
}

export function ModeSwitcher({
  activeMode,
  disabled = false,
  onSelectMode,
}: ModeSwitcherProps) {
  const { t } = useI18n();

  const modes: Array<{
    id: SpinMode;
    label: string;
    desc: string;
    Icon: typeof CircleDot;
  }> = [
    {
      id: 'wheel',
      label: t('modeWheel'),
      desc: t('modeWheelDesc'),
      Icon: CircleDot,
    },
    {
      id: 'cs2',
      label: t('modeCs2'),
      desc: t('modeCs2Desc'),
      Icon: Box,
    },
    {
      id: 'marbles',
      label: t('modeMarbles'),
      desc: t('modeMarblesDesc'),
      Icon: Sparkles,
    },
  ];

  const current = modes.find((m) => m.id === activeMode) ?? modes[0]!;
  const CurrentIcon = current.Icon;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={t('selectModeAria')}
          data-testid="mode-switcher-trigger"
          className="btn-glass-secondary inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium"
        >
          <CurrentIcon className="h-4 w-4 text-[#7DD3FC]" aria-hidden="true" />
          <span className="hidden sm:inline">{current.label}</span>
          <ChevronDown
            className="h-4 w-4 text-[#CBD5E1]"
            aria-hidden="true"
          />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="glass-panel z-50 w-72 p-1.5 text-[#F8FAFC] shadow-2xl"
        >
          {modes.map(({ id, label, desc, Icon }) => {
            const isSelected = id === activeMode;
            return (
              <DropdownMenu.Item
                key={id}
                data-testid={`mode-option-${id}`}
                onSelect={() => onSelectMode(id)}
                className={`flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 outline-none transition-colors ${
                  isSelected
                    ? 'bg-[#2563EB]/35 text-[#F8FAFC] border border-[#7DD3FC]/40'
                    : 'hover:bg-white/8 focus:bg-white/10 border border-transparent'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    isSelected ? 'text-[#7DD3FC]' : 'text-[#CBD5E1]'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{label}</span>
                    {isSelected && (
                      <Check
                        className="h-4 w-4 text-[#7DD3FC]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#CBD5E1]">{desc}</p>
                </div>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
