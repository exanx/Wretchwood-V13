import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Check,
  Delete,
  Headphones,
  Lock,
  Maximize2,
  Minimize2,
  Settings,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import { UiSoundKind } from '../game/binauralAudio';
import {
  DIFFICULTY_CONFIG,
  DIFFICULTY_ORDER,
  TOUCH_MODE_ORDER,
} from '../game/storyData';
import { GameSettings, ZoneId } from '../game/types';
import { DirectorsPassBox } from './DirectorsPassBox';

interface KeypadModalProps {
  label: string;
  expectedCode: string;
  hint: string;
  initialDigits?: string;
  onPlaySound: (kind: UiSoundKind) => void;
  onDigitFeedback?: () => void;
  onOpenNotebook?: (currentDigits: string) => void;
  onSolved: () => void;
  onClose: () => void;
}

export const KeypadModal: React.FC<KeypadModalProps> = ({
  label,
  expectedCode,
  hint,
  initialDigits = '',
  onPlaySound,
  onDigitFeedback,
  onOpenNotebook,
  onSolved,
  onClose,
}) => {
  const [digits, setDigits] = useState(initialDigits);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const digitsRef = useRef(digits);
  digitsRef.current = digits;

  const triggerDigitAudioAndHaptic = () => {
    if (onDigitFeedback) {
      onDigitFeedback();
    } else {
      onPlaySound('keypad_beep');
    }
  };

  const pressDigit = (d: string) => {
    if (digitsRef.current.length >= 4) return;
    triggerDigitAudioAndHaptic();
    setErrorMsg(null);
    setDigits((prev) => (prev.length >= 4 ? prev : prev + d));
  };

  const handleSubmit = () => {
    if (digitsRef.current === expectedCode) {
      onSolved();
    } else {
      onPlaySound('locked');
      setErrorMsg('Invalid Code');
      setDigits('');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        e.stopPropagation();
        if (digitsRef.current.length < 4) {
          if (onDigitFeedback) {
            onDigitFeedback();
          } else {
            onPlaySound('keypad_beep');
          }
          setErrorMsg(null);
          setDigits((prev) => (prev.length >= 4 ? prev : prev + e.key));
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        onPlaySound('click');
        setDigits((d) => d.slice(0, -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (digitsRef.current === expectedCode) {
          onSolved();
        } else {
          onPlaySound('locked');
          setErrorMsg('Invalid Code');
          setDigits('');
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expectedCode, onClose, onDigitFeedback, onPlaySound, onSolved]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060807]/92 p-3 sm:p-4 text-[#E6EFE7]">
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto vhs-scroll border border-[#242D26] bg-[#0A0D0B] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#1E2620] pb-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#52c844]" />
            <h2 className="font-display text-xl font-semibold text-[#E8FCE5]">{label}</h2>
          </div>
          <div className="flex items-center gap-1">
            {onOpenNotebook && (
              <button
                type="button"
                onClick={() => onOpenNotebook(digitsRef.current)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-[#52c844] hover:text-white"
                aria-label="Open Notebook"
              >
                <BookOpen className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-[#8E9B90] hover:text-white"
              aria-label="Close keypad"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border border-[#242D26] bg-[#060807] py-3 text-center font-mono-osd text-2xl tracking-[0.45em] text-[#52c844] tabular-nums">
          {digits.padEnd(4, '_')}
        </div>

        {errorMsg ? (
          <p className="text-center font-mono-osd text-xs text-[#E53935]">{errorMsg}</p>
        ) : (
          <p className="text-center text-xs text-[#8E9B90]">{hint}</p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => pressDigit(n)}
              className="min-h-[48px] border border-[#242D26] bg-[#121814] py-3 font-mono-osd text-base text-[#E8FCE5] hover:border-[#52c844] hover:bg-[#18201A]"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onPlaySound('click');
              setDigits((d) => d.slice(0, -1));
            }}
            className="flex min-h-[48px] items-center justify-center border border-[#242D26] bg-[#121814] py-3 text-[#C4D3C6] hover:border-[#52c844] hover:text-white"
            aria-label="Backspace"
          >
            <Delete className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="min-h-[48px] border border-[#242D26] bg-[#121814] py-3 font-mono-osd text-base text-[#E8FCE5] hover:border-[#52c844] hover:bg-[#18201A]"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex min-h-[48px] items-center justify-center border border-[#52c844] bg-[#52c844] py-3 font-mono-osd text-xs font-semibold text-[#060807] hover:bg-[#9be890]"
            aria-label="Submit code"
          >
            <Check className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

interface BreakerModalProps {
  initialSwitches: [boolean, boolean, boolean];
  title?: string;
  description?: string;
  solution?: [boolean, boolean, boolean];
  energizedLabel?: string;
  offlineLabel?: string;
  onToggleSwitches: (next: [boolean, boolean, boolean]) => boolean;
  onClose: () => void;
}

export const BreakerModal: React.FC<BreakerModalProps> = ({
  initialSwitches,
  title = 'Service Spine Breaker Cabinet',
  description = 'Configure the three main relays to energize the connected hospital circuit.',
  solution = [true, false, true],
  energizedLabel = 'Main Relay: ENERGIZED',
  offlineLabel = 'Main Relay: STANDBY',
  onToggleSwitches,
  onClose,
}) => {
  const isSolved = (vals: [boolean, boolean, boolean]) =>
    vals[0] === solution[0] && vals[1] === solution[1] && vals[2] === solution[2];

  const [switches, setSwitches] = useState<[boolean, boolean, boolean]>(initialSwitches);
  const [energized, setEnergized] = useState(isSolved(initialSwitches));

  const flip = (idx: 0 | 1 | 2) => {
    const next: [boolean, boolean, boolean] = [...switches] as [boolean, boolean, boolean];
    next[idx] = !next[idx];
    setSwitches(next);
    const solved = onToggleSwitches(next);
    setEnergized(solved);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060807]/92 p-3 sm:p-4 text-[#E6EFE7]">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto vhs-scroll border border-[#242D26] bg-[#0A0D0B] p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#1E2620] pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#52c844] shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#E8FCE5]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-[#8E9B90] hover:text-white shrink-0"
            aria-label="Close breaker panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#8E9B90]">{description}</p>

        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {(['Relay I', 'Relay II', 'Relay III'] as const).map((name, idx) => {
            const on = switches[idx];
            return (
              <button
                key={name}
                type="button"
                onClick={() => flip(idx as 0 | 1 | 2)}
                className={`flex min-h-[120px] flex-col items-center justify-between border p-2.5 sm:p-4 transition-colors ${
                  on
                    ? 'border-[#52c844] bg-[#121814] text-[#E8FCE5]'
                    : 'border-[#242D26] bg-[#060807] text-[#8E9B90] hover:border-[#52c844]/60'
                }`}
              >
                <span className="font-mono-osd text-[11px] sm:text-xs">{name}</span>
                <div className="my-2 flex h-14 w-7 flex-col justify-between border border-[#242D26] bg-black p-1">
                  <div className={`h-5 w-full ${on ? 'bg-[#52c844]' : 'bg-transparent'}`} />
                  <div className={`h-5 w-full ${!on ? 'bg-[#4B5E4E]' : 'bg-transparent'}`} />
                </div>
                <span
                  className={`font-mono-osd text-[11px] sm:text-xs font-semibold ${
                    on ? 'text-[#52c844]' : 'text-[#8E9B90]'
                  }`}
                >
                  {on ? 'UP / ON' : 'DN / OFF'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-[#1E2620] pt-4">
          <span className={`font-mono-osd text-xs ${energized ? 'text-[#52c844]' : 'text-[#B8F2B0]'}`}>
            {energized ? energizedLabel : offlineLabel}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] border border-[#52c844] bg-[#52c844] px-5 py-2 font-mono-osd text-xs font-semibold text-[#060807] hover:bg-[#9be890]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

interface PauseModalProps {
  isFullscreen: boolean;
  canFullscreen: boolean;
  onToggleFullscreen: () => void;
  onResume: () => void;
  onOpenDiary: () => void;
  onOpenSettings: () => void;
  onQuitToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isFullscreen,
  canFullscreen,
  onToggleFullscreen,
  onResume,
  onOpenDiary,
  onOpenSettings,
  onQuitToTitle,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onResume();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onResume]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060807]/90 p-3 sm:p-4 text-[#E6EFE7]">
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto vhs-scroll border border-[#242D26] bg-[#0A0D0B] p-5 sm:p-6 space-y-4">
        <div className="border-b border-[#1E2620] pb-3">
          <div className="font-mono-osd text-xs text-[#52c844]">SURVEY PAUSED</div>
          <h2 className="font-display text-3xl font-semibold text-[#E8FCE5]">
            Wretchwood State Hospital
          </h2>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="min-h-[48px] border border-[#52c844] bg-[#52c844] px-4 py-2.5 text-sm font-semibold text-[#060807] hover:bg-[#9be890]"
          >
            Resume Survey
          </button>
          <button
            type="button"
            onClick={onOpenDiary}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#242D26] bg-[#121814] px-4 py-2.5 text-sm text-[#DDFBE0] hover:border-[#52c844] hover:text-white"
          >
            <BookOpen className="h-4 w-4 text-[#52c844]" />
            Notebook
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#242D26] bg-[#121814] px-4 py-2.5 text-sm text-[#DDFBE0] hover:border-[#52c844] hover:text-white"
          >
            <Settings className="h-4 w-4 text-[#52c844]" />
            Settings
          </button>
          {canFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#242D26] bg-[#121814] px-4 py-2.5 text-sm text-[#DDFBE0] hover:border-[#52c844] hover:text-white"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-4 w-4" />
                  Exit Fullscreen
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4" />
                  Enter Fullscreen
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onQuitToTitle}
            className="min-h-[44px] border border-[#1E2620] px-4 py-2 text-xs font-mono-osd text-[#8E9B90] hover:border-[#242D26] hover:text-[#E8FCE5]"
          >
            Exit to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  settings: GameSettings;
  directorsPass: boolean;
  hardwareShadowsSupported?: boolean;
  onCalibrationPing: (side: 'left' | 'right' | 'center') => void;
  onRedeemDirectorCode: (code: string) => boolean;
  onDisableDirectorsPass: () => void;
  onReplayLoadingScreens?: () => void;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  directorsPass,
  hardwareShadowsSupported = true,
  onCalibrationPing,
  onRedeemDirectorCode,
  onDisableDirectorsPass,
  onReplayLoadingScreens,
  onChange,
  onClose,
}) => {
  const [testedSide, setTestedSide] = useState<string | null>(null);

  const handleTest = (side: 'left' | 'right' | 'center') => {
    onCalibrationPing(side);
    setTestedSide(
      side === 'left'
        ? 'Left channel calibrated'
        : side === 'right'
          ? 'Right channel calibrated'
          : 'Center depth calibrated'
    );
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060807]/92 p-3 sm:p-4 text-[#E6EFE7]">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto vhs-scroll border border-[#242D26] bg-[#0A0D0B] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#1E2620] pb-3">
          <h2 className="font-display text-2xl font-semibold text-[#E8FCE5]">Betamovie Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-[#8E9B90] hover:text-white"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          <div className="space-y-2 border-b border-[#1E2620] pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-osd text-xs">
              <span className="text-[#E8FCE5]">Pace Preset</span>
              <span className="text-[#52c844]">
                {DIFFICULTY_CONFIG[settings.difficulty].label}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Pace Preset">
              {DIFFICULTY_ORDER.map((mode) => {
                const cfg = DIFFICULTY_CONFIG[mode];
                const active = settings.difficulty === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChange({ ...settings, difficulty: mode })}
                    className={`min-h-[44px] border px-2.5 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#52c844] bg-[#52c844] font-semibold text-[#060807]'
                        : 'border-[#242D26] bg-[#121814] text-[#C4D3C6] hover:border-[#52c844]/65 hover:text-white'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 border-b border-[#1E2620] pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-osd text-xs">
              <span className="text-[#E8FCE5]">Touch Controls</span>
              <span className="text-[#8E9B90]">
                {settings.touchControls === 'auto'
                  ? 'Automatic on mobile & touch'
                  : settings.touchControls === 'on'
                    ? 'Always visible'
                    : 'Hidden'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Touch Controls">
              {TOUCH_MODE_ORDER.map((mode) => {
                const active = settings.touchControls === mode;
                const label = mode === 'auto' ? 'Auto' : mode === 'on' ? 'Always On' : 'Off';
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChange({ ...settings, touchControls: mode })}
                    className={`min-h-[44px] border px-2.5 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#52c844] bg-[#52c844] font-semibold text-[#060807]'
                        : 'border-[#242D26] bg-[#121814] text-[#C4D3C6] hover:border-[#52c844]/65 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1.5">
            <div className="flex justify-between font-mono-osd text-xs">
              <span>Master Volume</span>
              <span className="text-[#52c844] tabular-nums">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => onChange({ ...settings, masterVolume: Number(e.target.value) })}
              className="w-full accent-[#52c844]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between font-mono-osd text-xs">
              <span>Look Sensitivity</span>
              <span className="text-[#52c844] tabular-nums">
                {settings.mouseSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.1}
              value={settings.mouseSensitivity}
              onChange={(e) => onChange({ ...settings, mouseSensitivity: Number(e.target.value) })}
              className="w-full accent-[#52c844]"
            />
          </label>

          <label
            className={`block space-y-1.5 ${
              directorsPass && settings.rawVisuals ? 'opacity-45' : ''
            }`}
          >
            <div className="flex justify-between font-mono-osd text-xs">
              <span>
                Betamax Magnetic Grain
                {directorsPass && settings.rawVisuals ? ' (Off in Raw Mode)' : ''}
              </span>
              <span className="text-[#52c844] tabular-nums">
                {Math.round(settings.vhsGrain * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.4}
              step={0.05}
              disabled={directorsPass && settings.rawVisuals}
              value={settings.vhsGrain}
              onChange={(e) => onChange({ ...settings, vhsGrain: Number(e.target.value) })}
              className="w-full accent-[#52c844] disabled:cursor-not-allowed"
            />
          </label>

          <label
            className={`flex min-h-[44px] items-center justify-between border-t border-[#1E2620] pt-3 ${
              directorsPass && settings.rawVisuals ? 'opacity-45' : ''
            }`}
          >
            <div>
              <div className="text-sm font-medium text-[#E8FCE5]">Reduced Flash &amp; Motion</div>
              <div className="text-xs text-[#8E9B90]">
                Disables camera turn bank &amp; tape tracking tears
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.reducedFlash}
              disabled={directorsPass && settings.rawVisuals}
              onChange={(e) => onChange({ ...settings, reducedFlash: e.target.checked })}
              className="h-5 w-5 accent-[#52c844]"
            />
          </label>

          <div
            className={`flex items-center justify-between gap-3 border-t border-[#1E2620] pt-3.5 ${
              !hardwareShadowsSupported ? 'opacity-65' : ''
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#E8FCE5]">Realistic Shadows (Soft High)</div>
              <div className="mt-0.5 text-xs text-[#8E9B90]">
                {hardwareShadowsSupported
                  ? 'Soft multi-light shadows for nearby ceiling fixtures and camcorder beam'
                  : 'Requires hardware WebGL GPU acceleration (disabled on software renderers for smooth FPS)'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hardwareShadowsSupported && settings.realisticShadows}
              disabled={!hardwareShadowsSupported}
              onClick={() =>
                onChange({ ...settings, realisticShadows: !settings.realisticShadows })
              }
              className={`min-h-[44px] border px-3 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 ${
                !hardwareShadowsSupported
                  ? 'border-[#1E2620] bg-[#0C110D] text-[#5B6B5E] cursor-not-allowed'
                  : settings.realisticShadows
                    ? 'border-[#52c844] bg-[#52c844] font-semibold text-[#060807] hover:bg-[#9be890]'
                    : 'border-[#242D26] bg-[#121814] text-[#DDFBE0] hover:border-[#52c844] hover:text-white'
              }`}
            >
              {!hardwareShadowsSupported
                ? 'HW GPU ONLY'
                : settings.realisticShadows
                  ? 'ON · HIGH'
                  : 'OFF'}
            </button>
          </div>

          {directorsPass && (
            <div className="flex items-center justify-between gap-3 border-t border-[#1E2620] pt-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-[#E8FCE5]">
                  <span>Raw Realistic Visuals</span>
                  <span className="font-mono-osd text-[10px] text-[#52c844]">· PASS</span>
                </div>
                <div className="mt-0.5 text-xs text-[#8E9B90]">
                  Disables Betamax chroma bleed, scanlines &amp; HUD overlays for clean 3D
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.rawVisuals}
                onClick={() => onChange({ ...settings, rawVisuals: !settings.rawVisuals })}
                className={`min-h-[44px] border px-3 py-2 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 ${
                  settings.rawVisuals
                    ? 'border-[#52c844] bg-[#52c844] font-semibold text-[#060807] hover:bg-[#9be890]'
                    : 'border-[#242D26] bg-[#121814] text-[#DDFBE0] hover:border-[#52c844] hover:text-white'
                }`}
              >
                {settings.rawVisuals ? 'ON · RAW' : 'OFF · BETA'}
              </button>
            </div>
          )}

          <div className="space-y-2.5 border-t border-[#1E2620] pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E8FCE5]">
                <Headphones className="h-4 w-4 text-[#52c844] shrink-0" />
                <span>Binaural 3D Audio · Headphones Recommended</span>
              </div>
              <span className="font-mono-osd text-[10px] text-[#9be890]">HRTF STEREO</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleTest('left')}
                className="inline-flex min-h-[44px] items-center gap-1.5 border border-[#242D26] bg-[#121814] px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Left
              </button>
              <button
                type="button"
                onClick={() => handleTest('center')}
                className="inline-flex min-h-[44px] items-center gap-1.5 border border-[#242D26] bg-[#121814] px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] whitespace-nowrap shrink-0"
              >
                Center
              </button>
              <button
                type="button"
                onClick={() => handleTest('right')}
                className="inline-flex min-h-[44px] items-center gap-1.5 border border-[#242D26] bg-[#121814] px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Right
              </button>
              {testedSide && (
                <span className="font-mono-osd text-[11px] text-[#52c844]">{testedSide}</span>
              )}
            </div>
          </div>

          <div className="border-t border-[#1E2620] pt-3">
            <DirectorsPassBox
              active={directorsPass}
              onRedeemCode={onRedeemDirectorCode}
              onDisable={onDisableDirectorsPass}
              onReplayLoadingScreens={onReplayLoadingScreens}
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-[#1E2620] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] border border-[#52c844] bg-[#52c844] px-5 py-2 font-mono-osd text-xs font-semibold text-[#060807] hover:bg-[#9be890]"
          >
            Save &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
};

interface SurveyCompleteModalProps {
  entriesFound: number;
  totalEntries: number;
  timeSeconds: number;
  doorsUnlocked: number;
  onKeepExploring: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SurveyCompleteModal: React.FC<SurveyCompleteModalProps> = ({
  entriesFound,
  totalEntries,
  timeSeconds,
  doorsUnlocked,
  onKeepExploring,
  onRestart,
  onQuitToTitle,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060807]/94 p-3 sm:p-4 text-[#E6EFE7]">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto vhs-scroll border border-[#242D26] bg-[#0A0D0B] p-6 space-y-5">
        <div className="border-b border-[#1E2620] pb-3 space-y-1">
          <div className="font-mono-osd text-xs tracking-widest text-[#52c844]">
            WRETCHWOOD HOSPITAL · SURVEY COMPLETE
          </div>
          <h2 className="font-display text-3xl font-semibold text-[#E8FCE5]">
            Hospital Survey Logged
          </h2>
          <p className="text-xs leading-relaxed text-[#8E9B90]">
            Field survey footage and notebook findings recorded across Wretchwood State Hospital.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono-osd text-center">
          <div className="border border-[#242D26] bg-[#0C110D] p-3">
            <div className="text-[10px] text-[#8E9B90]">TAPE TIME</div>
            <div className="mt-1 text-base font-semibold text-[#E8FCE5] tabular-nums">
              {formatDuration(timeSeconds)}
            </div>
          </div>
          <div className="border border-[#242D26] bg-[#0C110D] p-3">
            <div className="text-[10px] text-[#8E9B90]">NOTEBOOK</div>
            <div className="mt-1 text-base font-semibold text-[#B8F2B0] tabular-nums">
              {entriesFound}/{totalEntries}
            </div>
          </div>
          <div className="border border-[#242D26] bg-[#0C110D] p-3">
            <div className="text-[10px] text-[#8E9B90]">DOORS</div>
            <div className="mt-1 text-base font-semibold text-[#52c844] tabular-nums">
              {doorsUnlocked}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onKeepExploring}
            className="min-h-[48px] border border-[#52c844] bg-[#52c844] px-4 py-2.5 font-mono-osd text-xs font-semibold text-[#060807] hover:bg-[#9be890]"
          >
            Continue Exploring
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="min-h-[44px] border border-[#242D26] bg-[#121814] px-4 py-2.5 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:text-white"
          >
            Start New Survey
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="min-h-[44px] border border-[#1E2620] px-4 py-2 font-mono-osd text-xs text-[#8E9B90] hover:border-[#242D26] hover:text-[#E8FCE5]"
          >
            Exit to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};

interface ElevatorModalProps {
  elevatorKind: 'patient' | 'freight';
  currentZone: ZoneId;
  onPlaySound: (kind: UiSoundKind) => void;
  onSelectDestination: (targetZone: ZoneId) => void;
  onClose: () => void;
}

interface ElevatorFloorStop {
  zone: ZoneId;
  code: string;
  hotkey: string;
  title: string;
  subtitle: string;
}

const PATIENT_STOPS: ElevatorFloorStop[] = [
  {
    zone: 'third_floor',
    code: '3F',
    hotkey: '3',
    title: 'Third Floor — Executive Penthouse',
    subtitle: 'Rotunda, Boardroom 302, Medical Library 304, Storage 305, Staff & Auditorium Wings',
  },
  {
    zone: 'second_floor',
    code: '2F',
    hotkey: '2',
    title: 'Second Floor — Surgery, Chapel & Admin',
    subtitle: 'Hospital Chapel 208 & Office, OR-1 / Room Z, Nursing Admin 203, Suite 204, OB & Mental Ward',
  },
  {
    zone: 'first_floor',
    code: '1F',
    hotkey: '1',
    title: 'First Floor — Grand Lobby',
    subtitle: 'Main Waiting Hall, Emergency Dept, Outpatient Clinics & Inpatient Wing',
  },
];

const FREIGHT_STOPS: ElevatorFloorStop[] = [
  {
    zone: 'third_floor',
    code: '3F',
    hotkey: '3',
    title: 'Third Floor — Machine & Service Hall',
    subtitle: 'Elevator Machine Room, HVAC Penthouse & Executive Gallery Rear Access',
  },
  {
    zone: 'second_floor',
    code: '2F',
    hotkey: '2',
    title: 'Second Floor — Freight & Supply Staging Bay',
    subtitle: 'Central Freight Staging (Room 202), Psychiatry East & Nursing Admin Suite 203',
  },
  {
    zone: 'first_floor',
    code: '1F',
    hotkey: '1',
    title: 'First Floor — Forensic Wing and Doctors Lounge Airlock',
    subtitle: 'Radiology, Blood Bank, 8-Bed ICU & Detention Access',
  },
  {
    zone: 'basement_service',
    code: 'B1-E',
    hotkey: 'B',
    title: 'Sub-Level B1-East — Supply & Freight',
    subtitle: 'Central Supply, Microfilm Vault & Bulkhead Corridor (Post-Mortem Annex)',
  },
];

export const ElevatorModal: React.FC<ElevatorModalProps> = ({
  elevatorKind,
  currentZone,
  onPlaySound,
  onSelectDestination,
  onClose,
}) => {
  const stops = elevatorKind === 'patient' ? PATIENT_STOPS : FREIGHT_STOPS;
  const activeZone: ZoneId =
    elevatorKind === 'freight' && currentZone === 'forensic_wing' ? 'first_floor' : currentZone;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const upper = e.key.toUpperCase();
      const match = stops.find((s) => s.hotkey === upper || (upper === '0' && s.hotkey === 'B'));
      if (match) {
        e.preventDefault();
        e.stopPropagation();
        if (match.zone === activeZone) {
          onPlaySound('click');
          onClose();
        } else {
          onPlaySound('keypad_beep');
          onSelectDestination(match.zone);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeZone, onClose, onPlaySound, onSelectDestination, stops]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060807]/92 p-3 sm:p-4 text-[#E6EFE7]">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto vhs-scroll border border-[#242D26] bg-[#0A0D0B] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#1E2620] pb-3">
          <div className="flex items-center gap-2.5">
            <ArrowUpDown className="h-4 w-4 text-[#52c844]" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#E8FCE5]">
                {elevatorKind === 'patient'
                  ? 'Patient Service Elevator No. 2'
                  : 'Large Freight & Service Hoist'}
              </h2>
              <p className="font-mono-osd text-[10px] tracking-wider text-[#8E9B90]">
                {elevatorKind === 'patient'
                  ? '3-STOP CAR PANEL · 1F · 2F · 3F'
                  : '4-STOP FREIGHT PANEL · B1-E · 1F · 2F · 3F'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-[#8E9B90] hover:text-white"
            aria-label="Close elevator panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {stops.map((stop) => {
            const isCurrent = stop.zone === activeZone;
            return (
              <button
                key={stop.code}
                type="button"
                onClick={() => {
                  if (isCurrent) {
                    onPlaySound('click');
                    onClose();
                  } else {
                    onPlaySound('keypad_beep');
                    onSelectDestination(stop.zone);
                  }
                }}
                className={`w-full min-h-[56px] flex items-center gap-3.5 border p-3 text-left transition-colors ${
                  isCurrent
                    ? 'border-[#52c844] bg-[#52c844]/14'
                    : 'border-[#242D26] bg-[#101511] hover:border-[#52c844] hover:bg-[#161F18]'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 font-mono-osd text-sm font-bold tracking-tight ${
                    isCurrent
                      ? 'border-[#52c844] bg-[#52c844] text-[#060807] shadow-[0_0_12px_rgba(82,200,68,0.45)]'
                      : 'border-[#3B4B3E] bg-[#0A0D0B] text-[#DDFBE0]'
                  }`}
                >
                  {stop.code}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#E8FCE5] truncate">
                      {stop.title}
                    </span>
                    <span
                      className={`font-mono-osd text-[10px] px-1.5 py-0.5 shrink-0 ${
                        isCurrent
                          ? 'bg-[#52c844]/20 text-[#9be890]'
                          : 'border border-[#242D26] text-[#8E9B90]'
                      }`}
                    >
                      {isCurrent ? 'CURRENT' : 'SELECT'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#8E9B90]">
                    {stop.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <p className="text-center font-mono-osd text-[10px] text-[#6B7A6D]">
          Select destination floor or tap Cancel
        </p>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  cause: string;
  onRetry: () => void;
  onQuitToTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  cause,
  onRetry,
  onQuitToTitle,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#140304]/92 p-4 text-[#E8E6E1]">
      <div className="w-full max-w-sm border border-[#7F1D1D] bg-[#090B0E] p-6 space-y-5 shadow-[0_0_50px_rgba(185,28,28,0.35)]">
        <div className="border-b border-[#2A1215] pb-3.5 space-y-1.5">
          <div className="font-mono-osd text-xs tracking-[0.2em] text-[#E53935]">
            SIGNAL LOST · CRITICAL TRAUMA
          </div>
          <h2 className="font-display text-3xl font-semibold text-white">
            Tape Recording Ended
          </h2>
          <p className="text-xs leading-relaxed text-[#D1D5DB]">{cause}</p>
        </div>

        <p className="border-l-2 border-[#E53935]/70 pl-3 text-xs leading-relaxed text-[#9CA3AF]">
          Turn off personal lights in unlit rooms to hide from the Surgeon, or shut doors behind you to break pursuit.
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[48px] border border-[#E53935] bg-[#E53935] px-4 py-2.5 font-mono-osd text-xs font-semibold text-white hover:bg-[#DC2626] whitespace-nowrap shrink-0"
          >
            Retry Checkpoint
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="min-h-[44px] border border-[#242D26] bg-[#121814] px-4 py-2.5 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
};
