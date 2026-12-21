export type ZoneId =
  | 'first_floor'
  | 'inpatient_wing'
  | 'forensic_wing'
  | 'second_floor'
  | 'mental_ward'
  | 'ward_01'
  | 'ward_02'
  | 'prison'
  | 'basement'
  | 'basement_service'
  | 'autopsy'
  | 'mortuary'
  | 'third_floor'
  | 'third_floor_quarters'
  | 'third_floor_solarium';

export type FloorSurface = 'gravel' | 'wood' | 'tile' | 'water' | 'concrete';

export type DifficultyMode = 'easy' | 'normal' | 'hard';

export type TouchControlMode = 'auto' | 'on' | 'off';

export type InteractableKind =
  | 'note'
  | 'diary_item'
  | 'door'
  | 'swing_door'
  | 'cell_gate'
  | 'elevator_door'
  | 'elevator_panel'
  | 'keypad'
  | 'breaker'
  | 'fuse_box'
  | 'lore_inspect'
  | 'light_switch'
  | 'generator'
  | 'hide_locker'
  | 'crucifix_pickup'
  | 'key_pickup'
  | 'battery_pickup'
  | 'cupboard'
  | 'lounge_locker'
  | 'radio_toggle';

export type DiaryCategory = 'log' | 'map' | 'picture' | 'item';
export type DiaryTab = 'journal' | 'evidence' | 'tasks' | DiaryCategory;

export interface TaskItem {
  id: string;
  title: string;
  detail: string;
  status: 'active' | 'done';
}

export interface PaperInspectSpec {
  entryId: string;
  code: string;
  header: string;
  title: string;
  subtitle?: string;
  date?: string;
  author?: string;
  frontBody: string[];
  frontHandwrittenNote?: string;
  backTitle?: string;
  backBody?: string[];
  stampText?: string;
}

export interface DiaryEntry {
  id: string;
  code: string;
  category: DiaryCategory;
  title: string;
  subtitle?: string;
  author?: string;
  date?: string;
  zone?: ZoneId;
  body: string[];
  /** Optional image asset path (used by 'map', 'picture', or 'item' entries). */
  imageUrl?: string;
  /** Optional short caption printed under an image or artifact plate. */
  caption?: string;
  clueHighlight?: string;
  /** Render prose in casual dark-ink handwriting (Caveat) with inline _italic_ support. */
  handwritten?: boolean;
  /** Split entry across two facing pages after the given paragraph count (0-based slice index). */
  pageBreakAfterParagraph?: number;
  /** Optional dated signature line rendered after the final paragraph. */
  signature?: string;
  /** Animate characters as if written live the first time the player turns to this entry. */
  animateOnFirstReveal?: boolean;
}

export interface ChapterCardData {
  number: string;
  title: string;
  subtitle: string;
}

export interface GameSettings {
  difficulty: DifficultyMode;
  touchControls: TouchControlMode;
  masterVolume: number;
  mouseSensitivity: number;
  vhsGrain: number;
  reducedFlash: boolean;
  showControlsHint: boolean;
  rawVisuals: boolean;
  realisticShadows: boolean;
}

export interface SaveData {
  zone: ZoneId | string;
  playerPos: [number, number, number];
  yaw: number;
  pitch: number;
  returnPos?: [number, number, number];
  returnYaw?: number;
  battery: number;
  spareCells: number;
  elapsedTapeSeconds: number;
  flashlightOn: boolean;
  heavyTorchOn?: boolean;
  nightVisionOn: boolean;
  collectedDiaryIds: string[];
  unlockedDoors: string[];
  solvedPuzzles: string[];
  visitedChapters: Array<ZoneId | string>;
  breakerState: [boolean, boolean, boolean];
  activeLightSwitches?: string[];
  generatorOn?: boolean;
  directorsPass: boolean;
  directorCheatsActive?: boolean;
  difficulty?: DifficultyMode;
  hasCrucifix?: boolean;
  crucifixHeld?: boolean;
  openedCupboards?: string[];
  surgeonHuntUnlocked?: boolean;
  firstFloorPowerCut?: boolean;
  inventoryKeys?: string[];
  collectedPickups?: string[];
  sequence1Flags?: string[];
  sequence1Completed?: boolean;
  hideSpotUses?: Record<string, number>;
  generatorCranks?: number;
  inCorridorLoop?: boolean;
  loopStage?: LoopStage;
  hasSuitesKey?: boolean;
  hasChapelCrucifix?: boolean;
  loop2ElizabethWindowDone?: boolean;
  loop3SurgeonCrawlDone?: boolean;
  loop2WindowPeekDone?: boolean;
  loop3WindowPeekDone?: boolean;
  loop2Room8RadioDone?: boolean;
  corridorEntryLocked?: boolean;
  loop4FarDoorExitedOnce?: boolean;
}

