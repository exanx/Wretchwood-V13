/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CamcorderHUD } from './components/CamcorderHUD';
import { ControlsModal } from './components/ControlsModal';
import { Diary3DModal } from './components/Diary3DModal';
import { PaperInspectModal } from './components/PaperInspectModal';
import {
  BreakerModal,
  ElevatorModal,
  GameOverModal,
  KeypadModal,
  PauseModal,
  SettingsModal,
  SurveyCompleteModal,
} from './components/PuzzleModals';
import { SplashLoadingScreen } from './components/SplashLoadingScreen';
import { TitleScreen } from './components/TitleScreen';
import { TouchControlsOverlay } from './components/TouchControlsOverlay';
import { GameEngine } from './game/GameEngine';
import { UiSoundKind } from './game/binauralAudio';
import {
  DEFAULT_SETTINGS,
  DIARY_ENTRIES,
  DIRECTORS_PASS_STORAGE_KEY,
  normalizeDifficulty,
  normalizeTouchControls,
  PAPER_INSPECT_SPECS,
  SAVE_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
} from './game/storyData';
import { ActiveModal, GameSettings, HudSnapshot, LoadingProgress } from './game/types';
import { useFullscreen } from './hooks/useFullscreen';

const INITIAL_HUD: HudSnapshot = {
  isPlaying: false,
  isPaused: false,
  pointerLocked: false,
  zone: 'first_floor',
  zoneTitle: 'Wretchwood State Hospital — First Floor (1F)',
  areaLabel: 'Main Hospital Waiting Hall · Lobby',
  battery: 100,
  spareCells: 3,
  flashlightOn: true,
  hasHeavyTorch: false,
  heavyTorchOn: false,
  nightVisionOn: false,
  lowLightWarning: false,
  directorsPass: false,
  directorCheatsActive: false,
  rawVisuals: false,
  zoomLevel: 1.0,
  stamina: 100,
  elapsedTapeSeconds: 0,
  targetPrompt: null,
  targetSubPrompt: null,
  objectiveWhisper: '',
  tasks: [],
  inventoryKeys: [],
  sequence1Completed: false,
  whisperText: null,
  collectedDiaryCount: 0,
  totalDiaryCount: DIARY_ENTRIES.length,
  diaryCategoryCounts: {
    log: 0,
    map: 0,
    picture: 0,
    item: 0,
  },
  cutBanner: null,
  prologueActive: false,
  prologueCaption: null,
  chapterCard: null,
  onboardingTip: null,
  isReloadingBattery: false,
  batteryReloadProgress: 0,
  difficulty: 'easy',
  generatorOn: false,
  servicePowerOn: false,
  autopsyUnlocked: false,
  playerHits: 0,
  maxPlayerHits: 2,
  healthPercent: 100,
  bloodVignette: 0,
  isCrouching: false,
  isHiddenInLocker: false,
  isUnderCover: false,
  isHoldingBreath: false,
  breathMeter: 100,
  breathStabilized: true,
  noiseDb: 28,
  notebookUnread: false,
  hauntPhase: 'dormant',
  hauntWarningText: null,
  surgeonProximity: 0,
  hardwareShadowsSupported: true,
  hasCrucifix: false,
  crucifixHeld: false,
  crucifixCooldown: 0,
  crucifixBanishedTimer: 0,
  directorSurgeonMode: 'floor',
  directorSurgeonChase: false,
  surgeonOnCeiling: false,
  inCorridorLoop: false,
  loopStage: 0,
  hasSuitesKey: false,
  hasChapelCrucifix: false,
  lighterOn: false,
  objectiveBearingDeg: null,
};

function detectMobileOrTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touchPoints = (navigator.maxTouchPoints ?? 0) > 0;
  const hasTouchEvent = 'ontouchstart' in window;
  const compactViewport = window.innerWidth <= 900;
  return coarse || touchPoints || hasTouchEvent || compactViewport;
}

function loadSavedSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      difficulty: normalizeDifficulty(parsed.difficulty),
      touchControls: normalizeTouchControls(parsed.touchControls),
      rawVisuals: Boolean(parsed.rawVisuals),
      realisticShadows: Boolean(parsed.realisticShadows),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadStoredDirectorsPass(): boolean {
  try {
    const val = localStorage.getItem(DIRECTORS_PASS_STORAGE_KEY);
    return val === 'true' || val === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSavedSettings());
  const [directorsPass, setDirectorsPass] = useState<boolean>(() => loadStoredDirectorsPass());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });
  const [contextLost, setContextLost] = useState(false);
  const [hasSave, setHasSave] = useState<boolean>(() =>
    Boolean(localStorage.getItem(SAVE_STORAGE_KEY))
  );
  const [isTouchDetected, setIsTouchDetected] = useState<boolean>(() => detectMobileOrTouchDevice());
  const [directorPanelOpen, setDirectorPanelOpen] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress>({
    phase: 'initializing',
    label: 'Initializing Betamovie Feed...',
    loaded: 0,
    total: 20,
    isComplete: false,
  });
  const splashReturnTargetRef = useRef<'title' | 'settings' | 'playing'>('title');
  const keypadReturnRef = useRef<{
    puzzleId: string;
    label: string;
    expectedCode: string;
    hint: string;
    initialDigits: string;
  } | null>(null);

  const handleFullscreenResize = useCallback(() => {
    engineRef.current?.handleViewportResize();
  }, []);

  const {
    isFullscreen,
    isSupported: canFullscreen,
    toggleFullscreen,
  } = useFullscreen(handleFullscreenResize);

  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    const syncTouchState = () => {
      if (detectMobileOrTouchDevice()) {
        setIsTouchDetected(true);
      }
    };
    mq?.addEventListener?.('change', syncTouchState);
    window.addEventListener('resize', syncTouchState);
    window.addEventListener('touchstart', syncTouchState, { passive: true, once: true });
    return () => {
      mq?.removeEventListener?.('change', syncTouchState);
      window.removeEventListener('resize', syncTouchState);
      window.removeEventListener('touchstart', syncTouchState);
    };
  }, []);

  const showTouchControls =
    settings.touchControls === 'on' ||
    (settings.touchControls === 'auto' && isTouchDetected);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, settings, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        setDirectorsPass(snapshot.directorsPass);
      },
      onOpenModal: (nextModal) => {
        setModal(nextModal);
        setHasSave(Boolean(localStorage.getItem(SAVE_STORAGE_KEY)));
      },
      onContextLost: (lost) => {
        setContextLost(lost);
      },
      onSettingsSync: (synced) => {
        setSettings(synced);
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(synced));
      },
      onLoadingProgress: (progress) => {
        setLoadingProgress(progress);
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeModalAndResume = useCallback(() => {
    keypadReturnRef.current = null;
    setModal({ type: 'none' });
    const engine = engineRef.current;
    if (engine && hud.isPlaying) {
      engine.setPaused(false);
      if (!showTouchControls) {
        engine.requestPointerLock();
      }
    }
  }, [hud.isPlaying, showTouchControls]);

  const handleCloseDiary = useCallback(() => {
    const savedKeypad = keypadReturnRef.current;
    if (savedKeypad) {
      keypadReturnRef.current = null;
      setModal({
        type: 'keypad',
        puzzleId: savedKeypad.puzzleId,
        label: savedKeypad.label,
        expectedCode: savedKeypad.expectedCode,
        hint: savedKeypad.hint,
        initialDigits: savedKeypad.initialDigits,
      });
      return;
    }
    closeModalAndResume();
  }, [closeModalAndResume]);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    engineRef.current?.updateSettings(next);
  }, []);

  const handleStartNew = useCallback(() => {
    keypadReturnRef.current = null;
    setModal({ type: 'none' });
    engineRef.current?.startNewGame();
    setHasSave(true);
  }, []);

  const handleResume = useCallback(() => {
    keypadReturnRef.current = null;
    setModal({ type: 'none' });
    const ok = engineRef.current?.resumeSavedGame();
    if (!ok) {
      engineRef.current?.startNewGame();
    }
  }, []);

  const handleQuitToTitle = useCallback(() => {
    keypadReturnRef.current = null;
    setModal({ type: 'none' });
    engineRef.current?.returnToTitle();
    setHasSave(Boolean(localStorage.getItem(SAVE_STORAGE_KEY)));
  }, []);

  const handleRedeemDirectorCode = useCallback((code: string): boolean => {
    const ok = engineRef.current?.redeemDirectorCode(code) ?? false;
    if (ok) {
      setDirectorsPass(true);
    }
    return ok;
  }, []);

  const handleDisableDirectorsPass = useCallback(() => {
    engineRef.current?.setDirectorsPass(false);
    setDirectorsPass(false);
  }, []);

  const handlePlayUiSound = useCallback((kind: UiSoundKind) => {
    engineRef.current?.audio.playUiSound(kind);
  }, []);

  const handleUnlockSplashAudio = useCallback(async (): Promise<boolean> => {
    const audio = engineRef.current?.audio;
    if (!audio) return false;
    return audio.resumeAndCheck();
  }, []);

  const handleSplashComplete = useCallback(() => {
    setSplashVisible(false);
    const target = splashReturnTargetRef.current;
    splashReturnTargetRef.current = 'title';
    if (target === 'settings') {
      setModal({ type: 'settings' });
    } else if (target === 'playing') {
      engineRef.current?.setPaused(false);
    }
  }, []);

  const handleReplayLoadingScreens = useCallback(
    (source: 'hud' | 'settings') => {
      if (source === 'hud') {
        setDirectorPanelOpen(false);
        engineRef.current?.setPaused(true);
        splashReturnTargetRef.current = 'playing';
      } else {
        setModal({ type: 'none' });
        splashReturnTargetRef.current = 'settings';
      }
      setSplashVisible(true);
    },
    []
  );

  const handleTouchMove = useCallback((moveRight: number, moveForward: number, sprinting: boolean) => {
    engineRef.current?.setTouchMove(moveRight, moveForward, sprinting);
  }, []);

  const handleTouchLookDelta = useCallback((dx: number, dy: number) => {
    engineRef.current?.applyTouchLookDelta(dx, dy);
  }, []);

  const handlePinchZoom = useCallback((scaleRatio: number) => {
    engineRef.current?.applyPinchZoom(scaleRatio);
  }, []);

  const openDiaryModal = useCallback(() => {
    if (hud.prologueActive) return;
    setDirectorPanelOpen(false);
    engineRef.current?.audio.playUiSound('page_turn');
    engineRef.current?.markNotebookOpened();
    engineRef.current?.setPaused(true);
    setModal({ type: 'diary' });
  }, [hud.prologueActive]);

  const handleToggleDirectorPanel = useCallback(() => {
    if (!hud.directorsPass || !hud.isPlaying || hud.isPaused || hud.prologueActive || modal.type !== 'none') {
      return;
    }
    setDirectorPanelOpen((prev) => {
      const next = !prev;
      if (next) {
        engineRef.current?.releasePointerLock();
      } else if (!showTouchControls) {
        engineRef.current?.requestPointerLock();
      }
      return next;
    });
  }, [hud.directorsPass, hud.isPaused, hud.isPlaying, hud.prologueActive, modal.type, showTouchControls]);

  useEffect(() => {
    if (!hud.isPlaying || !hud.directorsPass || hud.isPaused || hud.prologueActive || modal.type !== 'none') {
      setDirectorPanelOpen(false);
    }
  }, [hud.directorsPass, hud.isPaused, hud.isPlaying, hud.prologueActive, modal.type]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyG') return;
      if (!hud.isPlaying || hud.isPaused || !hud.directorsPass || hud.prologueActive || modal.type !== 'none') {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      handleToggleDirectorPanel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleDirectorPanel, hud.directorsPass, hud.isPaused, hud.isPlaying, hud.prologueActive, modal.type]);

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#050505]">
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {splashVisible && (
        <SplashLoadingScreen
          loadingProgress={loadingProgress}
          onUnlockAudio={handleUnlockSplashAudio}
          onPlaySound={handlePlayUiSound}
          onComplete={handleSplashComplete}
        />
      )}

      {!splashVisible && !hud.isPlaying && modal.type === 'none' && (
        <TitleScreen
          hasSave={hasSave}
          difficulty={settings.difficulty}
          isFullscreen={isFullscreen}
          canFullscreen={canFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onSelectDifficulty={(difficulty) => handleSettingsChange({ ...settings, difficulty })}
          onStartNew={handleStartNew}
          onResume={handleResume}
          onOpenSettings={() => setModal({ type: 'settings' })}
          onOpenControls={() => setModal({ type: 'controls' })}
          onPlayUiSound={handlePlayUiSound}
        />
      )}

      {hud.isPlaying && (
        <CamcorderHUD
          hud={hud}
          showTouchControls={showTouchControls}
          isFullscreen={isFullscreen}
          canFullscreen={canFullscreen}
          directorPanelOpen={directorPanelOpen}
          onToggleDirectorPanel={handleToggleDirectorPanel}
          onSummonSurgeon={() => engineRef.current?.summonDirectorSurgeon()}
          onSetSurgeonMode={(mode) => engineRef.current?.setDirectorSurgeonMode(mode)}
          onSetSurgeonChase={(chase) => engineRef.current?.setDirectorSurgeonChase(chase)}
          onJumpDownSurgeon={() => engineRef.current?.triggerDirectorSurgeonJumpDown()}
          onBanishSurgeon={() => engineRef.current?.banishDirectorSurgeon()}
          onBringToElizabeth={() => {
            setDirectorPanelOpen(false);
            engineRef.current?.directorBringToElizabeth();
          }}
          onReplaySequence={(sequenceId) => {
            setDirectorPanelOpen(false);
            engineRef.current?.replayDirectorSequence(sequenceId);
          }}
          onReplayLoadingScreens={() => handleReplayLoadingScreens('hud')}
          onToggleFullscreen={toggleFullscreen}
          onOpenDiary={openDiaryModal}
          onPause={() => {
            setDirectorPanelOpen(false);
            engineRef.current?.setPaused(true);
            setModal({ type: 'pause' });
          }}
          onLockPointer={() => engineRef.current?.requestPointerLock()}
          onSkipPrologue={() => engineRef.current?.skipPrologue()}
          onNextOnboardingTip={() => engineRef.current?.nextOnboardingTip()}
          onDismissOnboardingTip={() => engineRef.current?.dismissOnboardingTip()}
        />
      )}

      {hud.isPlaying &&
        !hud.isPaused &&
        !hud.prologueActive &&
        modal.type === 'none' &&
        showTouchControls && (
          <TouchControlsOverlay
            hud={hud}
            onMove={handleTouchMove}
            onLookDelta={handleTouchLookDelta}
            onPinchZoom={handlePinchZoom}
            onInteract={() => engineRef.current?.triggerPrimaryInteract()}
            onInteractHoldStart={() => engineRef.current?.setInteractHold(true)}
            onInteractHoldEnd={() => engineRef.current?.setInteractHold(false)}
            onOpenDiary={openDiaryModal}
            onToggleLamp={() => engineRef.current?.toggleFlashlight()}
            onToggleHeavyTorch={() => engineRef.current?.toggleHeavyTorch()}
            onToggleNightVision={() => engineRef.current?.toggleNightVision()}
            onToggleLighter={() => engineRef.current?.toggleLighter()}
            onToggleZoom={() => engineRef.current?.toggleZoom()}
            onToggleCrouch={() => engineRef.current?.toggleCrouch()}
            onHoldBreathChange={(holding) => engineRef.current?.setHoldBreath(holding)}
            onToggleCrucifix={() => engineRef.current?.toggleCrucifix()}
            onCastCrucifix={() => engineRef.current?.castCrucifixWard()}
          />
        )}

      {modal.type === 'pause' && (
        <PauseModal
          isFullscreen={isFullscreen}
          canFullscreen={canFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onResume={closeModalAndResume}
          onOpenDiary={() => {
            engineRef.current?.audio.playUiSound('page_turn');
            engineRef.current?.markNotebookOpened();
            setModal({ type: 'diary' });
          }}
          onOpenSettings={() => setModal({ type: 'settings' })}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {modal.type === 'settings' && (
        <SettingsModal
          settings={settings}
          directorsPass={directorsPass}
          hardwareShadowsSupported={hud.hardwareShadowsSupported}
          onCalibrationPing={(side) => engineRef.current?.audio.playCalibrationPing(side)}
          onRedeemDirectorCode={handleRedeemDirectorCode}
          onDisableDirectorsPass={handleDisableDirectorsPass}
          onReplayLoadingScreens={() => handleReplayLoadingScreens('settings')}
          onChange={handleSettingsChange}
          onClose={() => {
            if (hud.isPlaying) {
              setModal({ type: 'pause' });
            } else {
              setModal({ type: 'none' });
            }
          }}
        />
      )}

      {modal.type === 'controls' && (
        <ControlsModal onClose={() => setModal({ type: 'none' })} />
      )}

      {modal.type === 'diary' && engineRef.current && (
        <Diary3DModal
          collectedEntryIds={engineRef.current.getCollectedDiaryIds()}
          tasks={hud.tasks}
          currentZone={hud.zone}
          areaLabel={hud.areaLabel}
          initialEntryId={modal.initialEntryId}
          initialTab={modal.initialTab}
          directorsPass={hud.directorCheatsActive}
          onWarpWing={(wingId) => {
            keypadReturnRef.current = null;
            setModal({ type: 'none' });
            engineRef.current?.directorWarpToWing(wingId);
          }}
          onPlaySound={handlePlayUiSound}
          onClose={handleCloseDiary}
        />
      )}

      {modal.type === 'paper_inspect' && PAPER_INSPECT_SPECS[modal.entryId] && (
        <PaperInspectModal
          spec={PAPER_INSPECT_SPECS[modal.entryId]}
          onPlaySound={handlePlayUiSound}
          onClose={() => {
            const inspectedId = modal.entryId;
            closeModalAndResume();
            engineRef.current?.onPaperInspectClosed(inspectedId);
          }}
        />
      )}

      {modal.type === 'keypad' && (
        <KeypadModal
          label={modal.label}
          expectedCode={modal.expectedCode}
          hint={modal.hint}
          initialDigits={modal.initialDigits}
          onPlaySound={handlePlayUiSound}
          onDigitFeedback={() => engineRef.current?.triggerKeypadDigitFeedback()}
          onOpenNotebook={(currentDigits) => {
            keypadReturnRef.current = {
              puzzleId: modal.puzzleId,
              label: modal.label,
              expectedCode: modal.expectedCode,
              hint: modal.hint,
              initialDigits: currentDigits,
            };
            engineRef.current?.audio.playUiSound('page_turn');
            engineRef.current?.markNotebookOpened();
            setModal({ type: 'diary', initialTab: 'evidence' });
          }}
          onSolved={() => {
            keypadReturnRef.current = null;
            engineRef.current?.solveKeypad(modal.puzzleId);
            closeModalAndResume();
          }}
          onClose={closeModalAndResume}
        />
      )}

      {modal.type === 'breaker' && engineRef.current && (
        <BreakerModal
          initialSwitches={engineRef.current.getBreakerState(modal.puzzleId)}
          title={modal.title}
          description={modal.description}
          solution={modal.solution}
          energizedLabel={modal.energizedLabel}
          offlineLabel={modal.offlineLabel}
          onToggleSwitches={(next) =>
            engineRef.current?.updateBreaker(modal.puzzleId, next) ?? false
          }
          onClose={closeModalAndResume}
        />
      )}

      {modal.type === 'elevator' && (
        <ElevatorModal
          elevatorKind={modal.elevatorKind}
          currentZone={modal.currentZone}
          onPlaySound={handlePlayUiSound}
          onSelectDestination={(targetZone) => {
            setModal({ type: 'none' });
            engineRef.current?.setPaused(false);
            engineRef.current?.selectElevatorDestination(modal.elevatorKind, targetZone);
          }}
          onClose={closeModalAndResume}
        />
      )}

      {modal.type === 'complete' && (
        <SurveyCompleteModal
          entriesFound={modal.entriesFound}
          totalEntries={DIARY_ENTRIES.length}
          timeSeconds={modal.timeSeconds}
          doorsUnlocked={modal.doorsUnlocked}
          onKeepExploring={closeModalAndResume}
          onRestart={handleStartNew}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {modal.type === 'game_over' && (
        <GameOverModal
          cause={modal.cause}
          onRetry={() => {
            setModal({ type: 'none' });
            engineRef.current?.retryFromCheckpoint();
            if (!showTouchControls) {
              engineRef.current?.requestPointerLock();
            }
          }}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black p-6 text-center text-white">
          <div className="max-w-md border border-white/25 bg-[#0a0a0a] p-6 space-y-2">
            <h2 className="font-display text-2xl font-semibold">Signal Interrupted</h2>
            <p className="text-xs text-neutral-400">
              WebGL rendering context was lost. Restoring video feed...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
