import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, Volume2 } from 'lucide-react';
import { UiSoundKind } from '../game/binauralAudio';
import { LoadingProgress } from '../game/types';

type SplashStage =
  | 'preload'
  | 'studio'
  | 'gap-1'
  | 'presents'
  | 'gap-2'
  | 'title'
  | 'fade-out';

const QW_LOGO_SRC = '/assets/brand/qw_games_logo.png';
const GAME_LOGO_SRC = '/assets/brand/wretchwood_logo.png';

interface SplashLoadingScreenProps {
  loadingProgress: LoadingProgress;
  onUnlockAudio: () => Promise<boolean>;
  onPlaySound: (kind: UiSoundKind) => void;
  onComplete: () => void;
}

function preloadBrandImage(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(
          () => resolve(true),
          () => resolve(true)
        );
      } else {
        resolve(true);
      }
    };
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

export const SplashLoadingScreen: React.FC<SplashLoadingScreenProps> = ({
  loadingProgress,
  onUnlockAudio,
  onPlaySound,
  onComplete,
}) => {
  const [stage, setStage] = useState<SplashStage>('preload');
  const [titleMinHoldDone, setTitleMinHoldDone] = useState(false);
  const [titleFailsafeDone, setTitleFailsafeDone] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [qwLogoFailed, setQwLogoFailed] = useState(false);
  const [gameLogoFailed, setGameLogoFailed] = useState(false);

  const stageRef = useRef<SplashStage>('preload');
  const finishedRef = useRef(false);
  const studioStingPlayedRef = useRef(false);
  const titleStingPlayedRef = useRef(false);

  const triggerStageAudio = useCallback(
    async (activeStage: SplashStage) => {
      const running = await onUnlockAudio();
      if (finishedRef.current) return;
      setAudioUnlocked(running);
      if (!running) return;

      const current = stageRef.current;
      const targetStage = current === 'fade-out' ? activeStage : current;
      if (targetStage === 'studio' && !studioStingPlayedRef.current) {
        studioStingPlayedRef.current = true;
        onPlaySound('splash_studio_hum');
      } else if (targetStage === 'title' && !titleStingPlayedRef.current) {
        titleStingPlayedRef.current = true;
        onPlaySound('splash_title_sting');
      }
    },
    [onPlaySound, onUnlockAudio]
  );

  const beginFadeOutAndFinish = useCallback(
    (fadeDelayMs: number) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      stageRef.current = 'fade-out';
      setStage('fade-out');
      window.setTimeout(() => {
        onComplete();
      }, fadeDelayMs);
    },
    [onComplete]
  );

  const skipSequence = useCallback(() => {
    if (finishedRef.current) return;
    void onUnlockAudio().then((running) => {
      if (running) {
        onPlaySound('click');
      }
    });
    beginFadeOutAndFinish(600);
  }, [beginFadeOutAndFinish, onPlaySound, onUnlockAudio]);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];

    void onUnlockAudio().then((running) => {
      if (!finishedRef.current && running) {
        setAudioUnlocked(true);
      }
    });

    const startTimeline = () => {
      if (cancelled || finishedRef.current) return;

      const schedule = (fn: () => void, delayMs: number) => {
        const id = window.setTimeout(() => {
          if (!cancelled && !finishedRef.current) fn();
        }, delayMs);
        timers.push(id);
      };

      stageRef.current = 'studio';
      setStage('studio');
      void triggerStageAudio('studio');

      schedule(() => {
        stageRef.current = 'gap-1';
        setStage('gap-1');
      }, 6400);

      schedule(() => {
        stageRef.current = 'presents';
        setStage('presents');
      }, 6950);

      schedule(() => {
        stageRef.current = 'gap-2';
        setStage('gap-2');
      }, 12250);

      schedule(() => {
        stageRef.current = 'title';
        setStage('title');
        void triggerStageAudio('title');

        schedule(() => {
          setTitleMinHoldDone(true);
        }, 3200);

        schedule(() => {
          setTitleFailsafeDone(true);
        }, 16000);
      }, 12800);
    };

    const preloadPromise = Promise.all([
      preloadBrandImage(QW_LOGO_SRC).then((ok) => {
        if (!cancelled && !ok) setQwLogoFailed(true);
      }),
      preloadBrandImage(GAME_LOGO_SRC).then((ok) => {
        if (!cancelled && !ok) setGameLogoFailed(true);
      }),
    ]);

    const maxPreloadWait = new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, 1600);
      timers.push(id);
    });

    void Promise.race([preloadPromise, maxPreloadWait]).then(startTimeline);

    return () => {
      cancelled = true;
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [onUnlockAudio, triggerStageAudio]);

  useEffect(() => {
    if (stage !== 'title') return;
    if (!titleMinHoldDone) return;
    if (!loadingProgress.isComplete && !titleFailsafeDone) return;

    const settleId = window.setTimeout(() => {
      beginFadeOutAndFinish(1600);
    }, 450);

    return () => window.clearTimeout(settleId);
  }, [beginFadeOutAndFinish, loadingProgress.isComplete, stage, titleFailsafeDone, titleMinHoldDone]);

  useEffect(() => {
    const handleUnlockGesture = () => {
      void triggerStageAudio(stageRef.current);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        skipSequence();
        return;
      }
      handleUnlockGesture();
    };

    window.addEventListener('pointerdown', handleUnlockGesture, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handleUnlockGesture);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [skipSequence, triggerStageAudio]);

  return (
    <div
      onClick={() => void triggerStageAudio(stageRef.current)}
      className={`fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] flex-col justify-between overflow-hidden bg-black transition-opacity duration-[1600ms] ease-in-out ${
        stage === 'fade-out' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="region"
      aria-label="Wretchwood loading sequence"
    >
      <div className="h-10 shrink-0 sm:h-12" aria-hidden="true" />

      <div className="relative z-10 flex min-h-0 flex-1 w-full items-center justify-center px-6 py-2">
        {stage === 'studio' && (
          <div className="animate-slow-studio relative flex max-h-full max-w-full flex-col items-center justify-center text-center">
            <div
              className="pointer-events-none absolute inset-[-28%] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(96, 224, 80, 0.2) 0%, rgba(32, 92, 12, 0.1) 46%, rgba(0, 0, 0, 0) 74%)',
              }}
              aria-hidden="true"
            />

            {!qwLogoFailed ? (
              <img
                src={QW_LOGO_SRC}
                alt="QuestWire Games"
                referrerPolicy="no-referrer"
                onError={() => setQwLogoFailed(true)}
                className="relative h-auto w-auto max-h-[min(38dvh,290px)] max-w-[min(78vw,420px)] select-none object-contain"
                style={{
                  filter:
                    'brightness(2.8) contrast(1.1) saturate(1.2) drop-shadow(0 0 22px rgba(96, 224, 80, 0.55))',
                }}
              />
            ) : (
              <div className="relative space-y-1 font-mono-osd tracking-[0.28em] text-[#66e056]">
                <div className="text-2xl font-semibold sm:text-4xl">QUESTWIRE</div>
                <div className="text-sm text-[#4ab53d] sm:text-base">GAMES</div>
              </div>
            )}
          </div>
        )}

        {stage === 'presents' && (
          <div className="animate-slow-presents relative flex max-h-full max-w-full flex-col items-center justify-center text-center">
            <p className="font-display text-xl tracking-[0.42em] text-[#98C492] uppercase sm:text-2xl">
              Presents
            </p>
          </div>
        )}

        {(stage === 'title' || stage === 'fade-out') && (
          <div className="animate-slow-fade-in relative flex max-h-full max-w-full flex-col items-center justify-center text-center">
            <div
              className="animate-halo-pulse pointer-events-none absolute inset-[-24%] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(82, 200, 68, 0.22) 0%, rgba(18, 52, 12, 0.12) 48%, rgba(0, 0, 0, 0) 76%)',
              }}
              aria-hidden="true"
            />

            <div className="animate-phosphor-breath relative flex items-center justify-center">
              {!gameLogoFailed ? (
                <img
                  src={GAME_LOGO_SRC}
                  alt="WRETCHWOOD"
                  referrerPolicy="no-referrer"
                  onError={() => setGameLogoFailed(true)}
                  className="relative h-auto w-auto max-h-[min(48dvh,380px)] max-w-[min(88vw,620px)] select-none object-contain"
                  style={{
                    filter:
                      'drop-shadow(0 0 28px rgba(82, 200, 68, 0.45)) drop-shadow(0 0 56px rgba(42, 130, 32, 0.25))',
                  }}
                />
              ) : (
                <h1 className="font-display relative text-5xl font-bold tracking-[0.18em] text-[#52c844] sm:text-7xl">
                  WRETCHWOOD
                </h1>
              )}
            </div>

            <p className="relative mt-[clamp(0.5rem,1.8dvh,1.1rem)] font-mono-osd text-[11px] tracking-[0.24em] text-[#88A885] tabular-nums">
              {loadingProgress.label}
            </p>
          </div>
        )}
      </div>

      <div className="relative z-20 flex shrink-0 w-full items-center justify-between gap-4 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:px-8 sm:pb-6">
        <div className="min-w-0">
          {!audioUnlocked && (
            <span className="inline-flex items-center gap-2 font-mono-osd text-[10px] sm:text-[11px] tracking-[0.14em] text-[#7D8A7E]">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#52c844]" aria-hidden="true" />
              CLICK ANYWHERE FOR AUDIO
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            skipSequence();
          }}
          className="inline-flex min-h-[44px] items-center gap-2 border border-[#242D26] bg-[#060807]/90 px-4 py-2 font-mono-osd text-xs uppercase tracking-[0.16em] text-[#B8C4B9] transition-colors hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
        >
          <span>Skip</span>
          <FastForward className="h-3.5 w-3.5 text-[#52c844]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