export type LoopStage = 0 | 1 | 2 | 3 | 4;

export interface OnboardingTipData {
  stepLabel: string;
  title: string;
  detail: string;
  isMajor?: boolean;
}

export type DirectorSurgeonMode = 'floor' | 'ceiling';

export type DirectorSequenceId =
  | 'opening_prologue'
  | 'part1b_reception'
  | 'part1c_ward1_elizabeth'
  | 'part1d_lounge_blackout'
  | 'part1e_utility_generator'
  | 'part2a_inpatient_arrival'
  | 'part2b_loop_1'
  | 'part2b_loop_2'
  | 'part2b_loop_3'
  | 'part2c_loop_4_room12'
  | 'part2c_dont_look_back'
  | 'part2d_suite4_isolation'
  | 'scare_elizabeth_room12'
  | 'scare_ceiling_surgeon';

export interface DirectorSequenceMeta {
  id: DirectorSequenceId;
  group: 'part1' | 'part2' | 'scares';
  label: string;
  hint: string;
}

export interface HudSnapshot {
  isPlaying: boolean;
  isPaused: boolean;
  pointerLocked: boolean;
  zone: ZoneId;
  zoneTitle: string;
  areaLabel: string;
  battery: number;
  spareCells: number;
  flashlightOn: boolean;
  hasHeavyTorch: boolean;
  heavyTorchOn: boolean;
  nightVisionOn: boolean;
  lowLightWarning: boolean;
  directorsPass: boolean;
  directorCheatsActive: boolean;
  rawVisuals: boolean;
  hardwareShadowsSupported: boolean;
  zoomLevel: number;
  stamina: number;
  elapsedTapeSeconds: number;
  targetPrompt: string | null;
  targetSubPrompt: string | null;
  objectiveWhisper: string;
  whisperText: string | null;
  collectedDiaryCount: number;
  totalDiaryCount: number;
  diaryCategoryCounts: Record<DiaryCategory, number>;
  tasks: TaskItem[];
  inventoryKeys: string[];
  sequence1Completed: boolean;
  cutBanner: string | null;
  prologueActive: boolean;
  prologueCaption: string | null;
  chapterCard: ChapterCardData | null;
  onboardingTip: OnboardingTipData | null;
  isReloadingBattery: boolean;
  batteryReloadProgress: number;
  difficulty: DifficultyMode;
  generatorOn: boolean;
  servicePowerOn: boolean;
  autopsyUnlocked: boolean;
  playerHits: number;
  maxPlayerHits: number;
  healthPercent: number;
  bloodVignette: number;
  isCrouching: boolean;
  isHiddenInLocker: boolean;
  isUnderCover: boolean;
  isHoldingBreath: boolean;
  breathMeter: number;
  breathStabilized: boolean;
  noiseDb: number;
  notebookUnread: boolean;
  hauntPhase: 'dormant' | 'warning' | 'appearing' | 'active' | 'vanishing';
  hauntWarningText: string | null;
  surgeonProximity: number;
  hasCrucifix: boolean;
  crucifixHeld: boolean;
  crucifixCooldown: number;
  crucifixBanishedTimer: number;
  directorSurgeonMode: DirectorSurgeonMode;
  directorSurgeonChase: boolean;
  surgeonOnCeiling: boolean;
  inCorridorLoop: boolean;
  loopStage: LoopStage;
  hasSuitesKey: boolean;
  hasChapelCrucifix: boolean;
  lighterOn: boolean;
  objectiveBearingDeg: number | null;
}

export interface LoadingProgress {
  phase: 'initializing' | 'lobby' | 'models' | 'finalizing' | 'ready';
  label: string;
  loaded: number;
  total: number;
  isComplete: boolean;
}

export type ActiveModal =
  | { type: 'none' }
  | { type: 'pause' }
  | { type: 'settings' }
  | { type: 'controls' }
  | { type: 'diary'; initialEntryId?: string; initialTab?: DiaryTab }
  | { type: 'paper_inspect'; entryId: string }
  | {
      type: 'keypad';
      puzzleId: string;
      label: string;
      expectedCode: string;
      hint: string;
      initialDigits?: string;
    }
  | {
      type: 'breaker';
      puzzleId: string;
      title?: string;
      description?: string;
      solution?: [boolean, boolean, boolean];
      energizedLabel?: string;
      offlineLabel?: string;
    }
  | {
      type: 'elevator';
      elevatorKind: 'patient' | 'freight';
      currentZone: ZoneId;
    }
  | {
      type: 'complete';
      entriesFound: number;
      timeSeconds: number;
      doorsUnlocked: number;
    }
  | {
      type: 'game_over';
      cause: string;
    };
