import React, { useState } from 'react';
import {
  Keyboard,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { UiSoundKind } from '../game/binauralAudio';
import { DIFFICULTY_CONFIG, DIFFICULTY_ORDER } from '../game/storyData';
import { DifficultyMode } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  difficulty: DifficultyMode;
  isFullscreen: boolean;
  canFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSelectDifficulty: (mode: DifficultyMode) => void;
  onStartNew: () => void;
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onPlayUiSound: (kind: UiSoundKind) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  difficulty,
  isFullscreen,
  canFullscreen,
  onToggleFullscreen,
  onSelectDifficulty,
  onStartNew,
  onResume,
  onOpenSettings,
  onOpenControls,
  onPlayUiSound,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <div className="fixed inset-0 z-20 flex h-[100dvh] w-[100dvw] overflow-hidden text-[#E8E6E1]">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(4, 6, 5, 0.96) 0%, rgba(5, 8, 6, 0.9) 34%, rgba(6, 9, 7, 0.52) 64%, rgba(6, 8, 7, 0.25) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 75% 48%, rgba(0, 0, 0, 0) 15%, rgba(0, 0, 0, 0.72) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="crt-scanlines pointer-events-none absolute inset-0 opacity-20"
        aria-hidden="true"
      />

      <main className="relative z-10 flex h-full max-h-[100dvh] w-full max-w-[560px] flex-col justify-between overflow-y-auto vhs-scroll px-6 pt-[max(0.85rem,env(safe-area-inset-top))] pb-[max(0.85rem,env(safe-area-inset-bottom))] sm:px-10 sm:py-[clamp(0.85rem,2.4dvh,1.75rem)]">
        <div
          className="animate-menu-in shrink-0 space-y-[clamp(0.3rem,0.9dvh,0.65rem)]"
          style={{ animationDelay: '60ms' }}
        >
          <p className="font-mono-osd text-[10px] sm:text-[11px] uppercase tracking-[0.28em] text-[#7D9180]">
            Case Tape · Oct 1984
          </p>

          <h1 className="sr-only">WRETCHWOOD</h1>

          {!logoFailed ? (
            <div className="relative -my-[clamp(0.55rem,1.8dvh,1.35rem)] w-full max-w-[490px]">
              <img
                src="/assets/brand/wretchwood_logo.png"
                alt="WRETCHWOOD"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="animate-phosphor-breath h-auto w-full max-h-[clamp(112px,23dvh,215px)] select-none object-contain object-left"
                style={{
                  filter:
                    'drop-shadow(0 0 26px rgba(82, 200, 68, 0.42)) drop-shadow(0 0 54px rgba(34, 115, 28, 0.22))',
                }}
              />
            </div>
          ) : (
            <div className="font-display text-5xl font-bold tracking-[0.12em] text-[#52c844] sm:text-6xl">
              WRETCHWOOD
            </div>
          )}

          <div className="space-y-0.5 pt-0.5">
            <h2 className="font-display text-[clamp(1.05rem,2.1dvh,1.35rem)] font-semibold tracking-wide text-[#F3EFE6]">
              Wretchwood State Hospital
            </h2>
            <p className="max-w-md text-[11px] sm:text-xs leading-snug text-[#9BA6B2]">
              Four wings sealed after October 1978. Keep the Betamovie rolling and uncover what was buried inside Ward 02.
            </p>
          </div>
        </div>

        <nav
          className="animate-menu-in my-[clamp(0.4rem,1.1dvh,0.95rem)] flex max-w-[420px] shrink-0 flex-col gap-[clamp(0.55rem,1.4dvh,1rem)]"
          style={{ animationDelay: '160ms' }}
          aria-label="Main Menu"
        >
          <div className="flex flex-col gap-2">
            {hasSave && (
              <button
                type="button"
                onClick={() => {
                  onPlayUiSound('tape_insert');
                  onResume();
                }}
                className="group inline-flex min-h-[44px] w-full items-center justify-between gap-3 border border-[#52c844] bg-[#52c844]/16 px-4 py-[clamp(0.5rem,1.1dvh,0.75rem)] text-left transition-all duration-200 hover:translate-x-1 hover:bg-[#52c844] hover:text-black whitespace-nowrap shrink-0"
              >
                <span className="inline-flex items-center gap-3 font-sans text-xs sm:text-sm font-semibold tracking-wide uppercase">
                  <Play className="h-4 w-4 fill-current shrink-0 transition-transform duration-200 group-hover:scale-110" aria-hidden="true" />
                  Continue Tape
                </span>
                <span className="font-mono-osd text-[10px] uppercase tracking-[0.2em] text-[#9be890] group-hover:text-black">
                  Saved
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onPlayUiSound('tape_insert');
                onStartNew();
              }}
              className={`group inline-flex min-h-[44px] w-full items-center justify-between gap-3 border px-4 py-[clamp(0.5rem,1.1dvh,0.75rem)] text-left transition-all duration-200 hover:translate-x-1 whitespace-nowrap shrink-0 ${
                hasSave
                  ? 'border-[#252E27] bg-[#0B0E0C]/90 text-[#EBE6DC] hover:border-[#52c844] hover:bg-[#121814]'
                  : 'border-[#52c844] bg-[#52c844]/16 text-[#E8FCE5] hover:bg-[#52c844] hover:text-black'
              }`}
            >
              <span className="inline-flex items-center gap-3 font-sans text-xs sm:text-sm font-semibold tracking-wide uppercase">
                {hasSave ? (
                  <RotateCcw className="h-4 w-4 shrink-0 text-[#52c844] transition-transform duration-200 group-hover:-rotate-45" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 fill-current shrink-0 transition-transform duration-200 group-hover:scale-110" aria-hidden="true" />
                )}
                New Game
              </span>
              <span className="font-mono-osd text-[10px] uppercase tracking-[0.2em] opacity-70">
                1984
              </span>
            </button>
          </div>

          <div className="space-y-1.5 border-t border-[#18201A] pt-[clamp(0.55rem,1.4dvh,0.9rem)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-osd text-[11px] uppercase tracking-[0.2em] text-[#8E9B90]">
                Difficulty
              </span>
              <span className="font-mono-osd text-[11px] text-[#52c844]">
                {DIFFICULTY_CONFIG[difficulty].label}
              </span>
            </div>

            <div
              className="grid grid-cols-3 gap-1.5"
              role="radiogroup"
              aria-label="Difficulty"
            >
              {DIFFICULTY_ORDER.map((mode) => {
                const cfg = DIFFICULTY_CONFIG[mode];
                const active = difficulty === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      onPlayUiSound('click');
                      onSelectDifficulty(mode);
                    }}
                    className={`min-h-[44px] border px-2 py-1.5 font-mono-osd text-xs transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#52c844] bg-[#52c844]/18 font-semibold text-[#DDFBE0]'
                        : 'border-[#1F2721] bg-[#0A0D0B]/90 text-[#9BA6B2] hover:border-[#3E5241] hover:text-white'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] leading-snug text-[#7D8980]">
              {DIFFICULTY_CONFIG[difficulty].shortDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#18201A] pt-[clamp(0.55rem,1.4dvh,0.9rem)]">
            <button
              type="button"
              onClick={() => {
                onPlayUiSound('click');
                onOpenControls();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border border-[#242D26] bg-[#0A0D0B]/90 px-4 py-2 font-mono-osd text-xs text-[#D1D5DB] transition-colors hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
            >
              <Keyboard className="h-4 w-4 text-[#52c844] shrink-0" aria-hidden="true" />
              <span>Controls</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onPlayUiSound('click');
                onOpenSettings();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border border-[#242D26] bg-[#0A0D0B]/90 px-4 py-2 font-mono-osd text-xs text-[#D1D5DB] transition-colors hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
            >
              <Settings className="h-4 w-4 text-[#52c844] shrink-0" aria-hidden="true" />
              <span>Settings</span>
            </button>

            {canFullscreen && (
              <button
                type="button"
                onClick={() => {
                  onPlayUiSound('click');
                  onToggleFullscreen();
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border border-[#242D26] bg-[#0A0D0B]/90 px-3 py-2 font-mono-osd text-xs text-[#D1D5DB] transition-colors hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </nav>

        <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-[#161D18] pt-2.5">
          <span className="font-mono-osd text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-[#5B695D]">
            QuestWire Games
          </span>
          <span className="font-mono-osd text-[10px] sm:text-[11px] text-[#5B695D]">
            Headphones Recommended
          </span>
        </footer>
      </main>
    </div>
  );
};
