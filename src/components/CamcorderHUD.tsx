import React from 'react';
import {
  BookOpen,
  Eye,
  Film,
  Flashlight,
  Maximize2,
  Minimize2,
  Pause,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { DirectorSequenceId, DirectorSurgeonMode, HudSnapshot } from '../game/types';
import { DIRECTOR_SEQUENCES } from '../game/storyData';

interface CamcorderHUDProps {
  hud: HudSnapshot;
  showTouchControls: boolean;
  isFullscreen: boolean;
  canFullscreen: boolean;
  directorPanelOpen: boolean;
  onToggleDirectorPanel: () => void;
  onSummonSurgeon: () => void;
  onSetSurgeonMode: (mode: DirectorSurgeonMode) => void;
  onSetSurgeonChase: (chase: boolean) => void;
  onJumpDownSurgeon: () => void;
  onBanishSurgeon: () => void;
  onBringToElizabeth: () => void;
  onReplaySequence: (sequenceId: DirectorSequenceId) => void;
  onReplayLoadingScreens: () => void;
  onToggleFullscreen: () => void;
  onOpenDiary: () => void;
  onPause: () => void;
  onLockPointer: () => void;
  onSkipPrologue: () => void;
  onNextOnboardingTip: () => void;
  onDismissOnboardingTip: () => void;
}

function formatTapeCounter(totalSeconds: number): string {
  const totalMinutes = 20 * 60 + Math.floor(totalSeconds / 60);
  const hrs = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `OCT 13 1984 ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function getZoneShortLabel(zone: HudSnapshot['zone']): string {
  switch (zone) {
    case 'forensic_wing':
      return 'FORENSIC & LOUNGE';
    case 'inpatient_wing':
      return 'INPATIENT';
    case 'ward_01':
      return 'WARD 01';
    case 'ward_02':
      return 'WARD 02';
    case 'prison':
      return 'DETENTION';
    case 'autopsy':
      return '2F SURGERY';
    case 'mortuary':
      return 'MORTUARY';
    case 'basement':
      return 'BASEMENT B1-W';
    case 'basement_service':
      return 'B1-EAST';
    case 'second_floor':
      return 'FLOOR 2F';
    case 'mental_ward':
      return 'PSYCH 2A/2B';
    case 'third_floor':
      return 'FLOOR 3F';
    case 'third_floor_quarters':
      return '3F STAFF';
    case 'third_floor_solarium':
      return '3F EAST';
    default:
      return 'FLOOR 1F';
  }
}

const CamcorderHUDComponent: React.FC<CamcorderHUDProps> = ({
  hud,
  showTouchControls,
  isFullscreen,
  canFullscreen,
  directorPanelOpen,
  onToggleDirectorPanel,
  onSummonSurgeon,
  onSetSurgeonMode,
  onSetSurgeonChase,
  onJumpDownSurgeon,
  onBanishSurgeon,
  onBringToElizabeth,
  onReplaySequence,
  onReplayLoadingScreens,
  onToggleFullscreen,
  onOpenDiary,
  onPause,
  onLockPointer,
  onSkipPrologue,
  onNextOnboardingTip,
  onDismissOnboardingTip,
}) => {
  const [directorTab, setDirectorTab] = React.useState<'surgeon' | 'sequences'>(
    hud.directorCheatsActive ? 'surgeon' : 'sequences'
  );
  React.useEffect(() => {
    if (!hud.directorCheatsActive) {
      setDirectorTab('sequences');
    }
  }, [hud.directorCheatsActive]);
  const rawVisuals = hud.directorsPass && hud.rawVisuals;
  const isSurgeonActive = hud.hauntPhase === 'active' || hud.hauntPhase === 'appearing';
  const canJumpDown = isSurgeonActive && hud.surgeonOnCeiling;
  const canBanish = isSurgeonActive || hud.hauntPhase === 'warning';
  const statusLabel =
    hud.hauntPhase === 'active' || hud.hauntPhase === 'appearing'
      ? 'Active'
      : hud.hauntPhase === 'vanishing'
        ? 'Vanishing'
        : hud.hauntPhase === 'warning'
          ? 'Approaching'
          : 'Dormant';
  const surfaceLabel = isSurgeonActive ? (hud.surgeonOnCeiling ? 'Ceiling' : 'Floor') : null;

  const vignetteOpacityClass =
    hud.bloodVignette >= 0.85
      ? 'opacity-100'
      : hud.bloodVignette >= 0.65
        ? 'opacity-80'
        : hud.bloodVignette >= 0.45
          ? 'opacity-60'
          : hud.bloodVignette >= 0.28
            ? 'opacity-45'
            : hud.bloodVignette > 0.04
              ? 'opacity-25'
              : 'opacity-0';

  const healthPct = Math.max(0, Math.min(100, hud.healthPercent));
  const livesTotal = Math.max(1, hud.maxPlayerHits);
  const livesRemaining = Math.max(0, livesTotal - hud.playerHits);
  const isCriticalHealth = livesRemaining <= 0;
  const isWoundedHealth = !isCriticalHealth && hud.playerHits > 0;
  const healthTextClass = isCriticalHealth
    ? 'text-[#FCA5A5]'
    : isWoundedHealth
      ? 'text-[#FCA5A5]'
      : 'text-[#E6EFE7]';
  const healthStatusLabel = isCriticalHealth
    ? 'CRITICAL'
    : isWoundedHealth
      ? 'WOUNDED'
      : hud.directorCheatsActive
        ? 'WARDED'
        : 'LIFE';

  const effectiveBatteryPct = hud.directorCheatsActive
    ? 100
    : hud.isReloadingBattery
      ? Math.round(hud.batteryReloadProgress * 100)
      : Math.max(0, Math.min(100, hud.battery));
  const batterySegments = 5;
  const filledBatterySegments = hud.directorCheatsActive
    ? batterySegments
    : hud.isReloadingBattery
      ? Math.max(1, Math.min(batterySegments, Math.ceil(hud.batteryReloadProgress * batterySegments)))
      : effectiveBatteryPct <= 0
        ? 0
        : Math.min(batterySegments, Math.ceil(effectiveBatteryPct / (100 / batterySegments)));
  const isBatteryEmpty =
    !hud.directorCheatsActive && !hud.isReloadingBattery && effectiveBatteryPct <= 0;
  const isBatteryLow =
    !hud.directorCheatsActive &&
    !hud.isReloadingBattery &&
    effectiveBatteryPct > 0 &&
    effectiveBatteryPct <= 15;
  const isBatteryMid =
    !hud.directorCheatsActive &&
    !hud.isReloadingBattery &&
    effectiveBatteryPct > 15 &&
    effectiveBatteryPct <= 35;
  const batterySegmentClass = hud.isReloadingBattery
    ? 'bg-[#9be890]'
    : isBatteryEmpty
      ? 'bg-[#DC2626]'
      : isBatteryLow
        ? 'bg-[#EF4444]'
        : isBatteryMid
          ? 'bg-[#F59E0B]'
          : 'bg-[#E6EFE7]';
  const batteryTextClass = isBatteryEmpty
    ? 'text-[#FCA5A5]'
    : isBatteryLow
      ? 'text-[#FCA5A5]'
      : isBatteryMid
        ? 'text-[#FCD34D]'
        : 'text-[#E6EFE7]';
  const batteryShellClass = isBatteryEmpty || isBatteryLow
    ? 'border-[#EF4444]/90'
    : isBatteryMid
      ? 'border-[#F59E0B]/90'
      : 'border-[#E6EFE7]/85';
  const batteryNubClass = isBatteryEmpty || isBatteryLow
    ? 'bg-[#EF4444]/90'
    : isBatteryMid
      ? 'bg-[#F59E0B]/90'
      : 'bg-[#E6EFE7]/85';
  const batteryReadout = hud.directorCheatsActive
    ? 'INF'
    : hud.isReloadingBattery
      ? `LOAD ${effectiveBatteryPct}%`
      : isBatteryEmpty
        ? 'EMPTY'
        : isBatteryLow
          ? `LOW ${effectiveBatteryPct}%`
          : `${effectiveBatteryPct}%`;
  const anyOpticActive = hud.flashlightOn || hud.heavyTorchOn || hud.nightVisionOn;
  const batteryStateLabel = hud.directorCheatsActive
    ? 'UNLIMITED'
    : hud.isReloadingBattery
      ? 'RELOADING'
      : !hud.generatorOn
        ? 'RESERVE'
        : isBatteryEmpty
          ? 'DEPLETED'
          : anyOpticActive
            ? 'DRAIN'
            : 'STANDBY';
  const focusBracketScale =
    hud.zoomLevel > 1.05
      ? Math.max(0.76, 1 - (hud.zoomLevel - 1) * 0.14)
      : hud.targetPrompt
        ? 0.9
        : 1.0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex h-[100dvh] w-[100dvw] flex-col justify-between overflow-hidden px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:p-4 md:p-6 text-[#E6EFE7]">
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 transition-opacity duration-200 ${vignetteOpacityClass} bg-[radial-gradient(circle_at_center,transparent_36%,rgba(128,8,8,0.48)_72%,rgba(175,12,12,0.92)_100%)]`}
      />
      {hud.bloodVignette >= 0.65 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 border-[10px] sm:border-[16px] border-[#991B1B]/65 bg-[#7F1D1D]/20 transition-opacity duration-150"
        />
      )}
      {(hud.hauntPhase === 'warning' || hud.surgeonProximity > 0.2) && !hud.prologueActive && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 transition-opacity duration-200 ${
            hud.surgeonProximity >= 0.6
              ? 'border-[6px] border-[#DC2626]/45 opacity-90'
              : 'border-[3px] border-[#52c844]/30 opacity-65'
          }`}
        />
      )}
      {hud.lighterOn && !hud.isHiddenInLocker && !hud.prologueActive && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_92%,rgba(255,156,64,0.21)_0%,rgba(255,130,36,0.08)_26%,transparent_56%)]"
          />
          {!rawVisuals && !hud.chapterCard && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed right-3 bottom-3 sm:right-4 sm:bottom-4 md:right-6 md:bottom-6 z-20 flex items-center gap-1.5 font-mono-osd text-[10px] tracking-[0.18em] text-[#FDBA74]/85"
            >
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#FB923C] shadow-[0_0_6px_rgba(251,146,60,0.85)] animate-pulse" />
              <span>LGT</span>
            </div>
          )}
        </>
      )}

      {!rawVisuals && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-gradient-to-b from-black/28 via-transparent to-black/22"
          />
          <div
            aria-hidden="true"
            className="osd-drop pointer-events-none fixed inset-2 sm:inset-4 md:inset-6"
          >
            <div className="absolute left-0 top-0 h-4 w-4 sm:h-6 sm:w-6 border-l border-t border-[#E6EFE7]/40" />
            <div className="absolute right-0 top-0 h-4 w-4 sm:h-6 sm:w-6 border-r border-t border-[#E6EFE7]/40" />
            <div className="absolute bottom-0 left-0 h-4 w-4 sm:h-6 sm:w-6 border-b border-l border-[#E6EFE7]/40" />
            <div className="absolute bottom-0 right-0 h-4 w-4 sm:h-6 sm:w-6 border-b border-r border-[#E6EFE7]/40" />
            <div className="absolute left-1/2 top-0 h-2 w-px -translate-x-1/2 bg-[#E6EFE7]/25" />
            <div className="absolute left-1/2 bottom-0 h-2 w-px -translate-x-1/2 bg-[#E6EFE7]/25" />
            <div className="absolute left-0 top-1/2 h-px w-2 -translate-y-1/2 bg-[#E6EFE7]/25" />
            <div className="absolute right-0 top-1/2 h-px w-2 -translate-y-1/2 bg-[#E6EFE7]/25" />
          </div>
        </>
      )}

      <div className="flex flex-col gap-1.5">
        {!rawVisuals ? (
          <header className="flex items-center justify-between gap-2">
            <div className="osd-text min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2 font-mono-osd text-xs sm:text-sm tracking-wider text-[#E6EFE7]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white whitespace-nowrap shrink-0">
                  <span
                    className="inline-block h-2 w-2 bg-[#E53935] shadow-[0_0_8px_rgba(229,57,53,0.85)]"
                    aria-hidden="true"
                  />
                  REC
                </span>
                <span className="hidden sm:inline text-[11px] text-[#C4D3C6]" aria-hidden="true">
                  SP
                </span>
                <span className="text-[#8E9B90]" aria-hidden="true">·</span>
                <span className="tabular-nums text-[#E6EFE7]">
                  {formatTapeCounter(hud.elapsedTapeSeconds)}
                </span>
                <span className="text-[#8E9B90]" aria-hidden="true">·</span>
                <span className="text-[11px] sm:text-xs text-[#52c844] tabular-nums whitespace-nowrap">
                  {hud.zoomLevel > 1.05 ? `${hud.zoomLevel.toFixed(1)}X` : '1.0X'}
                </span>
                <span className="text-[#8E9B90]" aria-hidden="true">·</span>
                <span
                  className={`text-[11px] sm:text-xs tabular-nums whitespace-nowrap ${
                    hud.noiseDb >= 65
                      ? 'font-semibold text-[#EF4444]'
                      : hud.noiseDb >= 50
                        ? 'text-[#B8F2B0]'
                        : 'text-[#C4D3C6]'
                  }`}
                >
                  {hud.noiseDb} dB
                </span>
                {hud.isHiddenInLocker && (
                  <>
                    <span className="text-[#4B5E4E]" aria-hidden="true">·</span>
                    <span className="text-[11px] sm:text-xs font-semibold text-[#52c844] whitespace-nowrap">
                      HIDDEN
                    </span>
                  </>
                )}
                {!hud.isHiddenInLocker && hud.isCrouching && (
                  <>
                    <span className="text-[#4B5E4E]" aria-hidden="true">·</span>
                    <span className="text-[11px] sm:text-xs font-semibold text-[#9be890] whitespace-nowrap">
                      CROUCH
                    </span>
                  </>
                )}
                {hud.crucifixBanishedTimer > 0 && (
                  <>
                    <span className="text-[#4B5E4E]" aria-hidden="true">·</span>
                    <span className="text-[11px] sm:text-xs font-semibold text-[#52c844] tabular-nums whitespace-nowrap">
                      WARDED {hud.crucifixBanishedTimer}s
                    </span>
                  </>
                )}
                {hud.directorCheatsActive && (
                  <>
                    <span className="hidden sm:inline text-[#4B5E4E]" aria-hidden="true">·</span>
                    <span className="hidden sm:inline text-[11px] text-[#52c844]">PASS</span>
                  </>
                )}
              </div>

              <div className="truncate font-mono-osd text-[11px] text-[#C4D3C6]">
                <span className="text-[#52c844]">{getZoneShortLabel(hud.zone)}</span>
                <span className="mx-1 text-[#4B5E4E]" aria-hidden="true">·</span>
                <span>{hud.areaLabel}</span>
              </div>
            </div>

            <div
              className="pointer-events-auto flex items-center gap-1.5 shrink-0"
              onTouchStart={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="hidden md:flex items-center gap-2.5 pr-2 font-mono-osd text-[11px] text-[#8E9B90]">
                <span className={hud.flashlightOn ? 'text-[#B8F2B0]' : ''}>
                  <Flashlight className="mr-1 inline h-3.5 w-3.5" />
                  {hud.flashlightOn ? 'LAMP' : 'OFF'}
                </span>
                {hud.hasHeavyTorch && (
                  <span className={hud.heavyTorchOn ? 'text-[#B8F2B0]' : ''}>
                    <Sun className="mr-1 inline h-3.5 w-3.5" />
                    TORCH
                  </span>
                )}
                {hud.hasCrucifix && (
                  <span
                    className={
                      hud.crucifixHeld
                        ? hud.crucifixCooldown > 0
                          ? 'text-[#7D9180]'
                          : 'text-[#52c844]'
                        : 'text-[#8E9B90]'
                    }
                  >
                    <svg
                      viewBox="0 0 16 16"
                      className="mr-1 inline h-3.5 w-3.5 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M7 1.5h2V5h3.5v2H9v7.5H7V7H3.5V5H7V1.5z" />
                    </svg>
                    {hud.crucifixCooldown > 0
                      ? `CROSS ${hud.crucifixCooldown}s`
                      : hud.crucifixHeld
                        ? 'CROSS · WARD'
                        : 'CROSS'}
                  </span>
                )}
                <span className={hud.nightVisionOn ? 'text-[#52c844]' : ''}>
                  <Eye className="mr-1 inline h-3.5 w-3.5" />
                  {hud.nightVisionOn ? 'IR' : 'VIS'}
                </span>
              </div>

              {hud.directorsPass && !hud.prologueActive && (
                <button
                  type="button"
                  onClick={onToggleDirectorPanel}
                  aria-expanded={directorPanelOpen}
                  aria-label={
                    hud.directorCheatsActive
                      ? 'Toggle Surgeon Controls'
                      : 'Toggle Mission Replay Menu'
                  }
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border px-3 py-2 font-mono-osd text-xs transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    directorPanelOpen
                      ? 'border-[#52c844] bg-[#121C14] text-[#E8FCE5]'
                      : isSurgeonActive && hud.directorCheatsActive
                        ? 'border-[#52c844]/70 bg-[#060807]/88 text-[#B8F2B0] hover:border-[#52c844] hover:text-white'
                        : 'border-[#242D26] bg-[#060807]/88 text-[#DDFBE0] hover:border-[#52c844] hover:text-white'
                  }`}
                >
                  {hud.directorCheatsActive ? (
                    <>
                      <SlidersHorizontal className="h-4 w-4 text-[#52c844]" />
                      <span>Surgeon</span>
                    </>
                  ) : (
                    <>
                      <Film className="h-4 w-4 text-[#52c844]" />
                      <span>Replay</span>
                    </>
                  )}
                </button>
              )}

              {!hud.prologueActive && (
                <button
                  type="button"
                  onClick={onOpenDiary}
                  className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border border-[#242D26] bg-[#060807]/88 px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
                  aria-label="Open Notebook"
                >
                  <BookOpen className="h-4 w-4 text-[#52c844]" />
                  <span className="hidden sm:inline">Notebook</span>
                  <span className="tabular-nums text-[#52c844]">{hud.collectedDiaryCount}</span>
                  {hud.notebookUnread && (
                    <span
                      className="inline-block h-2 w-2 rounded-full bg-[#EF4444]"
                      aria-label="Unread notebook entry"
                    />
                  )}
                </button>
              )}

              {canFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="hidden sm:inline-flex min-h-[44px] min-w-[44px] items-center justify-center border border-[#242D26] bg-[#060807]/88 px-2.5 py-2 text-[#DDFBE0] hover:border-[#52c844] hover:text-white shrink-0"
                  aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
              )}

              {!hud.prologueActive && (
                <button
                  type="button"
                  onClick={onPause}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border border-[#242D26] bg-[#060807]/88 px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
                  aria-label="Pause and Menu"
                >
                  <Pause className="h-4 w-4" />
                  <span className="hidden sm:inline">Menu</span>
                </button>
              )}
            </div>
          </header>
        ) : (
          !hud.prologueActive && (
            <div
              className="pointer-events-auto flex justify-end gap-1.5"
              onTouchStart={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {hud.directorsPass && (
                <button
                  type="button"
                  onClick={onToggleDirectorPanel}
                  aria-expanded={directorPanelOpen}
                  aria-label={
                    hud.directorCheatsActive
                      ? 'Toggle Surgeon Controls'
                      : 'Toggle Mission Replay Menu'
                  }
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border px-3 py-2 font-mono-osd text-xs transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    directorPanelOpen
                      ? 'border-[#52c844] bg-[#121C14] text-[#E8FCE5]'
                      : 'border-[#242D26] bg-[#060807]/88 text-[#DDFBE0] hover:border-[#52c844] hover:text-white'
                  }`}
                >
                  {hud.directorCheatsActive ? (
                    <>
                      <SlidersHorizontal className="h-4 w-4 text-[#52c844]" />
                      <span>Surgeon</span>
                    </>
                  ) : (
                    <>
                      <Film className="h-4 w-4 text-[#52c844]" />
                      <span>Replay</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenDiary}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border border-[#242D26] bg-[#060807]/88 px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844]"
                aria-label="Open Notebook"
              >
                <BookOpen className="h-4 w-4 text-[#52c844]" />
                <span className="tabular-nums">{hud.collectedDiaryCount}</span>
              </button>
              <button
                type="button"
                onClick={onPause}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 border border-[#242D26] bg-[#060807]/88 px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844]"
              >
                <Pause className="h-4 w-4" />
                <span>Menu</span>
              </button>
            </div>
          )
        )}

        {!rawVisuals && !hud.prologueActive && !hud.chapterCard && (
          <div className="pointer-events-none flex items-start justify-between gap-2 pt-1">
            {/* Left Side: Unboxed 1980s OSD two-red-bar life indicator */}
            <div
              role="progressbar"
              aria-label="Player Lives"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={healthPct}
              className="osd-text osd-drop flex flex-col items-start gap-1"
            >
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {Array.from({ length: livesTotal }).map((_, idx) => {
                    const isFilled = idx < livesRemaining;
                    const isRecoveringSlot = isWoundedHealth && idx === livesRemaining;
                    return (
                      <span
                        key={idx}
                        aria-hidden="true"
                        className={`relative inline-block h-2 w-7 sm:h-2.5 sm:w-8 ${
                          isFilled
                            ? 'bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.55)]'
                            : isRecoveringSlot
                              ? 'border border-[#EF4444]/85 bg-[#2A0909]/35'
                              : 'border border-[#7F1D1D]/75 bg-[#190505]/40'
                        }`}
                      >
                        {isRecoveringSlot && (
                          <span className="animate-osd-recover absolute inset-[1px] bg-[#EF4444]/55" />
                        )}
                      </span>
                    );
                  })}
                </div>
                <span
                  className={`font-mono-osd text-[10px] sm:text-[11px] font-semibold tracking-wider whitespace-nowrap ${healthTextClass}`}
                >
                  {healthStatusLabel}
                </span>
              </div>
              <div className="font-mono-osd text-[10px] leading-none text-[#C4D3C6]/85 tabular-nums whitespace-nowrap">
                {livesRemaining}/{livesTotal} LIVES
                {isWoundedHealth ? ` · RECOVERING ${healthPct}%` : ''}
              </div>
            </div>

            {/* Center: Top viewfinder compass rail indicating relative bearing to active objective */}
            {hud.objectiveBearingDeg !== null && !hud.isHiddenInLocker && (
              <div
                aria-hidden="true"
                className="osd-drop pointer-events-none hidden min-[460px]:flex flex-1 items-start justify-center px-2 pt-0.5"
              >
                <div className="flex w-full max-w-[168px] sm:max-w-[216px] items-center gap-1.5">
                  <span
                    className={`font-mono-osd text-[10px] leading-none transition-opacity duration-100 ${
                      hud.objectiveBearingDeg < -75
                        ? 'text-[#B8F2B0] opacity-100 drop-shadow-[0_0_5px_rgba(184,242,176,0.8)]'
                        : 'text-[#E6EFE7] opacity-20'
                    }`}
                  >
                    ◂
                  </span>
                  <div className="relative h-3.5 flex-1">
                    <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#E6EFE7]/25" />
                    <span className="absolute left-0 top-1/2 h-1.5 w-px -translate-y-1/2 bg-[#E6EFE7]/30" />
                    <span className="absolute right-0 top-1/2 h-1.5 w-px -translate-y-1/2 bg-[#E6EFE7]/30" />
                    <span className="absolute left-1/2 top-1/2 h-2.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#E6EFE7]/45" />
                    <div
                      className="absolute inset-0 transition-transform duration-75 ease-out"
                      style={{
                        transform: `translateX(${Math.max(-1, Math.min(1, hud.objectiveBearingDeg / 75)) * 50}%)`,
                      }}
                    >
                      <span
                        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-colors duration-100 ${
                          Math.abs(hud.objectiveBearingDeg) <= 10
                            ? 'h-2 w-2 rotate-45 bg-[#52c844] shadow-[0_0_8px_rgba(82,200,68,0.9)]'
                            : 'h-2.5 w-[3px] bg-[#B8F2B0]/90 shadow-[0_0_6px_rgba(184,242,176,0.65)]'
                        }`}
                      />
                    </div>
                  </div>
                  <span
                    className={`font-mono-osd text-[10px] leading-none transition-opacity duration-100 ${
                      hud.objectiveBearingDeg > 75
                        ? 'text-[#B8F2B0] opacity-100 drop-shadow-[0_0_5px_rgba(184,242,176,0.8)]'
                        : 'text-[#E6EFE7] opacity-20'
                    }`}
                  >
                    ▸
                  </span>
                </div>
              </div>
            )}

            {/* Right Side: Unboxed 1980s OSD segmented camcorder battery indicator */}
            <div
              role="progressbar"
              aria-label="Camcorder Battery"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={effectiveBatteryPct}
              className={`osd-text osd-drop flex flex-col items-end gap-1 text-right ${
                directorPanelOpen ? 'invisible' : ''
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-mono-osd text-[10px] sm:text-[11px] font-semibold tracking-wider tabular-nums whitespace-nowrap ${
                    isBatteryEmpty || isBatteryLow ? 'animate-osd-recover ' : ''
                  }${batteryTextClass}`}
                >
                  {batteryReadout}
                </span>
                <div className="flex items-center" aria-hidden="true">
                  <div
                    className={`flex items-center gap-[2px] border-[1.5px] bg-black/25 p-[2px] ${batteryShellClass}`}
                  >
                    {Array.from({ length: batterySegments }).map((_, idx) => {
                      const active = idx < filledBatterySegments;
                      return (
                        <span
                          key={idx}
                          className={`h-2.5 w-2 sm:h-3 sm:w-2.5 transition-opacity duration-150 ${
                            active
                              ? `${batterySegmentClass}${
                                  isBatteryLow ? ' animate-osd-recover' : ''
                                }`
                              : 'bg-[#E6EFE7]/12'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className={`h-2 w-[3px] ${batteryNubClass}`} />
                </div>
              </div>
              <div className="font-mono-osd text-[10px] leading-none text-[#C4D3C6]/85 tabular-nums whitespace-nowrap">
                CELLS ×{hud.spareCells} · {batteryStateLabel}
              </div>
            </div>
          </div>
        )}

        {!rawVisuals &&
          !hud.prologueActive &&
          !hud.chapterCard &&
          !hud.isHiddenInLocker &&
          hud.objectiveBearingDeg !== null && (
            <div
              aria-hidden="true"
              className="osd-drop pointer-events-none flex min-[460px]:hidden justify-center pt-0.5"
            >
              <div className="flex w-44 items-center gap-1.5">
                <span
                  className={`font-mono-osd text-[10px] leading-none transition-opacity duration-100 ${
                    hud.objectiveBearingDeg < -75
                      ? 'text-[#B8F2B0] opacity-100 drop-shadow-[0_0_5px_rgba(184,242,176,0.8)]'
                      : 'text-[#E6EFE7] opacity-20'
                  }`}
                >
                  ◂
                </span>
                <div className="relative h-3.5 flex-1">
                  <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#E6EFE7]/25" />
                  <span className="absolute left-0 top-1/2 h-1.5 w-px -translate-y-1/2 bg-[#E6EFE7]/30" />
                  <span className="absolute right-0 top-1/2 h-1.5 w-px -translate-y-1/2 bg-[#E6EFE7]/30" />
                  <span className="absolute left-1/2 top-1/2 h-2.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#E6EFE7]/45" />
                  <div
                    className="absolute inset-0 transition-transform duration-75 ease-out"
                    style={{
                      transform: `translateX(${Math.max(-1, Math.min(1, hud.objectiveBearingDeg / 75)) * 50}%)`,
                    }}
                  >
                    <span
                      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-colors duration-100 ${
                        Math.abs(hud.objectiveBearingDeg) <= 10
                          ? 'h-2 w-2 rotate-45 bg-[#52c844] shadow-[0_0_8px_rgba(82,200,68,0.9)]'
                          : 'h-2.5 w-[3px] bg-[#B8F2B0]/90 shadow-[0_0_6px_rgba(184,242,176,0.65)]'
                      }`}
                    />
                  </div>
                </div>
                <span
                  className={`font-mono-osd text-[10px] leading-none transition-opacity duration-100 ${
                    hud.objectiveBearingDeg > 75
                      ? 'text-[#B8F2B0] opacity-100 drop-shadow-[0_0_5px_rgba(184,242,176,0.8)]'
                      : 'text-[#E6EFE7] opacity-20'
                  }`}
                >
                  ▸
                </span>
              </div>
            </div>
          )}

        {!rawVisuals && hud.cutBanner && !hud.prologueActive && (
          <div className="pointer-events-none flex justify-center px-1">
            <div className="border border-[#242D26] bg-[#060807]/88 px-3 py-1 font-mono-osd text-[11px] sm:text-xs tracking-widest text-[#DDFBE0]">
              {hud.cutBanner}
            </div>
          </div>
        )}

        {hud.hauntWarningText && !hud.prologueActive && (
          <div className="pointer-events-none flex justify-center px-1">
            <div className="border border-[#DC2626] bg-[#160606]/90 px-3.5 py-1.5 font-mono-osd text-[11px] sm:text-xs font-semibold tracking-wider text-[#FCA5A5] uppercase">
              {hud.hauntWarningText}
            </div>
          </div>
        )}
      </div>

      {hud.directorsPass && directorPanelOpen && !hud.prologueActive && !hud.isPaused && (
        <aside
          aria-label={hud.directorCheatsActive ? 'Director Mode Controls' : 'Mission Replay Menu'}
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed right-3 top-[max(3.6rem,calc(env(safe-area-inset-top)+3.35rem))] sm:right-4 sm:top-[4.25rem] md:right-6 md:top-[4.75rem] z-30 w-[min(calc(100vw-1.5rem),304px)] max-h-[calc(100dvh-6rem)] overflow-y-auto border border-[#242D26] bg-[#060807]/95 p-4 text-[#E6EFE7] shadow-2xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#1E2620] pb-2.5">
            <span className="text-xs font-semibold tracking-wide text-[#E8FCE5] whitespace-nowrap shrink-0">
              {hud.directorCheatsActive ? 'Director Mode' : 'Mission Replay'}
            </span>
            {hud.directorCheatsActive ? (
              <div className="flex items-center gap-1.5 font-mono-osd text-[11px] text-[#8E9B90] whitespace-nowrap shrink-0">
                <span className={isSurgeonActive ? 'text-[#E8FCE5]' : ''}>{statusLabel}</span>
                {surfaceLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#52c844]">{surfaceLabel}</span>
                  </>
                )}
              </div>
            ) : (
              <span className="font-mono-osd text-[10px] text-[#8E9B90] whitespace-nowrap shrink-0">
                STANDARD RULES
              </span>
            )}
          </div>

          {hud.directorCheatsActive && (
            <div className="grid grid-cols-2 gap-1 border border-[#1E2620] bg-[#0A0D0B] p-1">
              <button
                type="button"
                onClick={() => setDirectorTab('surgeon')}
                className={`min-h-[38px] px-2 py-1 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  directorTab === 'surgeon'
                    ? 'bg-[#52c844] font-semibold text-[#060807]'
                    : 'text-[#C4D3C6] hover:bg-[#121814] hover:text-white'
                }`}
              >
                Surgeon
              </button>
              <button
                type="button"
                onClick={() => setDirectorTab('sequences')}
                className={`min-h-[38px] px-2 py-1 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  directorTab === 'sequences'
                    ? 'bg-[#52c844] font-semibold text-[#060807]'
                    : 'text-[#C4D3C6] hover:bg-[#121814] hover:text-white'
                }`}
              >
                Sequences
              </button>
            </div>
          )}

          {hud.directorCheatsActive && directorTab === 'surgeon' ? (
            <>
              <button
                type="button"
                onClick={onSummonSurgeon}
                className="flex min-h-[42px] w-full items-center justify-center border border-[#52c844]/75 bg-[#101812] px-4 py-2 font-mono-osd text-xs font-medium text-[#E8FCE5] transition-colors duration-150 hover:border-[#52c844] hover:bg-[#18261B] whitespace-nowrap shrink-0"
              >
                Summon Nearby
              </button>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#8E9B90]">Movement</div>
                <div className="grid grid-cols-2 gap-1 border border-[#1E2620] bg-[#0A0D0B] p-1">
                  <button
                    type="button"
                    onClick={() => onSetSurgeonMode('floor')}
                    className={`min-h-[40px] px-2 py-1.5 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      hud.directorSurgeonMode === 'floor'
                        ? 'bg-[#52c844] font-semibold text-[#060807]'
                        : 'text-[#C4D3C6] hover:bg-[#121814] hover:text-white'
                    }`}
                  >
                    Floor Walk
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetSurgeonMode('ceiling')}
                    className={`min-h-[40px] px-2 py-1.5 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      hud.directorSurgeonMode === 'ceiling'
                        ? 'bg-[#52c844] font-semibold text-[#060807]'
                        : 'text-[#C4D3C6] hover:bg-[#121814] hover:text-white'
                    }`}
                  >
                    Ceiling Crawl
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#8E9B90]">Behavior</div>
                <div className="grid grid-cols-2 gap-1 border border-[#1E2620] bg-[#0A0D0B] p-1">
                  <button
                    type="button"
                    onClick={() => onSetSurgeonChase(false)}
                    className={`min-h-[40px] px-2 py-1.5 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      !hud.directorSurgeonChase
                        ? 'bg-[#B8F2B0] font-semibold text-[#060807]'
                        : 'text-[#C4D3C6] hover:bg-[#121814] hover:text-white'
                    }`}
                  >
                    Observe
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetSurgeonChase(true)}
                    className={`min-h-[40px] px-2 py-1.5 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      hud.directorSurgeonChase
                        ? 'bg-[#DC2626] font-semibold text-white'
                        : 'text-[#C4D3C6] hover:bg-[#121814] hover:text-white'
                    }`}
                  >
                    Chase You
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={!canJumpDown}
                  onClick={onJumpDownSurgeon}
                  className={`min-h-[40px] border px-3 py-1.5 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    canJumpDown
                      ? 'border-[#242D26] bg-[#121814] text-[#DDFBE0] hover:border-[#52c844] hover:text-white'
                      : 'cursor-not-allowed border-[#18201A] bg-[#0A0D0B] text-[#5B6B5E]'
                  }`}
                >
                  Jump-Down
                </button>
                <button
                  type="button"
                  disabled={!canBanish}
                  onClick={onBanishSurgeon}
                  className={`min-h-[40px] border px-3 py-1.5 font-mono-osd text-[11px] transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    canBanish
                      ? 'border-[#7F1D1D] bg-[#1A0D0E] text-[#FCA5A5] hover:border-[#DC2626] hover:text-white'
                      : 'cursor-not-allowed border-[#18201A] bg-[#0A0D0B] text-[#5B6B5E]'
                  }`}
                >
                  Banish
                </button>
              </div>

              <div className="space-y-1.5 border-t border-[#1E2620] pt-2.5">
                <div className="text-[11px] font-medium text-[#8E9B90]">Elizabeth</div>
                <button
                  type="button"
                  onClick={onBringToElizabeth}
                  className="flex min-h-[40px] w-full items-center justify-center border border-[#242D26] bg-[#121814] px-3 py-1.5 font-mono-osd text-[11px] text-[#DDFBE0] transition-colors duration-150 hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
                >
                  Go to Elizabeth (Ward 01)
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {([
                { key: 'part1', heading: 'Opening & Part 1' },
                { key: 'part2', heading: 'Part 2 · Inpatient' },
                { key: 'scares', heading: 'Loop Scares' },
              ] as const).map(({ key, heading }) => (
                <div key={key} className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#8E9B90]">{heading}</div>
                  <div className="space-y-1">
                    {DIRECTOR_SEQUENCES.filter((s) => s.group === key).map((seq) => (
                      <button
                        key={seq.id}
                        type="button"
                        onClick={() => onReplaySequence(seq.id)}
                        className="flex min-h-[38px] w-full items-center justify-between gap-2 border border-[#242D26] bg-[#121814] px-3 py-1.5 font-mono-osd text-[11px] text-[#DDFBE0] transition-colors duration-150 hover:border-[#52c844] hover:bg-[#18261B] hover:text-white"
                      >
                        <span className="truncate">{seq.label}</span>
                        <span className="text-[10px] text-[#8E9B90] whitespace-nowrap shrink-0">
                          {seq.hint}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-[#1E2620] pt-2.5">
            <button
              type="button"
              onClick={onReplayLoadingScreens}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 border border-[#52c844]/65 bg-[#0D1510] px-3 py-1.5 font-mono-osd text-[11px] text-[#D8F9D4] transition-colors duration-150 hover:border-[#52c844] hover:bg-[#52c844] hover:text-black whitespace-nowrap shrink-0"
            >
              <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Play Loading Screens</span>
            </button>
          </div>

          {!showTouchControls && (
            <div className="border-t border-[#1E2620] pt-2 font-mono-osd text-[11px] text-[#8E9B90]">
              {hud.directorCheatsActive
                ? 'Tap Surgeon button to close'
                : 'Tap Replay button to close'}
            </div>
          )}
        </aside>
      )}

      <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center px-5">
        {hud.prologueActive ? (
          <div className="max-w-lg border border-[#242D26] bg-[#060807]/94 px-5 py-5 text-center space-y-3">
            <p className="font-mono-osd text-xs sm:text-sm tracking-wide text-[#E6EFE7]">
              {hud.prologueCaption}
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSkipPrologue();
              }}
              onTouchStart={(e) => e.stopPropagation()}
              className="pointer-events-auto min-h-[44px] border border-[#242D26] bg-[#121814] px-4 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:text-white"
            >
              Skip Intro (Space / E)
            </button>
          </div>
        ) : hud.chapterCard ? (
          <div className="max-w-md border-y border-[#52c844]/60 bg-[#060807]/92 px-8 py-5 text-center space-y-1.5">
            <div className="font-mono-osd text-xs tracking-[0.25em] text-[#52c844] uppercase">
              {hud.chapterCard.number}
            </div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-[#E8FCE5]">
              {hud.chapterCard.title}
            </div>
            <div className="font-mono-osd text-xs text-[#C4D3C6]">
              {hud.chapterCard.subtitle}
            </div>
          </div>
        ) : (
          <>
            <div className="relative flex h-9 w-9 items-center justify-center">
              <div
                aria-hidden="true"
                className="osd-drop pointer-events-none absolute inset-0 transition-transform duration-150"
                style={{ transform: `scale(${focusBracketScale})` }}
              >
                <span
                  className={`absolute left-0 top-0 h-2.5 w-2.5 border-l border-t transition-colors duration-150 ${
                    hud.targetPrompt ? 'border-[#52c844]/90' : 'border-[#E6EFE7]/45'
                  }`}
                />
                <span
                  className={`absolute right-0 top-0 h-2.5 w-2.5 border-r border-t transition-colors duration-150 ${
                    hud.targetPrompt ? 'border-[#52c844]/90' : 'border-[#E6EFE7]/45'
                  }`}
                />
                <span
                  className={`absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l transition-colors duration-150 ${
                    hud.targetPrompt ? 'border-[#52c844]/90' : 'border-[#E6EFE7]/45'
                  }`}
                />
                <span
                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r transition-colors duration-150 ${
                    hud.targetPrompt ? 'border-[#52c844]/90' : 'border-[#E6EFE7]/45'
                  }`}
                />
              </div>
              <div
                className={`h-1.5 w-1.5 transition-transform duration-150 ${
                  hud.targetPrompt
                    ? 'scale-125 bg-[#52c844] shadow-[0_0_6px_rgba(82,200,68,0.8)]'
                    : 'bg-[#E6EFE7]/75 shadow-[0_0_3px_rgba(0,0,0,0.85)]'
                }`}
              />
            </div>
            {hud.targetPrompt && (
              <div className="osd-text mt-3 border border-[#242D26]/90 bg-[#060807]/85 px-3.5 py-2 text-center">
                <div className="font-mono-osd text-xs font-medium text-[#E8FCE5]">
                  {hud.targetPrompt}
                </div>
                {hud.targetSubPrompt && (
                  <div className="mt-0.5 text-[11px] text-[#C4D3C6]">{hud.targetSubPrompt}</div>
                )}
              </div>
            )}
            {!directorPanelOpen &&
              !showTouchControls &&
              !hud.pointerLocked &&
              !hud.isPaused &&
              !(hud.onboardingTip && hud.onboardingTip.isMajor) && (
                <div className="pointer-events-auto mt-14 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onLockPointer();
                    }}
                    className="min-h-[40px] border border-[#242D26] bg-[#060807]/90 px-3.5 py-1.5 font-mono-osd text-[11px] text-[#DDFBE0] hover:border-[#52c844] hover:text-white"
                  >
                    Tap Viewport to Resume Look
                  </button>
                </div>
              )}
          </>
        )}
      </div>

      <div
        className={`flex flex-col items-center gap-2 px-1 sm:px-2 ${
          showTouchControls ? 'pb-44 sm:pb-40' : 'pb-1'
        }`}
      >
        {hud.onboardingTip &&
          !hud.onboardingTip.isMajor &&
          !hud.prologueActive &&
          !hud.chapterCard && (
            <div className="pointer-events-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-2.5 border border-[#242D26] bg-[#060807]/94 px-3.5 py-2 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 font-mono-osd text-[11px] text-[#C4D3C6]">
                  <span className="font-semibold text-[#52c844]">{hud.onboardingTip.stepLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#E8FCE5]">{hud.onboardingTip.title}</span>
                </div>
                <p className="text-xs leading-snug text-[#C4D3C6]">{hud.onboardingTip.detail}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onNextOnboardingTip();
                  }}
                  className="min-h-[40px] border border-[#52c844]/75 bg-[#101812] px-3 py-1.5 font-mono-osd text-[11px] text-[#E8FCE5] hover:border-[#52c844] whitespace-nowrap shrink-0"
                >
                  {hud.onboardingTip.stepLabel.startsWith('GUIDE 3') ? 'Done' : 'Next'}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onDismissOnboardingTip();
                  }}
                  className="min-h-[40px] border border-[#1E2620] px-3 py-1.5 font-mono-osd text-[11px] text-[#8E9B90] hover:text-white whitespace-nowrap shrink-0"
                >
                  Skip
                </button>
              </div>
            </div>
          )}

        {hud.whisperText && !(hud.onboardingTip && hud.onboardingTip.isMajor) && (
          <div className="max-w-md border border-[#242D26] bg-[#060807]/92 px-4 py-2 text-center text-xs text-[#E6EFE7]">
            {hud.whisperText}
          </div>
        )}
      </div>

      {!rawVisuals && !hud.prologueActive && !hud.chapterCard && hud.objectiveWhisper && (
        <div
          className={`pointer-events-none fixed left-3 sm:left-4 md:left-6 z-20 max-w-[min(calc(100vw-1.5rem),24rem)] border-l-2 border-[#52c844]/80 bg-[#060807]/85 px-2.5 py-1.5 font-mono-osd text-[11px] leading-snug text-[#C4D3C6] ${
            showTouchControls ? 'bottom-44 sm:bottom-40' : 'bottom-3 sm:bottom-4 md:bottom-6'
          }`}
        >
          <div className="text-[10px] tracking-[0.16em] text-[#52c844] uppercase">Task</div>
          <div className="text-[#E6EFE7]">{hud.objectiveWhisper}</div>
        </div>
      )}

      {hud.onboardingTip && hud.onboardingTip.isMajor && !hud.prologueActive && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="major-tip-title"
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed inset-0 z-40 flex h-[100dvh] w-[100dvw] items-center justify-center bg-[#040705]/86 backdrop-blur-sm p-4 sm:p-8"
        >
          <div className="w-full max-w-xl border border-[#52c844]/75 bg-[#0A0F0B] p-6 sm:p-9 shadow-[0_0_60px_rgba(82,200,68,0.18)] space-y-5 text-center">
            <div className="space-y-2 border-b border-[#1E2620] pb-4">
              <div className="font-mono-osd text-xs tracking-[0.26em] text-[#52c844] uppercase">
                {hud.onboardingTip.stepLabel}
              </div>
              <h2
                id="major-tip-title"
                className="font-display text-3xl sm:text-4xl font-semibold text-[#E8FCE5]"
              >
                {hud.onboardingTip.title}
              </h2>
            </div>

            <p className="text-base sm:text-lg leading-relaxed text-[#DDFBE0]">
              {hud.onboardingTip.detail}
            </p>

            <div className="pt-2">
              <button
                type="button"
                onClick={onDismissOnboardingTip}
                className="inline-flex min-h-[50px] min-w-[200px] items-center justify-center border border-[#52c844] bg-[#52c844] px-8 py-3 font-mono-osd text-xs sm:text-sm font-semibold tracking-wider text-[#060807] uppercase transition-colors hover:bg-[#9be890]"
              >
                Got It — Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CamcorderHUD = React.memo(CamcorderHUDComponent);
