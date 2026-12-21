import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { BinauralAudioEngine } from './binauralAudio';
import {
  buildSequence1Tasks,
  CHAPTER_CARDS,
  DIARY_ENTRIES,
  DIFFICULTY_CONFIG,
  DIRECTORS_PASS_CODE,
  DIRECTORS_PASS_STORAGE_KEY,
  ENTRY_2_WRITTEN_STORAGE_KEY,
  findDiaryEntry,
  getDiaryCategoryCounts,
  getPrologueSubtitleForTime,
  getSequence1ObjectiveWhisper,
  LOUNGE_SURGEON_ENTRY_ID,
  normalizeDifficulty,
  PAPER_INSPECT_SPECS,
  PART1B_NOTE_IDS,
  PART1C_NOTE_IDS,
  PART1D_NOTE_IDS,
  PART1E_NOTE_IDS,
  ELIZABETH_WARD1_VOICE_LINE,
  PART1D_STEALTH_TIP,
  PART1D_HIDE_NOTICE,
  PART1E_GRID_WARNING_TITLE,
  PART1E_GRID_WARNING_BODY,
  PART1E_INPATIENT_VO,
  PART2A_IDS,
  PART2A_TEXT,
  PART2B_IDS,
  PART2C_IDS,
  PART2C_TEXT,
  PART2D_IDS,
  PART2D_TEXT,
  SAVE_STORAGE_KEY,
  SECURITY_SAFE_CODE,
  SEQ1_KEY_IDS,
  SEQ1_NOTE_IDS,
  STARTING_DIARY_IDS,
  WARD1_KEYPAD_CODE,
  ZONE_METADATA,
} from './storyData';
import {
  advanceCorridorLoopStage,
  BATHHOUSE_MAX_Z,
  BATHHOUSE_MIN_Z,
  buildDirectorReplayProgressionState,
  canUnlockSuitesDoor,
  CORRIDOR_2_OFFSET_X,
  CORRIDOR_3_ENTRY_DOOR_ID,
  CORRIDOR_3_FAR_DOOR_ID,
  CORRIDOR_3_OFFSET_X,
  CORRIDOR_LOOP_ENTRY_DOOR_ID,
  CORRIDOR_LOOP_FAR_DOOR_ID,
  computeLookDotToward,
  computeObjectiveBearingDeg,
  getCorridorCenterX,
  getCorridorDoorAjarAngle,
  getCorridorIndexForStage,
  getCorridorLoopLightScale,
  getCorridorLoopMissingNoteHint,
  getCorridorOffsetX,
  getExteriorWindowPeekSpec,
  getRoom12DoorwayReset,
  type ExteriorWindowPeekSpec,
  isCorridorEntryDoorId,
  isCorridorFarDoorId,
  isPatientRoomOpenForLoopStage,
  isWithinActiveCorridorX,
  parsePatientRoomDoorInfo,
  PATIENT_WING_JUNCTION_RETURN,
  resolveFarCorridorDoorAction,
  ROOM_12_VIEWPORT_X,
  ROOM_12_VIEWPORT_Z,
  shouldSilenceAmbientOnInpatientLoad,
  shouldTriggerLoop2ElizabethWindow,
  shouldTriggerLoop3CeilingSurgeon,
  shouldUnloopInsideBathhouse,
  SUITES_MAIN_DOOR_ID,
} from './part2Logic';
import {
  CRUCIFIX_MODEL_URL,
  DEFAULT_CRUCIFIX_OPTIONS,
  DEFAULT_ELIZABETH_OPTIONS,
  DEFAULT_FAT_OLD_MAN_OPTIONS,
  DEFAULT_GAME_DEMON_OPTIONS,
  ELIZABETH_MODEL_URL,
  FAT_OLD_MAN_MODEL_URL,
  GAME_DEMON_MODEL_URL,
  getLoadedModelSync,
  instantiateModelClone,
  loadModelTemplate,
  preloadHospitalModels,
} from './modelRegistry';
import {
  loadSurgeonModelOnce,
  SurgeonDirector,
  SurgeonHauntPhase,
  type SurgeonLoadedAsset,
} from './surgeonAI';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  ActiveModal,
  ChapterCardData,
  DirectorSequenceId,
  DirectorSurgeonMode,
  FloorSurface,
  GameSettings,
  HudSnapshot,
  InteractableKind,
  LoadingProgress,
  LoopStage,
  OnboardingTipData,
  SaveData,
  ZoneId,
} from './types';
import { VhsRenderPipeline } from './vhsRenderer';
import {
  AabbCollider,
  buildZoneWorld,
  BuiltZone,
  HideLocker,
  SwingingDoor,
  WorldInteractable,
} from './worldBuilder';

const _forwardVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _rayCenter = new THREE.Vector2(0, 0);
const _offBulbColor = new THREE.Color(0x0b0d0e);
const _litBulbColor = new THREE.Color();
const _finalBulbColor = new THREE.Color();
const _strobeOffBulbColor = new THREE.Color(0x330707);
const _aqDummy = new THREE.Object3D();
const _aqOffBulbColor = new THREE.Color(0x131719);
const _aqOnBulbColor = new THREE.Color(0xb8f4ff);
const _aqOffWaterColor = new THREE.Color(0x0f191b);
const _aqOnWaterColor = new THREE.Color(0x1d8a96);
const _aqOffBackdropColor = new THREE.Color(0x283236);
const _aqOnBackdropColor = new THREE.Color(0xffffff);
const _surgeonLookDir = { x: 0, z: -1 };

const SPOT_POOL_SIZE = 8;
const SPOT_SHADOW_COUNT = 3;
const POINT_POOL_SIZE = 6;

interface SpotPoolCandidate {
  fl: import('./worldBuilder').FlickerLight;
  distSq: number;
  fade: number;
  shadowScore: number;
}

interface PointPoolCandidate {
  pos: THREE.Vector3;
  colorHex: number;
  intensity: number;
  distance: number;
  decay: number;
  distSq: number;
}

export type FloorWingWarpId =
  | 'entrance'
  | 'er_dept'
  | 'doctor_rooms'
  | 'patient_wing'
  | 'private_nursing'
  | 'forensic_spine'
  | 'ward1'
  | 'ward2'
  | 'prison'
  | 'medicine'
  | 'autopsy'
  | 'body_intake'
  | 'cold_storage'
  | 'basement'
  | 'basement_service'
  | 'second_floor'
  | 'second_floor_psych'
  | 'second_floor_ob'
  | 'second_floor_wards'
  | 'mental_ward_cells'
  | 'third_floor'
  | 'third_floor_supt'
  | 'third_floor_quarters'
  | 'third_floor_solarium'
  | 'third_floor_pharmacy';

const WING_WARP_COORDS: Record<
  FloorWingWarpId,
  { zone: ZoneId; pos: [number, number, number]; yaw: number; label: string }
> = {
  entrance: { zone: 'first_floor', pos: [2.4, 1.65, 16.2], yaw: 0, label: 'Grand Lobby & Waiting Hall' },
  er_dept: { zone: 'first_floor', pos: [14.0, 1.65, 19.2], yaw: -Math.PI / 2, label: '1F Emergency Dept (ER)' },
  doctor_rooms: { zone: 'first_floor', pos: [2.0, 1.65, -8.8], yaw: 0, label: 'Floor 1F · Doctor Foyer' },
  patient_wing: { zone: 'inpatient_wing', pos: [-12.2, 1.65, -17.3], yaw: 0, label: 'Inpatient Wing (Rooms 1–12)' },
  private_nursing: { zone: 'inpatient_wing', pos: [-29.9, 1.65, -17.3], yaw: 0, label: 'Private Nursing Suites 1–4' },
  forensic_spine: { zone: 'forensic_wing', pos: [0, 1.65, -2.0], yaw: 0, label: 'Forensic, Rad, Blood & 8-ICU' },
  ward1: { zone: 'ward_01', pos: [9.3, 1.65, -2.7], yaw: Math.PI / 2, label: 'Ward 01 Male' },
  ward2: { zone: 'ward_02', pos: [-9.3, 1.65, -4.7], yaw: -Math.PI / 2, label: 'Ward 02 Female' },
  prison: { zone: 'prison', pos: [12.2, 1.65, 0], yaw: Math.PI / 2, label: 'Prisoner Detention Block' },
  medicine: { zone: 'first_floor', pos: [-12.8, 1.65, -2.9], yaw: 0, label: 'Patients Registry (Room 110)' },
  autopsy: { zone: 'autopsy', pos: [-9.2, 1.65, 0], yaw: -Math.PI / 2, label: '2F Surgery OR-1 & Room Z' },
  body_intake: { zone: 'mortuary', pos: [-11.0, 1.65, -3.2], yaw: 0, label: 'Post-Mortem Corridor & Intake' },
  cold_storage: { zone: 'mortuary', pos: [-53.5, 1.65, 0], yaw: Math.PI / 2, label: 'Post-Mortem Mortuary & Cold Stor' },
  basement: { zone: 'basement', pos: [23.1, 5.25, 0], yaw: Math.PI / 2, label: 'Hospital Basement (B1-W)' },
  basement_service: { zone: 'basement_service', pos: [20.9, 1.65, 6.4], yaw: Math.PI / 2, label: 'Sub-Level B1-East (Supply & Freight)' },
  second_floor: { zone: 'second_floor', pos: [7.4, 1.65, 8.3], yaw: Math.PI / 2, label: 'Floor 2X · Elevator Cab' },
  second_floor_psych: { zone: 'second_floor', pos: [13.2, 1.65, 2.2], yaw: -Math.PI / 2, label: 'Floor 2X · Suite 204 & EEG' },
  second_floor_ob: { zone: 'second_floor', pos: [15.0, 1.65, 9.0], yaw: -Math.PI / 2, label: 'Floor 2X · OB & Nursery' },
  second_floor_wards: { zone: 'mental_ward', pos: [-15.8, 1.65, 1.5], yaw: -Math.PI / 2, label: 'Mental Ward · Dayroom & Airlock' },
  mental_ward_cells: { zone: 'mental_ward', pos: [3.2, 1.65, -10.0], yaw: -Math.PI / 2, label: 'Mental Ward · Seclusion 2B-1..6' },
  third_floor: { zone: 'third_floor', pos: [7.4, 1.65, 8.3], yaw: Math.PI / 2, label: 'Floor 3F · Penthouse Rotunda' },
  third_floor_supt: { zone: 'third_floor', pos: [-0.5, 1.65, -17.0], yaw: 0, label: '3F · Supt. Office & Quarters' },
  third_floor_quarters: { zone: 'third_floor_quarters', pos: [-1.5, 1.65, 0], yaw: Math.PI / 2, label: '3F West · Resident Quarters & Canteen' },
  third_floor_solarium: { zone: 'third_floor_solarium', pos: [20.2, 1.65, 0], yaw: -Math.PI / 2, label: '3F East · Grand Auditorium' },
  third_floor_pharmacy: { zone: 'third_floor_solarium', pos: [11.0, 1.65, 3.6], yaw: Math.PI, label: '3F East · Osteology & Skeleton Hall' },
};

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOpenModal: (modal: ActiveModal) => void;
  onContextLost: (lost: boolean) => void;
  onSettingsSync?: (settings: GameSettings) => void;
  onLoadingProgress?: (progress: LoadingProgress) => void;
}

export class GameEngine {
  private static readonly STANDING_EYE_HEIGHT = 1.52;
  private static readonly BASE_FOV = 58;
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly vhsPipeline: VhsRenderPipeline;
  private readonly textures: ProceduralTextureSet;
  public readonly audio: BinauralAudioEngine;
  private readonly raycaster = new THREE.Raycaster();
  private envMapTex: THREE.Texture | null = null;

  private readonly camcorderSpot: THREE.SpotLight;
  private readonly camcorderSpillSpot: THREE.SpotLight;
  private readonly camcorderFillLight: THREE.PointLight;
  private readonly nightVisionSpot: THREE.SpotLight;
  private readonly nightVisionFill: THREE.PointLight;
  private readonly lighterLight: THREE.PointLight;
  private readonly heavyTorchSpot: THREE.SpotLight;
  private readonly heavyTorchSpill: THREE.SpotLight;
  private readonly camcorderTarget = new THREE.Object3D();
  private readonly ambientLight: THREE.HemisphereLight;
  private readonly spotPool: Array<{
    light: THREE.SpotLight;
    target: THREE.Object3D;
    assignedFl: import('./worldBuilder').FlickerLight | null;
  }> = [];
  private readonly pointPool: THREE.PointLight[] = [];
  private readonly spotCandidates: SpotPoolCandidate[] = [];
  private readonly pointCandidates: PointPoolCandidate[] = [];
  private readonly shadowedSpotLights = new Set<import('./worldBuilder').FlickerLight>();

  private currentZone: BuiltZone | null = null;
  private customRuntimeHitBoxes: THREE.Mesh[] = [];
  private customRuntimeProps: THREE.Object3D[] = [];
  private zoneBaseAmbient = 0.009;
  private settings: GameSettings;

  // Player & Runtime State
  private isPlaying = false;
  private isPaused = false;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private zoneId: ZoneId = 'first_floor';
  private playerPos = new THREE.Vector3(0, GameEngine.STANDING_EYE_HEIGHT, 17.1);
  private yaw = 0;
  private pitch = 0;
  private prevYawForBank = 0;
  private rollBank = 0;
  private bobPhase = 0;
  private stepDistAccum = 0;
  private sprintExhausted = false;
  private sprintFovOffset = 0;

  private battery = 100;
  private spareCells = 3;
  private batteryReloading = false;
  private batteryReloadTimer = 0;
  private readonly batteryReloadDuration = 2.2;
  private batteryReloadStartPct = 0;
  private preReloadFlashlight = true;
  private preReloadHeavyTorch = false;
  private preReloadNightVision = false;
  private flashlightOn = true;
  private hasHeavyTorch = false;
  private heavyTorchOn = false;
  private nightVisionOn = false;
  private lighterOn = false;
  private zoomLevel = 1.0;
  private targetZoom = 1.0;
  private stamina = 100;
  private elapsedTapeSeconds = 0;

  private collectedDiaryIds = new Set<string>();
  private unlockedDoors = new Set<string>();
  private solvedPuzzles = new Set<string>();
  private inventoryKeys = new Set<string>();
  private collectedPickups = new Set<string>();
  private sequence1Flags = new Set<string>();
  private sequence1Completed = false;
  private visitedChapters = new Set<ZoneId>();
  private openedCupboards = new Set<string>();
  private breakerState: [boolean, boolean, boolean] = [false, false, false];
  private activeLightSwitches = new Set<string>();
  private manuallyOffCircuits = new Set<string>();
  private generatorOn = false;
  private hauntCueTimer = 14;
  private newbornCryTimer = 10;
  private directorsPass = false;
  private directorCheatsActive = false;
  private directorSurgeonMode: DirectorSurgeonMode = 'floor';
  private directorSurgeonChase = false;
  private lastSurgeonOnCeiling = false;
  private hasCrucifix = false;
  private crucifixHeld = false;
  private crucifixCooldown = 0;
  private crucifixBanishedTimer = 0;
  private crucifixEquipBlend = 0;
  private crucifixCastPulse = 0;
  private crucifixViewRig: THREE.Group | null = null;
  private crucifixModelHolder: THREE.Group | null = null;
  private crucifixWardLight: THREE.PointLight | null = null;
  private autosaveAccum = 0;
  private initialAssetsLoaded = false;
  private initialFirstFrameDone = false;
  private initialLoadEmittedComplete = false;

  // Overlays
  private prologueActive = false;
  private prologueTimer = 0;
  private prologueCaption: string | null = null;
  private chapterCard: ChapterCardData | null = null;
  private chapterCardTimer = 0;
  private onboardingStep = -1;
  private onboardingStepTimer = 0;
  private customOnboardingTip: OnboardingTipData | null = null;
  private tipPaused = false;
  private activeWhisper: string | null = null;
  private activeWhisperTimer = 0;
  private cutBanner: string | null = null;
  private cutBannerTimer = 0;
  private manualCutTear = 0;
  private hoveredInteractable: WorldInteractable | null = null;
  private firstFloorReturnPos = new THREE.Vector3(0, 1.65, 17.1);
  private firstFloorReturnYaw = 0;
  private readonly surgeonDirector = new SurgeonDirector();
  private playerHits = 0;
  private readonly maxPlayerHits = 2;
  private bloodVignette = 0;
  private damageInvulnTimer = 0;
  private healRecoveryTimer = 0;
  private playerSprinting = false;
  private isCrouching = false;
  private crouchBlend = 0;
  private wasUnderCrawlCover = false;
  private activeHideLocker: HideLocker | null = null;
  private hideSpotCompromised = false;
  private lockerSlitsBlend = 0;
  private notebookUnread = false;
  private noiseDb = 28;
  private noiseSpikeDb = 0;
  private loudNoiseTimer = 0;
  private loudNoisePos: { x: number; z: number } | null = null;
  private isHoldingBreath = false;
  private breathMeter = 100;
  private breathHoldDuration = 0;
  private heavyBreathingTimer = 0;
  private breathStabilized = true;
  private prologueDripTriggered = false;
  private lockerAnim: {
    phase: 'entering' | 'exiting';
    locker: HideLocker;
    elapsed: number;
    duration: number;
    startX: number;
    startZ: number;
    startY: number;
    startYaw: number;
    startPitch: number;
    threshX: number;
    threshZ: number;
    endX: number;
    endZ: number;
    endY: number;
    endYaw: number;
    doorCloseTriggered: boolean;
  } | null = null;
  private hauntPhase: SurgeonHauntPhase = 'dormant';
  private hauntWarningText: string | null = null;
  private surgeonProximity = 0;
  private surgeonPeekGlitch = 0;
  private surgeonHuntUnlocked = false;
  private firstFloorPowerCut = false;
  private inCorridorLoop = false;
  private loopStage: LoopStage = 0;
  private corridorEntryLocked = false;
  private loop4FarDoorExitedOnce = false;
  private hasSuitesKey = false;
  private hasChapelCrucifix = false;
  private loopTeleportCooldown = 0;
  private loop2ElizabethWindowDone = false;
  private loop2Room8RadioDone = false;
  private loop3SurgeonCrawlDone = false;
  private loop2WindowPeekDone = false;
  private loop3WindowPeekDone = false;
  private loadingCorridor3Surgeon = false;
  private loadingExteriorWindowSurgeon = false;
  private elizabethFlash: { entity: THREE.Group; timer: number } | null = null;
  private room12ElizabethEvent: {
    entity: THREE.Group;
    roomLight: THREE.PointLight | null;
    timer: number;
  } | null = null;
  private room8OldManEvent: {
    root: THREE.Group;
    light: THREE.PointLight | null;
    timer: number;
    duration: number;
    blackoutTimer: number;
    flashTriggered: boolean;
    baseY: number;
  } | null = null;
  private corridor3SurgeonEvent: {
    root: THREE.Group;
    modelPivot: THREE.Object3D;
    mixer: THREE.AnimationMixer | null;
    crawlAction: THREE.AnimationAction | null;
    landingAction: THREE.AnimationAction | null;
    walkAction: THREE.AnimationAction | null;
    phase: 'crawl' | 'drop' | 'walk';
    z: number;
    timer: number;
    ceilingBlend: number;
    dropTimer: number;
    scrapeCooldown: number;
  } | null = null;
  private exteriorWindowSurgeonEvent: {
    root: THREE.Group;
    mixer: THREE.AnimationMixer | null;
    rimLight: THREE.PointLight | null;
    baseYaw: number;
    timer: number;
  } | null = null;
  private surgeonLoadedAsset: SurgeonLoadedAsset | null = null;
  private loop4Room12ExitTriggered = false;
  private camcorderCrashBlackout = 0;
  private camcorderCrashTimer = 0;
  private loop4ExitEvent: {
    phase: 'roar_lock' | 'warning_active' | 'demon_crashing' | 'done';
    timer: number;
    roarEnded: boolean;
    gazeAccum: number;
    demonGroup: THREE.Group | null;
    demonMat: THREE.MeshStandardMaterial | null;
    backLight: THREE.PointLight | null;
    demonX: number;
    demonZ: number;
  } | null = null;
  private loungeEncounterPhase: 'idle' | 'awaiting_turn' | 'standing_up' | 'active_chase' = 'idle';
  private loungeSofaSpawned = false;
  private loungeGlitchBurst = 0;
  private loungeGlitchCueCooldown = 0;
  private loungeWakeOrigin = new THREE.Vector2(2.85, -15.95);
  private loungeBlackoutElapsed = 0;
  private generatorCranks = 0;
  private interactHoldActive = false;
  private crankHoldProgress = 0;
  private lastCrankCompleteTime = -10;
  private breathHeartbeatTimer = 0;
  private hideSpotUses = new Map<string, number>();
  private lastUsedHideSpotKey: string | null = null;
  private lastUsedHideSpotPos: { x: number; z: number } | null = null;
  private ward1ElizabethEvent: {
    phase: 'playing_voice' | 'awaiting_look' | 'locking_gaze';
    entity: THREE.Group;
    basePos: THREE.Vector3;
    pos: THREE.Vector3;
    anchorYaw: number;
    anchorPitch: number;
    lookHoldTimer: number;
    voiceSpoken: boolean;
    voiceFailSafeTimer: number;
  } | null = null;
  private warningCueTimer = 0.8;
  private warningFlashlightMult = 1.0;
  private elevatorRide: {
    timer: number;
    duration: number;
    humPlayed: boolean;
    switched: boolean;
    doorOpened: boolean;
    targetZone: ZoneId;
    destPos: [number, number, number];
    destYaw: number;
    destDoorId: string;
    bannerText: string;
    arrivalWhisper: string;
    triggerChapter: boolean;
    shakeY: number;
    shakeRoll: number;
  } | null = null;
  private zoneTransition: {
    phase: 'out' | 'in';
    timer: number;
    durationOut: number;
    durationIn: number;
    targetZone: ZoneId;
    targetPos?: THREE.Vector3;
    targetYaw?: number;
    cutBannerText?: string;
    whisperText?: string;
    triggerChapter?: boolean;
  } | null = null;

  private keys = new Set<string>();
  private touchMoveF = 0;
  private touchMoveR = 0;
  private touchSprinting = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private raycastAccum = 0;
  private frameId = 0;
  private disposed = false;
  private isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
  private needsPausedRender = true;
  private lastHudSnapshot: HudSnapshot | null = null;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = {
      ...initialSettings,
      difficulty: normalizeDifficulty(initialSettings.difficulty),
      realisticShadows: Boolean(initialSettings.realisticShadows),
    };
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.directorsPass = this.loadStoredDirectorsPass();
    this.directorCheatsActive = this.directorsPass;
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.isRealisticShadowsActive();
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.updateRendererPixelRatio();
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.borderColor = '#e8e1e1';
    this.renderer.domElement.tabIndex = -1;
    this.renderer.domElement.style.outline = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010202);
    this.scene.fog = new THREE.FogExp2(0x010202, 0.026);
    this.scene.environmentIntensity = 0.008;
    this.syncEnvironmentLighting();

    this.camera = new THREE.PerspectiveCamera(GameEngine.BASE_FOV, width / height, 0.08, 120);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.buildCrucifixViewRig();

    this.ambientLight = new THREE.HemisphereLight(0xdce6f0, 0x161412, 0.004);
    this.scene.add(this.ambientLight);

    // Fixed dynamic pool of zone lights (avoids recompiling shaders per zone / exceeding mobile uniform limits)
    for (let i = 0; i < SPOT_POOL_SIZE; i += 1) {
      const spot = new THREE.SpotLight(0xfff5e4, 0, 18, Math.PI / 3, 0.55, 1.5);
      const target = new THREE.Object3D();
      spot.castShadow = false;
      if (i < SPOT_SHADOW_COUNT) {
        const res = i === 0 ? 1024 : 768;
        spot.shadow.mapSize.set(res, res);
        spot.shadow.camera.near = 0.28;
        spot.shadow.camera.far = 11.5;
        spot.shadow.bias = -0.00035;
        spot.shadow.normalBias = 0.022;
        spot.shadow.radius = 2.8;
        spot.shadow.focus = 0.88;
      }
      spot.target = target;
      this.scene.add(spot, target);
      this.spotPool.push({ light: spot, target, assignedFl: null });
    }
    for (let i = 0; i < POINT_POOL_SIZE; i += 1) {
      const pt = new THREE.PointLight(0xfff5e4, 0, 12, 1.6);
      pt.castShadow = false;
      this.scene.add(pt);
      this.pointPool.push(pt);
    }

    // Sony Betamovie Halogen Lamp + Peripheral Spill + Fill
    this.camcorderSpot = new THREE.SpotLight(0xfff5e4, 7.5, 22, Math.PI / 3.6, 0.62, 1.42);
    this.camcorderSpot.castShadow = false;
    this.camcorderSpot.shadow.mapSize.set(1024, 1024);
    this.camcorderSpot.shadow.camera.near = 0.18;
    this.camcorderSpot.shadow.camera.far = 17;
    this.camcorderSpot.shadow.bias = -0.00028;
    this.camcorderSpot.shadow.normalBias = 0.018;
    this.camcorderSpot.shadow.radius = 2.4;
    this.camcorderSpot.shadow.focus = 0.92;
    this.scene.add(this.camcorderSpot, this.camcorderTarget);
    this.camcorderSpot.target = this.camcorderTarget;

    this.camcorderSpillSpot = new THREE.SpotLight(0xf6eedf, 2.2, 13, Math.PI / 2.2, 0.85, 1.45);
    this.camcorderSpillSpot.castShadow = false;
    this.camcorderSpillSpot.target = this.camcorderTarget;
    this.scene.add(this.camcorderSpillSpot);

    this.camcorderFillLight = new THREE.PointLight(0xeef5f8, 1.1, 6.2, 1.7);
    this.scene.add(this.camcorderFillLight);

    // Heavy Inspection Torch [Q]
    this.heavyTorchSpot = new THREE.SpotLight(0xfff6e5, 0, 32, Math.PI / 4.0, 0.5, 1.25);
    this.heavyTorchSpot.castShadow = false;
    this.heavyTorchSpot.shadow.mapSize.set(1024, 1024);
    this.heavyTorchSpot.shadow.camera.near = 0.18;
    this.heavyTorchSpot.shadow.camera.far = 23;
    this.heavyTorchSpot.shadow.bias = -0.00028;
    this.heavyTorchSpot.shadow.normalBias = 0.018;
    this.heavyTorchSpot.shadow.radius = 2.2;
    this.heavyTorchSpot.shadow.focus = 0.92;
    this.heavyTorchSpot.target = this.camcorderTarget;
    this.scene.add(this.heavyTorchSpot);

    this.heavyTorchSpill = new THREE.SpotLight(0xfff3de, 0, 18, Math.PI / 2.1, 0.8, 1.3);
    this.heavyTorchSpill.castShadow = false;
    this.heavyTorchSpill.target = this.camcorderTarget;
    this.scene.add(this.heavyTorchSpill);

    // NightShot IR Emitter (illuminates dark interiors without alerting the Surgeon)
    this.nightVisionSpot = new THREE.SpotLight(0xd9fce8, 0, 17, Math.PI / 2.5, 0.72, 1.35);
    this.nightVisionSpot.castShadow = false;
    this.nightVisionSpot.target = this.camcorderTarget;
    this.scene.add(this.nightVisionSpot);

    this.nightVisionFill = new THREE.PointLight(0xcbf7de, 0, 6.2, 1.5);
    this.scene.add(this.nightVisionFill);

    // Emergency brass lighter [L] — softly bright ~6m warm flame, usable anytime without battery drain
    this.lighterLight = new THREE.PointLight(0xffa44c, 0, 6.0, 1.78);
    this.lighterLight.castShadow = false;
    this.scene.add(this.lighterLight);

    this.vhsPipeline = new VhsRenderPipeline(width / height);
    this.vhsPipeline.uniforms.uGrain.value = this.settings.vhsGrain;
    this.textures = createProceduralTextures(Math.min(2, this.renderer.capabilities.getMaxAnisotropy()));
    this.audio = new BinauralAudioEngine();
    this.audio.setMasterVolume(this.settings.masterVolume);
    void this.audio.preloadVoice('blake_entry2');

    this.raycaster.layers.set(1);
    this.raycaster.far = 4.2;

    this.callbacks.onLoadingProgress?.({
      phase: 'lobby',
      label: 'Building Hospital Lobby...',
      loaded: 0,
      total: 20,
      isComplete: false,
    });

    this.loadZone('first_floor', true);
    this.surgeonDirector.detachFromScene();

    const hospitalLoadPromise = preloadHospitalModels((loaded, total) => {
      if (this.disposed || this.initialLoadEmittedComplete) return;
      this.callbacks.onLoadingProgress?.({
        phase: 'models',
        label:
          loaded < total
            ? `Loading Hospital Props (${loaded}/${total})...`
            : 'Preparing Entity Rig...',
        loaded,
        total: total + 1,
        isComplete: false,
      });
    });

    const surgeonLoadPromise = this.surgeonDirector.preload();

    void Promise.all([hospitalLoadPromise, surgeonLoadPromise]).then(() => {
      if (this.disposed) return;
      this.initialAssetsLoaded = true;
      this.tryFinalizeInitialLoad();
    });

    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private tryFinalizeInitialLoad(): void {
    if (this.disposed || this.initialLoadEmittedComplete) return;
    if (!this.initialAssetsLoaded) return;

    if (!this.initialFirstFrameDone) {
      this.callbacks.onLoadingProgress?.({
        phase: 'finalizing',
        label: 'Compiling Scene...',
        loaded: 20,
        total: 20,
        isComplete: false,
      });
      return;
    }

    this.initialLoadEmittedComplete = true;
    this.callbacks.onLoadingProgress?.({
      phase: 'ready',
      label: 'Ready',
      loaded: 20,
      total: 20,
      isComplete: true,
    });
  }

  private updateRendererPixelRatio(): void {
    const targetDpr =
      this.isSoftwareGl || !this.isRawVisualsActive()
        ? 1
        : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(targetDpr);
  }

  private ensureEnvMap(): void {
    if (this.envMapTex) return;
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envMapTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();
  }

  private syncEnvironmentLighting(): void {
    if (this.isRawVisualsActive()) {
      this.ensureEnvMap();
      this.scene.environment = this.envMapTex;
    } else {
      this.scene.environment = null;
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public focusViewport(): void {
    const canvas = this.renderer.domElement;
    try {
      if (typeof window.focus === 'function') {
        window.focus();
      }
      canvas.focus({ preventScroll: true });
    } catch {
      // ignore focus restrictions
    }
  }

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.draggingLook = false;
  };

  public handleViewportResize(): void {
    this.handleResize();
  }

  private handleVisibilityChange = (): void => {
    this.isDocumentHidden = document.hidden;
    if (this.isDocumentHidden) {
      this.keys.clear();
      this.draggingLook = false;
    } else {
      this.clock.getDelta();
      this.needsPausedRender = true;
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateRendererPixelRatio();
    this.renderer.setSize(w, h);
    this.vhsPipeline.updateInternalSize(w / h);
    this.needsPausedRender = true;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private handleContextRestored = (): void => {
    this.needsPausedRender = true;
    this.callbacks.onContextLost(false);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  public requestPointerLock(): void {
    if (!this.isPlaying || this.isPaused) return;
    this.focusViewport();
    const el = this.renderer.domElement;
    if (document.pointerLockElement !== el && el.requestPointerLock) {
      try {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore browser gesture requirement errors
      }
    }
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.pointerLocked = false;
  }

  public releasePointerLock(): void {
    this.exitPointerLock();
    this.emitHud();
  }

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.isPlaying || this.isPaused) return;
    this.focusViewport();
    this.audio.resume();

    if (this.prologueActive) {
      if (e.button === 0 && !this.pointerLocked) {
        this.requestPointerLock();
      }
      return;
    }

    if (e.button === 2) {
      this.toggleZoom();
      return;
    }

    if (e.button === 0) {
      if (this.lockerAnim) return;
      if (this.activeHideLocker && this.pointerLocked) {
        this.exitHideLocker();
        return;
      }
      if (!this.pointerLocked) {
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.requestPointerLock();
      }
      if (!this.activeHideLocker && this.hoveredInteractable) {
        this.interactWith(this.hoveredInteractable);
      } else if (!this.activeHideLocker && this.hasCrucifix && this.crucifixHeld) {
        this.castCrucifixWard();
      }
    }
  };

  private handleMouseUp = (): void => {
    this.draggingLook = false;
  };

  private clampLookInLocker(): void {
    if (!this.activeHideLocker || this.lockerAnim) return;
    let delta = this.yaw - this.activeHideLocker.insideYaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    delta = THREE.MathUtils.clamp(delta, -0.48, 0.48);
    this.yaw = this.activeHideLocker.insideYaw + delta;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.58, 0.58);
  }

  private clampLookDuringElizabethVoice(): void {
    const ev = this.ward1ElizabethEvent;
    if (!ev || ev.phase !== 'playing_voice') return;
    let deltaYaw = this.yaw - ev.anchorYaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    const maxYawOffset = Math.PI / 6; // ~30 degrees left/right
    deltaYaw = THREE.MathUtils.clamp(deltaYaw, -maxYawOffset, maxYawOffset);
    this.yaw = ev.anchorYaw + deltaYaw;
    const maxPitchOffset = 0.42; // ~24 degrees up/down
    this.pitch = THREE.MathUtils.clamp(
      this.pitch,
      Math.max(-1.32, ev.anchorPitch - maxPitchOffset),
      Math.min(1.32, ev.anchorPitch + maxPitchOffset)
    );
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (
      !this.isPlaying ||
      this.isPaused ||
      this.prologueActive ||
      this.lockerAnim ||
      this.loop4ExitEvent?.phase === 'roar_lock'
    ) {
      return;
    }

    const sens = 0.0021 * this.settings.mouseSensitivity / Math.max(1, this.zoomLevel * 0.72);
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.32, 1.32);
      this.clampLookInLocker();
      this.clampLookDuringElizabethVoice();
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.15;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.15, -1.32, 1.32);
      this.clampLookInLocker();
      this.clampLookDuringElizabethVoice();
    }
  };

  private resolveMappedMoveKey(e: KeyboardEvent): string | null {
    const keyLower = e.key ? e.key.toLowerCase() : '';
    if (keyLower === 'w') return 'KeyW';
    if (keyLower === 'a') return 'KeyA';
    if (keyLower === 's') return 'KeyS';
    if (keyLower === 'd') return 'KeyD';
    if (keyLower === 'arrowup') return 'ArrowUp';
    if (keyLower === 'arrowdown') return 'ArrowDown';
    if (keyLower === 'arrowleft') return 'ArrowLeft';
    if (keyLower === 'arrowright') return 'ArrowRight';
    if (keyLower === 'shift') return e.code === 'ShiftRight' ? 'ShiftRight' : 'ShiftLeft';
    return null;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.isPlaying && !this.isPaused) {
        e.preventDefault();
        if (this.lockerAnim) return;
        if (this.activeHideLocker) {
          this.exitHideLocker();
          return;
        }
        this.setPaused(true);
        this.callbacks.onOpenModal({ type: 'pause' });
      }
      return;
    }

    if (!this.isPlaying || this.isPaused) return;

    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    const mappedMove = this.resolveMappedMoveKey(e);
    if (this.prologueActive) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        this.skipPrologue(true);
      } else if (
        mappedMove === 'KeyW' ||
        mappedMove === 'KeyA' ||
        mappedMove === 'KeyS' ||
        mappedMove === 'KeyD' ||
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD'
      ) {
        this.showWhisper('Intro playing — press Space or E (or click Skip Intro) to move.', 2.6);
      }
      return;
    }

    if (e.code) this.keys.add(e.code);
    if (mappedMove) this.keys.add(mappedMove);

    if (e.code === 'KeyE') {
      e.preventDefault();
      if (!e.repeat) {
        this.setInteractHold(true);
        this.triggerPrimaryInteract();
      }
    } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      e.preventDefault();
      this.toggleCrouch();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      this.toggleFlashlight();
    } else if (e.code === 'KeyQ') {
      e.preventDefault();
      this.toggleHeavyTorch();
    } else if (e.code === 'KeyN') {
      e.preventDefault();
      this.toggleNightVision();
    } else if (e.code === 'KeyL') {
      e.preventDefault();
      this.toggleLighter();
    } else if (e.code === 'KeyZ') {
      e.preventDefault();
      this.toggleZoom();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      this.reloadBatteryCell();
    } else if (e.code === 'KeyX') {
      e.preventDefault();
      this.toggleCrucifix();
    } else if (e.code === 'KeyJ' || e.code === 'Tab') {
      e.preventDefault();
      this.setPaused(true);
      this.callbacks.onOpenModal({ type: 'diary' });
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code) this.keys.delete(e.code);
    const mappedMove = this.resolveMappedMoveKey(e);
    if (mappedMove) this.keys.delete(mappedMove);
    if (e.code === 'KeyE') {
      this.setInteractHold(false);
    }
  };

  public setInteractHold(active: boolean): void {
    if (!active) {
      this.interactHoldActive = false;
      this.crankHoldProgress = 0;
      return;
    }
    if (!this.isPlaying || this.isPaused || this.prologueActive || this.lockerAnim) {
      this.interactHoldActive = false;
      return;
    }
    this.interactHoldActive = true;
  }

  public setTouchMove(moveRight: number, moveForward: number, sprinting: boolean): void {
    this.touchMoveR = THREE.MathUtils.clamp(moveRight, -1, 1);
    this.touchMoveF = THREE.MathUtils.clamp(moveForward, -1, 1);
    this.touchSprinting = sprinting;
  }

  public applyTouchLookDelta(dx: number, dy: number): void {
    if (
      !this.isPlaying ||
      this.isPaused ||
      this.prologueActive ||
      this.lockerAnim ||
      this.loop4ExitEvent?.phase === 'roar_lock'
    ) {
      return;
    }
    const sens = 0.0038 * this.settings.mouseSensitivity / Math.max(1, this.zoomLevel * 0.72);
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.32, 1.32);
    this.clampLookInLocker();
    this.clampLookDuringElizabethVoice();
  }

  public toggleFlashlight(): void {
    if (!this.isPlaying || this.isPaused || this.batteryReloading) return;
    if (!this.flashlightOn && this.battery <= 0 && !this.directorCheatsActive && this.generatorOn) {
      if (this.spareCells > 0) {
        this.reloadBatteryCell();
      } else {
        this.audio.playUiSound('locked');
        this.showWhisper('Betamovie battery depleted — find a spare NiCd cell.', 3.2);
      }
      return;
    }
    this.flashlightOn = !this.flashlightOn;
    this.audio.playUiSound('flashlight_toggle');
    this.triggerHaptic(10);
    this.emitHud();
  }

  public toggleHeavyTorch(): void {
    if (!this.isPlaying || this.isPaused || this.batteryReloading) return;
    if (!this.hasHeavyTorch && !this.directorCheatsActive) {
      this.audio.playUiSound('locked');
      this.showWhisper('No Heavy Torch equipped — use your Camcorder Lamp or Night Vision.');
      return;
    }
    if (!this.heavyTorchOn && this.battery <= 0 && !this.directorCheatsActive && this.generatorOn) {
      if (this.spareCells > 0) {
        this.reloadBatteryCell();
      } else {
        this.audio.playUiSound('locked');
        this.showWhisper('Betamovie battery depleted — find a spare NiCd cell.', 3.2);
      }
      return;
    }
    this.heavyTorchOn = !this.heavyTorchOn;
    this.audio.playUiSound('flashlight_toggle');
    this.triggerHaptic(10);
    this.emitHud();
  }

  public toggleNightVision(): void {
    if (!this.isPlaying || this.isPaused || this.batteryReloading) return;
    if (!this.nightVisionOn && this.battery <= 0 && !this.directorCheatsActive && this.generatorOn) {
      if (this.spareCells > 0) {
        this.reloadBatteryCell();
      } else {
        this.audio.playUiSound('locked');
        this.showWhisper('Betamovie battery depleted — find a spare NiCd cell.', 3.2);
      }
      return;
    }
    this.nightVisionOn = !this.nightVisionOn;
    this.audio.playUiSound('nv_toggle');
    this.triggerHaptic(10);
    this.emitHud();
  }

  public toggleLighter(): void {
    if (!this.isPlaying || this.isPaused) return;
    this.lighterOn = !this.lighterOn;
    this.audio.playUiSound('lighter_toggle');
    this.triggerHaptic(8);
    this.emitHud();
  }

  public toggleZoom(): void {
    if (!this.isPlaying || this.isPaused) return;
    this.targetZoom = this.targetZoom > 1.3 ? 1.0 : 2.1;
    this.audio.playUiSound('click');
    this.emitHud();
  }

  private buildCrucifixViewRig(): void {
    const rig = new THREE.Group();
    rig.name = 'HeldCrucifixRig';
    rig.position.set(0.23, -0.225, -0.44);
    rig.visible = false;

    // Crucifix mount oriented so the flat backside (+Z) faces the player camera
    // and the sculpted corpus front (-Z) faces outward toward demons (no hand/arm in view).
    const modelHolder = new THREE.Group();
    modelHolder.position.set(0, -0.17, 0);
    modelHolder.rotation.y = Math.PI;
    rig.add(modelHolder);

    const fallbackCross = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0x9b7a42, roughness: 0.42, metalness: 0.52 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3f2618, roughness: 0.72, metalness: 0.08 });
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.024), woodMat);
    barV.position.set(0, 0.17, 0);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.032, 0.024), woodMat);
    barH.position.set(0, 0.23, 0);
    const frontStud = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.014), goldMat);
    frontStud.position.set(0, 0.21, 0.016);
    fallbackCross.add(barV, barH, frontStud);
    modelHolder.add(fallbackCross);

    const attachCrucifixTpl = (tpl: NonNullable<ReturnType<typeof getLoadedModelSync>>) => {
      modelHolder.remove(fallbackCross);
      fallbackCross.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      goldMat.dispose();
      woodMat.dispose();
      const clone = instantiateModelClone(tpl, { castShadow: false, receiveShadow: false });
      modelHolder.add(clone);
      rig.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
        }
      });
    };

    const cached = getLoadedModelSync(CRUCIFIX_MODEL_URL);
    if (cached) {
      attachCrucifixTpl(cached);
    } else {
      void loadModelTemplate(CRUCIFIX_MODEL_URL, DEFAULT_CRUCIFIX_OPTIONS).then((tpl) => {
        if (!tpl || this.disposed) return;
        attachCrucifixTpl(tpl);
      });
    }

    const wardLight = new THREE.PointLight(0xffcf88, 0, 7.5, 1.5);
    wardLight.position.set(-0.05, 0.08, -0.14);
    wardLight.castShadow = false;
    rig.add(wardLight);

    rig.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
      }
    });

    this.crucifixViewRig = rig;
    this.crucifixModelHolder = modelHolder;
    this.crucifixWardLight = wardLight;
    this.camera.add(rig);
  }

  private updateCrucifixRig(dt: number): void {
    const rig = this.crucifixViewRig;
    if (!rig) return;
    const show =
      this.isPlaying &&
      !this.prologueActive &&
      this.hasCrucifix &&
      this.crucifixHeld &&
      !this.activeHideLocker &&
      !this.lockerAnim;
    this.crucifixEquipBlend = THREE.MathUtils.damp(this.crucifixEquipBlend, show ? 1 : 0, 12, dt);
    if (this.crucifixCastPulse > 0) {
      this.crucifixCastPulse = Math.max(0, this.crucifixCastPulse - dt * 1.9);
    }
    if (this.crucifixEquipBlend < 0.02) {
      rig.visible = false;
      if (this.crucifixWardLight) this.crucifixWardLight.intensity = 0;
      return;
    }

    rig.visible = true;
    const pulse = Math.sin(Math.min(1, this.crucifixCastPulse) * Math.PI);
    const swayX = Math.sin(this.bobPhase * 0.5) * 0.008;
    const swayY = Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.005;
    const equipDrop = (1 - this.crucifixEquipBlend) * 0.24;

    const rigX = 0.23 - pulse * 0.065 + swayX;
    const rigZ = -0.44 + pulse * 0.02;
    const halfFovRad = THREE.MathUtils.degToRad(Math.max(this.camera.fov, 68) * 0.5);
    const frustumBottomY = -Math.abs(rigZ) * Math.tan(halfFovRad);
    // Keep the lower shaft anchored below the bottom screen edge so no floating end is ever exposed.
    const maxSafeRigY = frustumBottomY + 0.11;
    const rigY = Math.min(-0.225 + pulse * 0.028 - swayY - equipDrop, maxSafeRigY);

    rig.position.set(rigX, rigY, rigZ);
    rig.rotation.set(
      -0.04 - pulse * 0.09 + (1 - this.crucifixEquipBlend) * 0.35,
      -0.08 + pulse * 0.05,
      0.03
    );

    if (this.crucifixWardLight) {
      const idleGlow = this.crucifixCooldown <= 0 ? 0.22 : 0.04;
      this.crucifixWardLight.intensity = (idleGlow + pulse * 3.8) * this.crucifixEquipBlend;
    }
  }

  public toggleCrucifix(): void {
    if (!this.isPlaying || this.isPaused || this.prologueActive || this.activeHideLocker || this.lockerAnim) {
      return;
    }
    if (!this.hasCrucifix) {
      this.showWhisper('Find the Sacred Crucifix on the 2F Hospital Chapel altar first.', 3.0);
      return;
    }
    this.crucifixHeld = !this.crucifixHeld;
    this.audio.playUiSound('click');
    this.showWhisper(
      this.crucifixHeld
        ? 'Crucifix raised — tap Cast to ward away demons.'
        : 'Crucifix lowered.',
      2.4
    );
    this.emitHud();
  }

  public castCrucifixWard(): void {
    if (
      !this.isPlaying ||
      this.isPaused ||
      this.prologueActive ||
      this.activeHideLocker ||
      this.lockerAnim
    ) {
      return;
    }
    if (!this.hasCrucifix) {
      this.showWhisper('Take the Crucifix from the 2F Chapel altar first.', 2.8);
      return;
    }
    if (!this.crucifixHeld) {
      this.crucifixHeld = true;
    }
    if (this.crucifixCooldown > 0) {
      this.audio.playUiSound('click');
      this.showWhisper(
        `Crucifix recharging — ready in ${Math.ceil(this.crucifixCooldown)}s.`,
        2.0
      );
      this.emitHud();
      return;
    }

    this.crucifixCastPulse = 1.0;
    this.audio.playUiSound('crucifix_ward');

    _surgeonLookDir.x = -Math.sin(this.yaw);
    _surgeonLookDir.z = -Math.cos(this.yaw);

    let banishedApparition = false;
    if (this.currentZone) {
      for (const anchor of Object.values(this.currentZone.marbasAnchors)) {
        if (!anchor.visible) continue;
        const dx = anchor.position.x - this.playerPos.x;
        const dz = anchor.position.z - this.playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 16.0) {
          anchor.visible = false;
          banishedApparition = true;
        }
      }
    }

    const fullDormantSec = this.surgeonDirector.getFullDormantCooldown(this.settings.difficulty);
    const result = this.currentZone
      ? this.surgeonDirector.banishByCrucifix(
          this.currentZone,
          this.playerPos,
          _surgeonLookDir,
          fullDormantSec,
          this.directorCheatsActive
        )
      : 'no_target';

    if (result === 'banished_active') {
      this.crucifixCooldown = 22;
      this.crucifixBanishedTimer = Math.round(fullDormantSec);
      this.manualCutTear = 0.22;
      this.audio.playUiSound('haunt_vanish');
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.hauntWarningText = this.surgeonDirector.getWarningText();
      this.showWhisper('The crucifix blazes — the demon recoils and is banished until its next hunt!', 4.5);
    } else if (result === 'suppressed_warning') {
      this.crucifixCooldown = 22;
      this.crucifixBanishedTimer = Math.round(fullDormantSec);
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.hauntWarningText = this.surgeonDirector.getWarningText();
      this.showWhisper('Sacred ward repels the approaching breach until the next hunt!', 4.0);
    } else if (banishedApparition) {
      this.crucifixCooldown = 14;
      this.showWhisper('The apparition dissolves in the crucifix light! (14s recharge)', 3.6);
    } else {
      this.crucifixCooldown = 5;
      this.showWhisper('Crucifix raised — no demon nearby.', 2.2);
    }
    this.emitHud();
  }

  public applyPinchZoom(scaleRatio: number): void {
    if (!this.isPlaying || this.isPaused || this.prologueActive) return;
    if (!Number.isFinite(scaleRatio) || scaleRatio <= 0) return;
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * scaleRatio, 1.0, 4.0);
  }

  public toggleCrouch(): void {
    if (
      !this.isPlaying ||
      this.isPaused ||
      this.prologueActive ||
      this.elevatorRide ||
      this.zoneTransition ||
      this.lockerAnim
    ) {
      return;
    }
    if (this.activeHideLocker) {
      this.exitHideLocker();
      return;
    }
    if (this.isCrouching) {
      if (this.isStandingBlocked()) {
        this.showWhisper("Can't stand up beneath bed.", 2.4);
        return;
      }
      this.isCrouching = false;
      this.audio.playUiSound('click');
      this.emitHud();
      return;
    }
    this.isCrouching = true;
    this.playerSprinting = false;
    this.audio.playUiSound('click');
    this.emitHud();
  }

  private lerpAngleShortest(from: number, to: number, t: number): number {
    let diff = to - from;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return from + diff * t;
  }

  private findSafeLockerThreshold(locker: HideLocker): { x: number; z: number } {
    const zone = this.currentZone;
    let ex = locker.exitPos.x;
    let ez = locker.exitPos.z;
    if (zone && this.isWorldPositionBlocked(ex, ez, zone.colliders, zone.swingingDoors)) {
      const candidates: Array<[number, number]> = [
        [locker.exitPos.x + 0.35, locker.exitPos.z],
        [locker.exitPos.x - 0.35, locker.exitPos.z],
        [locker.exitPos.x, locker.exitPos.z + 0.35],
        [locker.exitPos.x, locker.exitPos.z - 0.35],
      ];
      for (const [cx, cz] of candidates) {
        if (!this.isWorldPositionBlocked(cx, cz, zone.colliders, zone.swingingDoors)) {
          ex = cx;
          ez = cz;
          break;
        }
      }
    }
    return { x: ex, z: ez };
  }

  private enterHideLocker(locker: HideLocker): void {
    if (!this.currentZone || this.activeHideLocker || this.lockerAnim) return;
    this.hideSpotCompromised = this.surgeonDirector.isPlayerCurrentlySpotted();
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.wasUnderCrawlCover = false;
    this.playerSprinting = false;
    this.activeHideLocker = locker;
    locker.occupied = true;
    locker.doorMesh.visible = true;
    locker.targetAngle = 1.62;
    locker.interactable.subLabel = 'Exit Locker';
    this.hoveredInteractable = null;

    this.lastUsedHideSpotKey = locker.id;
    this.lastUsedHideSpotPos = { x: locker.exitPos.x, z: locker.exitPos.z };
    this.hideSpotUses.set(locker.id, (this.hideSpotUses.get(locker.id) ?? 0) + 1);

    const thresh = this.findSafeLockerThreshold(locker);
    const baseFloor = this.computeFloorYAt(locker.insidePos.x, locker.insidePos.z);
    this.lockerAnim = {
      phase: 'entering',
      locker,
      elapsed: 0,
      duration: 0.84,
      startX: this.playerPos.x,
      startZ: this.playerPos.z,
      startY: this.playerPos.y,
      startYaw: this.yaw,
      startPitch: this.pitch,
      threshX: thresh.x,
      threshZ: thresh.z,
      endX: locker.insidePos.x,
      endZ: locker.insidePos.z,
      endY: baseFloor + 1.65,
      endYaw: locker.insideYaw,
      doorCloseTriggered: false,
    };

    this.audio.playUiSound('locker_door');
    this.triggerNoiseSpike(74, locker.worldPos);
    this.triggerHaptic(20);
    if (this.hideSpotCompromised) {
      this.showWhisper('The Surgeon saw you enter this locker!', 3.2);
    } else {
      this.showWhisper('Inside locker — hold Breath to stay quiet.', 2.8);
    }
    this.emitHud();
  }

  public exitHideLocker(instant = false): void {
    if (!instant && this.lockerAnim) return;
    const locker = this.activeHideLocker ?? this.lockerAnim?.locker ?? null;
    this.activeHideLocker = null;
    this.hideSpotCompromised = false;
    this.wasUnderCrawlCover = false;
    this.isHoldingBreath = false;
    this.breathHoldDuration = 0;

    if (instant) {
      this.lockerAnim = null;
      this.lockerSlitsBlend = 0;
      if (locker) {
        locker.occupied = false;
        locker.doorMesh.visible = true;
        locker.currentAngle = 0;
        locker.targetAngle = 0;
        locker.interactable.subLabel = 'Hide Inside Locker';
      }
      return;
    }

    if (!locker) return;

    locker.occupied = false;
    locker.doorMesh.visible = true;
    locker.targetAngle = 1.62;
    locker.interactable.subLabel = 'Hide Inside Locker';

    const thresh = this.findSafeLockerThreshold(locker);
    const floorY = this.computeFloorYAt(thresh.x, thresh.z);
    this.lockerAnim = {
      phase: 'exiting',
      locker,
      elapsed: 0,
      duration: 0.72,
      startX: this.playerPos.x,
      startZ: this.playerPos.z,
      startY: this.playerPos.y,
      startYaw: this.yaw,
      startPitch: this.pitch,
      threshX: thresh.x,
      threshZ: thresh.z,
      endX: thresh.x,
      endZ: thresh.z,
      endY: floorY + GameEngine.STANDING_EYE_HEIGHT,
      endYaw: locker.exitYaw,
      doorCloseTriggered: false,
    };
    this.audio.playUiSound('locker_door');
    this.triggerNoiseSpike(74, locker.worldPos);
    this.triggerHaptic(18);
    this.emitHud();
  }

  public triggerPrimaryInteract(): void {
    if (!this.isPlaying || this.isPaused || this.tipPaused || this.lockerAnim) return;
    this.audio.resume();
    if (this.prologueActive) {
      this.skipPrologue(false);
      return;
    }
    if (this.activeHideLocker) {
      this.exitHideLocker();
      return;
    }
    if (this.hoveredInteractable) {
      this.interactWith(this.hoveredInteractable);
    }
  }

  public skipPrologue(fromUserGesture = true): void {
    if (!this.prologueActive) return;
    this.stopPrologueVoice();
    this.prologueActive = false;
    this.prologueCaption = null;
    this.pitch = 0;
    this.notebookUnread = true;
    this.onboardingStep = 0;
    this.onboardingStepTimer = 9.0;
    this.triggerChapterCard('first_floor');
    this.showWhisper('Flashlight | Night Vision (2x Drain)', 5.0);
    this.triggerHaptic(25);
    if (fromUserGesture) {
      this.requestPointerLock();
    } else {
      this.focusViewport();
    }
    this.emitHud();
  }

  public markNotebookOpened(): void {
    if (this.notebookUnread) {
      this.notebookUnread = false;
      this.emitHud();
    }
  }

  public setHoldBreath(active: boolean): void {
    if (!this.isPlaying || this.isPaused || this.prologueActive) {
      this.isHoldingBreath = false;
      this.breathHoldDuration = 0;
      return;
    }
    const isHiding = Boolean(this.activeHideLocker) || this.isUnderCrawlCover();
    if (active && isHiding) {
      if (!this.isHoldingBreath) {
        this.isHoldingBreath = true;
        this.breathHoldDuration = 0;
        this.triggerHaptic(12);
      }
      this.emitHud();
      return;
    }
    if (!active && this.isHoldingBreath) {
      const surgeonActive =
        this.surgeonDirector.getHauntPhase() === 'active' ||
        this.surgeonDirector.getHauntPhase() === 'appearing';
      const releasedEarly =
        isHiding &&
        !this.breathStabilized &&
        this.breathHoldDuration > 0.08 &&
        (this.breathHoldDuration < 1.1 || this.heavyBreathingTimer > 0 || this.breathMeter <= 5);
      this.isHoldingBreath = false;
      this.breathHoldDuration = 0;
      if (releasedEarly) {
        this.heavyBreathingTimer = Math.max(this.heavyBreathingTimer, 2.2);
        this.audio.playUiSound('breath_gasp');
        this.triggerNoiseSpike(78, this.playerPos);
        this.triggerHaptic([55, 25, 75]);
        if (surgeonActive && this.surgeonDirector.getProximityTo(this.playerPos) > 0.15) {
          this.hideSpotCompromised = true;
          this.showWhisper('You gasped for air—the sound gave away your hiding spot!', 3.6);
        }
      }
      this.emitHud();
    } else if (!active) {
      this.isHoldingBreath = false;
      this.breathHoldDuration = 0;
    }
  }

  private triggerHaptic(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported vibration APIs
    }
  }

  private triggerNoiseSpike(db: number, pos?: { x: number; z: number }): void {
    this.noiseSpikeDb = Math.max(this.noiseSpikeDb, db);
    if (db >= 65) {
      this.loudNoiseTimer = 2.4;
      this.loudNoisePos = pos ? { x: pos.x, z: pos.z } : { x: this.playerPos.x, z: this.playerPos.z };
    }
  }

  private stopPrologueVoice(): void {
    this.audio.stopVoice('blake_entry2', 0.18);
  }

  private playEntry2VoiceOver(): void {
    this.audio.playVoice('blake_entry2', {
      volume: 1.0,
      fadeInSec: 0.05,
      onEnded: () => {
        if (this.prologueActive) {
          this.skipPrologue(false);
        }
      },
    });
  }

  private openMajorTip(tip: OnboardingTipData): void {
    this.customOnboardingTip = { ...tip, isMajor: true };
    this.tipPaused = true;
    this.interactHoldActive = false;
    this.playerSprinting = false;
    this.exitPointerLock();
    this.needsPausedRender = true;
    this.emitHud();
  }

  public dismissOnboardingTip(): void {
    const wasTipPaused = this.tipPaused;
    this.customOnboardingTip = null;
    this.tipPaused = false;
    this.onboardingStep = -1;
    this.onboardingStepTimer = 0;
    this.needsPausedRender = true;
    if (wasTipPaused && !this.isPaused && this.isPlaying) {
      this.requestPointerLock();
    } else if (this.isPlaying && !this.isPaused) {
      this.focusViewport();
    }
    this.emitHud();
  }

  public nextOnboardingTip(): void {
    if (this.customOnboardingTip) {
      const wasTipPaused = this.tipPaused;
      this.customOnboardingTip = null;
      this.tipPaused = false;
      this.needsPausedRender = true;
      if (wasTipPaused && !this.isPaused && this.isPlaying) {
        this.requestPointerLock();
      } else if (this.isPlaying && !this.isPaused) {
        this.focusViewport();
      }
      this.emitHud();
      return;
    }
    if (this.onboardingStep < 0) return;
    if (this.onboardingStep >= 2) {
      this.onboardingStep = -1;
      this.onboardingStepTimer = 0;
    } else {
      this.onboardingStep += 1;
      this.onboardingStepTimer = 9.5;
    }
    this.emitHud();
  }

  private triggerChapterCard(zoneId: ZoneId): void {
    if (this.visitedChapters.has(zoneId)) return;
    this.visitedChapters.add(zoneId);
    this.chapterCard = CHAPTER_CARDS[zoneId];
    this.chapterCardTimer = 3.2;
    this.audio.playUiSound('chapter_sting');
    this.emitHud();
  }

  private loadStoredDirectorsPass(): boolean {
    try {
      const raw = localStorage.getItem(DIRECTORS_PASS_STORAGE_KEY);
      return raw === 'true' || raw === '1';
    } catch {
      return false;
    }
  }

  public isDirectorsPassActive(): boolean {
    return this.directorsPass;
  }

  public isDirectorCheatsActive(): boolean {
    return this.directorCheatsActive;
  }

  private grantDirectorsPassAccess(): void {
    for (const entry of DIARY_ENTRIES) {
      this.collectedDiaryIds.add(entry.id);
    }
    for (const doorId of [
      'swing_opd_door',
      'door_ward1_enter',
      'swing_nurses_door',
      'door_ward2_enter',
      'swing_restricted_wing_door',
      'door_forensic_enter',
      'door_prison_enter',
      'swing_prison_door',
      'swing_med_door',
      'door_autopsy_enter',
      'door_b1e_sealed_enter',
      'door_mortuary_enter',
      'swing_cold_door',
      'door_basement_enter',
      'door_entrance_exit',
      'swing_2f_director_door',
      'door_mental_ward_enter',
      'door_mental_ward_exit',
      'swing_3f_quarters_door',
      'door_3f_quarters_enter',
      'door_quarters_exit',
      'door_3f_solarium_enter',
      'door_solarium_exit',
    ]) {
      this.unlockedDoors.add(doorId);
    }
    this.solvedPuzzles.add('service_breaker');
    this.solvedPuzzles.add('keypad_autopsy');
    this.solvedPuzzles.add('keypad_security_safe');
    this.solvedPuzzles.add('keypad_ward1');
    this.solvedPuzzles.add('basement_fuse_box');
    this.inventoryKeys.add('key_utility_plant');
    this.inventoryKeys.add(SEQ1_KEY_IDS.WARD_01);
    this.inventoryKeys.add(SEQ1_KEY_IDS.LOUNGE_117);
    this.inventoryKeys.add(SEQ1_KEY_IDS.WARD_02);
    this.sequence1Completed = true;
    this.hasHeavyTorch = true;
    this.breakerState = [true, false, true];
    this.generatorOn = true;
    for (const cid of [
      'circuit_generator',
      'circuit_lobby',
      'circuit_patient_wing',
      'circuit_forensic',
      'circuit_opd',
      'circuit_nurses',
      'circuit_ward1',
      'circuit_ward2',
      'circuit_prison',
      'circuit_autopsy',
      'circuit_mortuary',
      'circuit_basement',
      'circuit_basement_boiler',
      'circuit_b1e_east',
      'circuit_b1e_west',
      'circuit_2f_admin',
      'circuit_2f_psych',
      'circuit_2f_wards',
      'circuit_mw_dayroom',
      'circuit_mw_wards',
      'circuit_mw_seclusion',
      'circuit_3f_exec',
      'circuit_3f_service',
      'circuit_3f_quarters',
      'circuit_3f_solarium',
    ]) {
      this.activeLightSwitches.add(cid);
    }
    this.manuallyOffCircuits.clear();
    this.firstFloorPowerCut = false;
    this.spareCells = Math.max(9, this.spareCells);
    this.stamina = 100;
    this.sprintExhausted = false;
    this.syncCurrentZoneState();
  }

  private syncCurrentZoneState(): void {
    const zone = this.currentZone;
    if (!zone) return;

    const powerReady = this.generatorOn || this.directorCheatsActive;

    if (this.directorCheatsActive) {
      for (const item of zone.interactables) {
        if ((item.kind === 'note' || item.kind === 'diary_item') && !item.collected) {
          item.collected = true;
          item.mesh.visible = false;
          item.hitBox.layers.disableAll();
        }
      }
      for (const door of zone.swingingDoors) {
        if (door.locked && !door.permanentlyLocked) {
          door.locked = false;
          door.interactable.label = door.interactable.label.replace(' [Locked]', '');
          door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
        }
      }
    } else {
      for (const door of zone.swingingDoors) {
        if (door.locked && !door.permanentlyLocked && (this.unlockedDoors.has(door.id) || (door.requiredItem && this.inventoryKeys.has(door.requiredItem)))) {
          door.interactable.subLabel = this.unlockedDoors.has(door.id)
            ? door.isOpen
              ? 'Close Door'
              : 'Open Door'
            : `Unlock (${door.interactable.label.replace(' [Locked]', '')})`;
        }
      }
    }

    if (zone.zoneId === 'inpatient_wing') {
      this.syncPart2AInpatientState(zone);
    }

    const genItem = zone.interactables.find((i) => i.id === 'gen_main');
    if (genItem) {
      genItem.label = powerReady
        ? 'Auxiliary Diesel Generator [RUNNING]'
        : 'Auxiliary Diesel Generator [OFFLINE]';
      genItem.subLabel = powerReady
        ? 'Unstable Backup Power Active — Wall Switches Enabled'
        : `Hold Interact to Crank Starter (${this.generatorCranks}/3)`;
      const pilotMat = genItem.mesh.userData.pilotMat as THREE.MeshBasicMaterial | undefined;
      if (pilotMat) {
        pilotMat.color.setHex(powerReady ? 0x34d399 : 0x7f1d1d);
      }
      const leverMesh = genItem.mesh.userData.leverMesh as THREE.Object3D | undefined;
      if (leverMesh) {
        leverMesh.rotation.x = powerReady ? -0.45 : 0.45;
      }
    }

    for (const sw of zone.lightSwitches) {
      const breakerReady =
        !sw.requiresBreakerId || this.solvedPuzzles.has(sw.requiresBreakerId) || this.directorCheatsActive;
      if (!powerReady && sw.requiresGenerator) {
        sw.interactable.subLabel = 'Power Out — Start Backup Generator (East Alcove)';
      } else if (!breakerReady) {
        sw.interactable.subLabel = 'Requires Service Spine Breaker Power';
      } else {
        sw.interactable.subLabel = sw.isOn ? 'Turn Lights OFF' : 'Turn Lights ON';
      }
    }

    const serviceReady = this.solvedPuzzles.has('service_breaker') || this.directorCheatsActive;
    const keypadReady = this.solvedPuzzles.has('keypad_autopsy') || this.directorCheatsActive;
    const boilerFuseReady = this.solvedPuzzles.has('basement_fuse_box') || this.directorCheatsActive;

    const boilerFuseBox = zone.interactables.find((i) => i.id === 'basement_fuse_box');
    if (boilerFuseBox) {
      const fLed = boilerFuseBox.mesh.userData.ledMat as THREE.MeshBasicMaterial | undefined;
      if (fLed) {
        fLed.color.setHex(boilerFuseReady ? 0x62e894 : 0xe06d44);
      }
      boilerFuseBox.subLabel = boilerFuseReady
        ? '20A Boiler Circuit: ENERGIZED'
        : 'Engage 20A Boiler Circuit Breaker';
    }

    const breakerCabinet = zone.interactables.find((i) => i.id === 'breaker_service_cabinet');
    if (breakerCabinet) {
      const brkPilot = breakerCabinet.mesh.userData.pilotMat as THREE.MeshBasicMaterial | undefined;
      if (brkPilot) {
        brkPilot.color.setHex(serviceReady ? 0x62e894 : 0xe06d44);
      }
      breakerCabinet.subLabel = serviceReady
        ? 'Main Relay: ENERGIZED'
        : 'Flip Relay Switches (I UP · II DN · III UP)';
    }

    const elevPanel = zone.interactables.find((i) => i.id === 'elevator_floor_panel');
    if (elevPanel) {
      elevPanel.subLabel = 'Select Floor (1F · 2F · 3F Executive Penthouse)';
    }

    for (const id of ['service_elev_panel_1f', 'service_elev_panel_2f', 'service_elev_panel_3f']) {
      const panel = zone.interactables.find((i) => i.id === id);
      if (panel) {
        panel.subLabel = 'Select Freight Stop (B1-E · 1F · 2F · 3F)';
      }
    }

    const keypad = zone.interactables.find((i) => i.id === 'keypad_autopsy');
    if (keypad) {
      const kLed = keypad.mesh.userData.ledMat as THREE.MeshBasicMaterial | undefined;
      if (kLed) {
        kLed.color.setHex(keypadReady ? 0x5ee090 : 0xd98e3b);
      }
      keypad.subLabel = keypadReady
        ? 'Code 4812 Verified — Surgery Doors Unlocked'
        : '2F Surgery Keypad (Enter Code)';
    }

    const secSafeReady = this.solvedPuzzles.has('keypad_security_safe') || this.directorCheatsActive;
    const secSafe = zone.interactables.find((i) => i.id === 'keypad_security_safe');
    if (secSafe) {
      const sLed = secSafe.mesh.userData.ledMat as THREE.MeshBasicMaterial | undefined;
      if (sLed) {
        sLed.color.setHex(secSafeReady ? 0x5ee090 : 0xd98e3b);
      }
      secSafe.subLabel = secSafeReady
        ? 'Code 3814 Verified — Ward 01 Male Key Claimed'
        : 'Enter 4-digit code for Ward 01 Male Key';
    }

    if (zone.loungeLocker4) {
      const keyTaken = this.collectedPickups.has('pickup_lounge_utility_key');
      zone.loungeLocker4.keyMesh.visible = !keyTaken;
      if (keyTaken || this.openedCupboards.has('lounge_locker_4')) {
        zone.loungeLocker4.isOpen = true;
        zone.loungeLocker4.targetAngle = 1.85;
      }
    }
  }

  public directorWarpToWing(wingId: FloorWingWarpId): void {
    if (!this.directorCheatsActive || !this.isPlaying) return;
    const target = WING_WARP_COORDS[wingId];
    if (!target) return;
    this.audio.resume();
    this.prologueActive = false;
    this.prologueCaption = null;
    this.zoneTransition = null;
    this.elevatorRide = null;
    this.audio.playUiSound('unlock');
    if (wingId === 'ward1') {
      this.firstFloorReturnPos.set(-15.95, 1.65, 5.2);
      this.firstFloorReturnYaw = -Math.PI / 2;
    } else if (wingId === 'ward2') {
      this.firstFloorReturnPos.set(15.35, 1.65, 3.2);
      this.firstFloorReturnYaw = Math.PI / 2;
    } else if (wingId === 'prison') {
      this.firstFloorReturnPos.set(5.7, 1.65, -55.0);
      this.firstFloorReturnYaw = -Math.PI / 2;
    } else if (wingId === 'basement') {
      this.firstFloorReturnPos.set(25.5, -1.95, -15.3);
      this.firstFloorReturnYaw = Math.PI;
    } else if (wingId === 'basement_service' || wingId === 'body_intake' || wingId === 'cold_storage') {
      this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
      this.firstFloorReturnYaw = Math.PI;
    } else if (
      wingId === 'autopsy' ||
      wingId === 'second_floor' ||
      wingId === 'second_floor_psych' ||
      wingId === 'second_floor_ob' ||
      wingId === 'second_floor_wards' ||
      wingId === 'mental_ward_cells' ||
      wingId === 'third_floor' ||
      wingId === 'third_floor_supt' ||
      wingId === 'third_floor_quarters' ||
      wingId === 'third_floor_solarium' ||
      wingId === 'third_floor_pharmacy'
    ) {
      this.firstFloorReturnPos.set(13.2, 1.65, 7.1);
      this.firstFloorReturnYaw = Math.PI / 2;
    }
    if (this.zoneId !== target.zone) {
      this.loadZone(target.zone, false);
    }
    this.playerPos.set(target.pos[0], target.pos[1], target.pos[2]);
    this.yaw = target.yaw;
    this.pitch = 0;
    if (this.currentZone) {
      this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
    }
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
    this.cutBanner = `${ZONE_METADATA[target.zone].title.toUpperCase()} // ${target.label.toUpperCase()}`;
    this.cutBannerTimer = 1.8;
    this.manualCutTear = 0.22;
    this.showWhisper(`Director’s Pass warp: ${target.label}.`);
    this.isPaused = false;
    this.saveCheckpoint();
    this.requestPointerLock();
    this.emitHud();
  }

  public setDirectorsPass(enabled: boolean): void {
    this.directorsPass = enabled;
    this.directorCheatsActive = enabled;
    try {
      localStorage.setItem(DIRECTORS_PASS_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage quota issues
    }
    if (enabled) {
      this.grantDirectorsPassAccess();
      this.surgeonDirector.preload();
      this.battery = 100;
      this.batteryReloading = false;
      this.audio.playUiSound('unlock');
      if (this.isPlaying) {
        this.showWhisper('Director’s Pass active: all doors unlocked, all logs & gear granted.');
      }
    } else {
      this.directorSurgeonChase = false;
      this.directorSurgeonMode = 'floor';
      this.hasHeavyTorch = false;
      this.heavyTorchOn = false;
      if (this.currentZone) {
        this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
        this.hauntPhase = this.surgeonDirector.getHauntPhase();
        this.hauntWarningText = this.surgeonDirector.getWarningText();
        this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
      }
      this.audio.playUiSound('click');
      if (this.isPlaying) {
        this.showWhisper('Director’s Pass disabled.');
      }
    }
    this.updateRendererPixelRatio();
    this.syncEnvironmentLighting();
    this.needsPausedRender = true;
    this.saveCheckpoint();
    this.emitHud();
  }

  public summonDirectorSurgeon(): void {
    if (!this.directorCheatsActive || !this.isPlaying || !this.currentZone) return;
    this.audio.resume();
    this.loungeEncounterPhase = 'idle';
    this.surgeonHuntUnlocked = true;
    this.surgeonDirector.setHuntUnlocked(true);
    _surgeonLookDir.x = -Math.sin(this.yaw);
    _surgeonLookDir.z = -Math.cos(this.yaw);
    this.surgeonDirector.summonNearPlayer(
      this.currentZone,
      this.scene,
      this.playerPos,
      _surgeonLookDir,
      this.directorSurgeonMode,
      this.settings.difficulty
    );
    this.hauntPhase = this.surgeonDirector.getHauntPhase();
    this.hauntWarningText = this.surgeonDirector.getWarningText();
    this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
    this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    this.audio.playUiSound('surgeon_alert');
    this.showWhisper(
      this.directorSurgeonMode === 'ceiling'
        ? 'Surgeon summoned on the ceiling.'
        : 'Surgeon summoned nearby on the floor.',
      3.0
    );
    this.emitHud();
  }

  public setDirectorSurgeonMode(mode: DirectorSurgeonMode): void {
    if (!this.directorCheatsActive) return;
    this.directorSurgeonMode = mode;
    this.surgeonDirector.applyDirectorModeChange(mode);
    this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    this.audio.playUiSound('click');
    if (this.isPlaying) {
      this.showWhisper(
        mode === 'ceiling' ? 'Surgeon movement set to ceiling crawl.' : 'Surgeon movement set to floor walk.',
        2.6
      );
    }
    this.emitHud();
  }

  public setDirectorSurgeonChase(chase: boolean): void {
    if (!this.directorCheatsActive) return;
    this.directorSurgeonChase = chase;
    this.audio.playUiSound('click');
    if (this.isPlaying) {
      this.showWhisper(
        chase ? 'Surgeon targeting set to chase you.' : 'Surgeon targeting set to safe observation.',
        2.8
      );
    }
    this.emitHud();
  }

  public triggerDirectorSurgeonJumpDown(): void {
    if (!this.directorCheatsActive || !this.isPlaying) return;
    const triggered = this.surgeonDirector.triggerDirectorJumpDown(this.playerPos);
    if (!triggered) return;
    this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    this.audio.playUiSound('surgeon_alert');
    this.showWhisper('Surgeon dropping from the ceiling.', 2.6);
    this.emitHud();
  }

  public banishDirectorSurgeon(): void {
    if (!this.directorCheatsActive || !this.isPlaying || !this.currentZone) return;
    const banished = this.surgeonDirector.banishByDirector(this.currentZone, this.playerPos);
    if (!banished) return;
    this.hauntPhase = this.surgeonDirector.getHauntPhase();
    this.hauntWarningText = this.surgeonDirector.getWarningText();
    this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
    this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    this.manualCutTear = 0.22;
    this.audio.playUiSound('haunt_vanish');
    this.showWhisper('Surgeon banished into dormancy.', 2.8);
    this.emitHud();
  }

  public directorBringToElizabeth(): void {
    if (!this.directorCheatsActive || !this.isPlaying) return;
    this.audio.resume();
    this.prologueActive = false;
    this.prologueCaption = null;
    this.zoneTransition = null;
    this.elevatorRide = null;
    this.exitHideLocker(true);
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.lockerSlitsBlend = 0;
    this.disposeWard1ElizabethEvent(false);

    this.firstFloorReturnPos.set(-15.95, 1.65, 5.2);
    this.firstFloorReturnYaw = -Math.PI / 2;
    if (this.zoneId !== 'ward_01') {
      this.loadZone('ward_01', false);
    }

    // Stand west of the far-end desk (8.8, 3.6) facing east (+X) so Elizabeth spawns in the open aisle behind the player
    this.playerPos.set(7.4, GameEngine.STANDING_EYE_HEIGHT, 3.6);
    this.yaw = -Math.PI / 2;
    this.pitch = 0;
    if (this.currentZone) {
      this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.hauntWarningText = this.surgeonDirector.getWarningText();
      this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
      this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    }
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
    this.camera.updateMatrixWorld();

    this.cutBanner = 'WARD 01 MALE // ELIZABETH';
    this.cutBannerTimer = 1.8;
    this.isPaused = false;
    this.triggerWard1ElizabethSequence();
    this.requestPointerLock();
    this.emitHud();
  }

  public replayDirectorSequence(sequenceId: DirectorSequenceId): void {
    if (!this.directorsPass || !this.isPlaying) return;

    this.audio.resume();
    this.resetCombatState();
    this.prologueActive = false;
    this.prologueCaption = null;
    this.chapterCard = null;
    this.customOnboardingTip = null;
    this.tipPaused = false;
    this.onboardingStep = -1;
    this.onboardingStepTimer = 0;
    this.zoneTransition = null;
    this.elevatorRide = null;
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.lockerSlitsBlend = 0;
    this.loungeEncounterPhase = 'idle';
    this.loungeSofaSpawned = false;
    this.loungeGlitchBurst = 0;
    this.disposeWard1ElizabethEvent(false);
    this.resetPart2BLoopRuntimeState();
    this.audio.setAmbientSilenced(false, 0.25);

    // Disable all Director Mode cheats/unlocks and rebuild progression cleanly for the replayed mission
    const prog = buildDirectorReplayProgressionState(sequenceId);
    this.directorCheatsActive = prog.directorCheatsActive;
    this.directorSurgeonChase = false;
    this.directorSurgeonMode = 'floor';
    this.hasHeavyTorch = false;
    this.heavyTorchOn = false;
    this.flashlightOn = true;
    this.nightVisionOn = false;
    this.lighterOn = false;
    this.battery = 100;
    this.spareCells = 3;
    this.batteryReloading = false;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.hasCrucifix = false;
    this.crucifixHeld = false;
    this.crucifixCooldown = 0;
    this.crucifixBanishedTimer = 0;
    this.crucifixEquipBlend = 0;
    this.crucifixCastPulse = 0;
    if (this.crucifixViewRig) this.crucifixViewRig.visible = false;
    this.hasChapelCrucifix = false;

    this.collectedDiaryIds = new Set(STARTING_DIARY_IDS);
    for (const id of prog.extraDiaryIds) {
      this.collectedDiaryIds.add(id);
    }
    this.unlockedDoors = new Set(prog.unlockedDoors);
    this.solvedPuzzles = new Set(prog.solvedPuzzles);
    this.inventoryKeys = new Set(prog.inventoryKeys);
    this.collectedPickups = new Set(prog.collectedPickups);
    this.sequence1Flags = new Set(prog.sequence1Flags);
    this.sequence1Completed = prog.sequence1Completed;
    this.visitedChapters.clear();
    this.openedCupboards.clear();
    this.hideSpotUses.clear();
    this.lastUsedHideSpotKey = null;
    this.lastUsedHideSpotPos = null;
    this.breakerState = [false, false, false];
    this.manuallyOffCircuits.clear();
    this.activeLightSwitches = new Set(prog.activeLightSwitches);
    this.firstFloorPowerCut = prog.firstFloorPowerCut;
    this.generatorOn = prog.generatorOn;
    this.generatorCranks = prog.generatorCranks;
    this.surgeonHuntUnlocked = prog.surgeonHuntUnlocked;
    this.surgeonDirector.setHuntUnlocked(prog.surgeonHuntUnlocked);
    this.inCorridorLoop = prog.inCorridorLoop;
    this.loopStage = prog.loopStage;
    this.corridorEntryLocked = prog.inCorridorLoop;
    this.loop4FarDoorExitedOnce = false;
    this.hasSuitesKey = prog.hasSuitesKey;
    this.loop2ElizabethWindowDone = false;
    this.loop2Room8RadioDone = prog.loopStage > 2;
    this.loop3SurgeonCrawlDone = false;
    this.loop2WindowPeekDone = false;
    this.loop3WindowPeekDone = false;
    this.notebookUnread = false;

    const placePlayer = (x: number, z: number, yaw: number, pitch = 0): void => {
      this.playerPos.set(x, GameEngine.STANDING_EYE_HEIGHT, z);
      this.yaw = yaw;
      this.pitch = pitch;
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
      this.camera.updateMatrixWorld();
    };

    const rebuildTargetZone = (target: ZoneId, useDefaultSpawn = false): void => {
      this.loadZone(target, useDefaultSpawn);
    };

    switch (sequenceId) {
      case 'opening_prologue': {
        rebuildTargetZone('first_floor', true);
        this.firstFloorReturnPos.set(0, 1.65, 17.1);
        this.firstFloorReturnYaw = 0;
        this.prologueActive = true;
        this.prologueTimer = 0;
        this.prologueDripTriggered = false;
        this.prologueCaption = getPrologueSubtitleForTime(0);
        this.onboardingStep = -1;
        this.audio.playUiSound('tape_insert');
        this.audio.updateAtmosphere('first_floor', 0.14, false);
        this.audio.playSpatialCue('drip', { x: -1.8, y: 2.2, z: 13.5 }, 0.72);
        this.playEntry2VoiceOver();
        break;
      }

      case 'part1b_reception': {
        rebuildTargetZone('first_floor');
        placePlayer(0.0, 10.25, 0);
        if (this.currentZone) {
          this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
          this.syncCurrentZoneState();
        }
        this.audio.playUiSound('click');
        this.cutBanner = 'PART 1B // RECEPTION & NOTES';
        this.cutBannerTimer = 2.0;
        this.showWhisper('Inspect the reception logs and check the Doctors’ Lounge.', 4.4);
        break;
      }

      case 'part1c_ward1_elizabeth': {
        this.firstFloorReturnPos.set(-15.95, 1.65, 5.2);
        this.firstFloorReturnYaw = -Math.PI / 2;
        rebuildTargetZone('ward_01');
        placePlayer(7.4, 3.6, -Math.PI / 2);
        if (this.currentZone) {
          this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
          this.syncCurrentZoneState();
        }
        this.cutBanner = 'WARD 01 MALE // ELIZABETH';
        this.cutBannerTimer = 1.8;
        this.triggerWard1ElizabethSequence();
        break;
      }

      case 'part1d_lounge_blackout': {
        rebuildTargetZone('first_floor');
        placePlayer(0.45, -13.6, Math.PI / 2 - 0.32);
        this.triggerLoungeBlackoutSequence();
        this.loungeSofaSpawned = true;
        this.cutBanner = 'PART 1D // LOUNGE BLACKOUT';
        this.cutBannerTimer = 2.2;
        break;
      }

      case 'part1e_utility_generator': {
        rebuildTargetZone('first_floor');
        placePlayer(20.85, -4.4, -Math.PI / 2);
        if (this.currentZone) {
          this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
          this.syncCurrentZoneState();
        }
        this.audio.playUiSound('blackout_collapse');
        this.cutBanner = 'PART 1E // UTILITY PLANT';
        this.cutBannerTimer = 2.0;
        this.showWhisper('Utility Plant auxiliary diesel generator offline.', 4.2);
        break;
      }

      case 'part2a_inpatient_arrival': {
        rebuildTargetZone('inpatient_wing');
        placePlayer(-29.2, -13.2, 0);
        if (this.currentZone) {
          this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
          this.syncPart2AInpatientState(this.currentZone, false);
        }
        this.audio.playUiSound('click');
        this.cutBanner = 'PART 2A // INPATIENT WING';
        this.cutBannerTimer = 2.2;
        this.showWhisper(PART1E_INPATIENT_VO, 8.5);
        break;
      }

      case 'part2b_loop_1':
      case 'part2b_loop_2':
      case 'part2b_loop_3':
      case 'part2c_loop_4_room12': {
        const targetStage = prog.loopStage;
        this.loopTeleportCooldown = 0.65;
        rebuildTargetZone('inpatient_wing');
        const centerX = getCorridorCenterX(true, targetStage);
        if (targetStage === 4) {
          placePlayer(centerX, -40.25, -Math.PI / 2);
        } else {
          placePlayer(centerX, -16.85, 0);
        }
        if (this.currentZone) {
          for (const door of this.currentZone.swingingDoors) {
            if (parsePatientRoomDoorInfo(door.id)) {
              this.snapSwingingDoorClosed(door);
            }
          }
          this.surgeonDirector.suppressForCorridorLoop(
            this.currentZone,
            this.playerPos,
            this.settings.difficulty
          );
          this.syncPart2AInpatientState(this.currentZone, true);
        }
        this.audio.playUiSound('door_slam');
        this.triggerHaptic(55);
        this.cutBanner =
          targetStage === 4
            ? 'PART 2C // LOOP 4 · ROOM 12'
            : `PART 2B // CORRIDOR LOOP ${targetStage}`;
        this.cutBannerTimer = 2.2;
        this.showWhisper(
          targetStage === 4
            ? 'Room 12 is ajar — the Suites Master Keycard sits inside.'
            : targetStage === 3
              ? 'Loop 3: Rooms 9–11 ajar. Black liquid and warped rooms.'
              : targetStage === 2
                ? 'Loop 2: Rooms 5–8 ajar. Heavy decay and blood.'
                : 'Loop 1: Rooms 1–4 ajar. Use the far steel door to advance.',
          4.4
        );
        break;
      }

      case 'part2c_dont_look_back': {
        this.loop4Room12ExitTriggered = false;
        rebuildTargetZone('inpatient_wing');
        const resetPos = getRoom12DoorwayReset(true, 4);
        placePlayer(resetPos.x, resetPos.z, resetPos.yaw);
        if (this.currentZone) {
          this.surgeonDirector.suppressForCorridorLoop(
            this.currentZone,
            this.playerPos,
            this.settings.difficulty
          );
          this.syncPart2AInpatientState(this.currentZone, true);
        }
        this.cutBanner = "PART 2C // DON'T LOOK BACK";
        this.cutBannerTimer = 2.2;
        if (this.currentZone) {
          this.startLoop4Room12ExitSequence(this.currentZone);
        }
        break;
      }

      case 'part2d_suite4_isolation': {
        rebuildTargetZone('inpatient_wing');
        placePlayer(-29.9, -29.0, -Math.PI / 2);
        if (this.currentZone) {
          this.surgeonDirector.resetToSafeDistance(
            this.currentZone,
            this.playerPos,
            this.settings.difficulty
          );
          this.syncPart2AInpatientState(this.currentZone, false);
        }
        this.audio.playUiSound('unlock');
        this.cutBanner = 'PART 2D // SUITE 4 ISOLATION';
        this.cutBannerTimer = 2.2;
        this.showWhisper("Suite 4 Isolation ahead — Mercer's Suite 4 Directive is inside.", 4.6);
        break;
      }

      case 'scare_elizabeth_room12': {
        rebuildTargetZone('inpatient_wing');
        placePlayer(-12.2 + CORRIDOR_2_OFFSET_X, -40.25, -Math.PI / 2);
        if (this.currentZone) {
          this.surgeonDirector.suppressForCorridorLoop(
            this.currentZone,
            this.playerPos,
            this.settings.difficulty
          );
          this.syncPart2AInpatientState(this.currentZone, true);
          this.spawnLoop2ElizabethWindow(this.currentZone, true);
        }
        this.cutBanner = 'LOOP 2 // ROOM 12 WINDOW';
        this.cutBannerTimer = 1.05;
        break;
      }

      case 'scare_ceiling_surgeon': {
        rebuildTargetZone('inpatient_wing');
        placePlayer(-12.2 + CORRIDOR_3_OFFSET_X, -24.5, 0);
        if (this.currentZone) {
          const targetZone = this.currentZone;
          this.surgeonDirector.suppressForCorridorLoop(
            targetZone,
            this.playerPos,
            this.settings.difficulty
          );
          this.syncPart2AInpatientState(targetZone, true);
          if (this.surgeonLoadedAsset) {
            this.spawnLoop3CeilingSurgeon(targetZone);
          } else {
            void loadSurgeonModelOnce().then((asset) => {
              if (asset) {
                this.surgeonLoadedAsset = asset;
              }
              if (this.currentZone === targetZone && this.zoneId === 'inpatient_wing') {
                this.spawnLoop3CeilingSurgeon(targetZone);
              }
            });
          }
        }
        this.cutBanner = 'LOOP 3 // CEILING SURGEON';
        this.cutBannerTimer = 1.05;
        break;
      }
    }

    if (this.currentZone) {
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.hauntWarningText = this.surgeonDirector.getWarningText();
      this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
      this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    }
    this.syncEnvironmentLighting();
    this.isPaused = false;
    this.saveCheckpoint();
    this.requestPointerLock();
    this.focusViewport();
    this.emitHud();
  }

  public redeemDirectorCode(code: string): boolean {
    if (code.trim().toLowerCase() === DIRECTORS_PASS_CODE) {
      this.setDirectorsPass(true);
      return true;
    }
    this.audio.playUiSound('locked');
    return false;
  }

  public reloadBatteryCell(): void {
    if (this.batteryReloading) return;
    if (this.directorCheatsActive) {
      this.battery = 100;
      this.showWhisper('Director’s Pass active: unlimited camcorder power.');
      this.emitHud();
      return;
    }
    if (this.spareCells <= 0) {
      this.audio.playUiSound('locked');
      this.showWhisper('No spare NiCd cells remaining.');
      return;
    }
    if (this.battery >= 92) {
      this.showWhisper('Betamovie battery cell is already charged.');
      return;
    }
    this.batteryReloading = true;
    this.batteryReloadTimer = 0;
    this.batteryReloadStartPct = this.battery;
    this.preReloadFlashlight = this.flashlightOn;
    this.preReloadHeavyTorch = this.heavyTorchOn;
    this.preReloadNightVision = this.nightVisionOn;
    this.flashlightOn = false;
    this.heavyTorchOn = false;
    this.nightVisionOn = false;
    this.audio.playUiSound('click');
    this.showWhisper('Swapping spare NiCd battery cell...');
    this.emitHud();
  }

  private isRawVisualsActive(): boolean {
    return this.directorsPass && Boolean(this.settings.rawVisuals);
  }

  private isRealisticShadowsActive(): boolean {
    return !this.isSoftwareGl && Boolean(this.settings.realisticShadows);
  }

  private syncPlayerLightShadows(): void {
    const shadowsOn = this.isRealisticShadowsActive();
    const useHeavyShadow = shadowsOn && this.isPlaying && this.heavyTorchSpot.intensity > 0.15;
    const useCamShadow = shadowsOn && !useHeavyShadow && this.camcorderSpot.intensity > 0.15;
    this.heavyTorchSpot.castShadow = useHeavyShadow;
    this.camcorderSpot.castShadow = useCamShadow;
  }

  private segmentAabbHitFraction(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    colliders: AabbCollider[],
    pad = 0
  ): number | null {
    const dx = bx - ax;
    const dz = bz - az;
    let bestT: number | null = null;
    for (let i = 0; i < colliders.length; i += 1) {
      const c = colliders[i];
      if (!c.active || (!c.isWall && !c.isDoor)) continue;
      const minX = c.minX - pad;
      const maxX = c.maxX + pad;
      const minZ = c.minZ - pad;
      const maxZ = c.maxZ + pad;

      let tMin = 0;
      let tMax = 1;
      if (Math.abs(dx) < 1e-6) {
        if (ax < minX || ax > maxX) continue;
      } else {
        const invDx = 1 / dx;
        let t1 = (minX - ax) * invDx;
        let t2 = (maxX - ax) * invDx;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < 1e-6) {
        if (az < minZ || az > maxZ) continue;
      } else {
        const invDz = 1 / dz;
        let t1 = (minZ - az) * invDz;
        let t2 = (maxZ - az) * invDz;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin > 0.001 && tMin < 1 && (bestT === null || tMin < bestT)) {
        bestT = tMin;
      }
    }
    return bestT;
  }

  private setOffsetHandheldSpotPos(
    spot: THREE.SpotLight,
    basePos: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3
  ): void {
    const offX = right.x * 0.22 - up.x * 0.14 + forward.x * 0.1;
    const offY = right.y * 0.22 - up.y * 0.14 + forward.y * 0.1;
    const offZ = right.z * 0.22 - up.z * 0.14 + forward.z * 0.1;
    let t = 1;
    const colliders = this.currentZone?.colliders;
    if (colliders) {
      const hitT = this.segmentAabbHitFraction(
        basePos.x,
        basePos.z,
        basePos.x + offX,
        basePos.z + offZ,
        colliders,
        0.08
      );
      if (hitT !== null) {
        t = Math.max(0, hitT * 0.85);
      }
    }
    spot.position.set(basePos.x + offX * t, basePos.y + offY * t, basePos.z + offZ * t);
  }

  public updateSettings(next: GameSettings): void {
    this.settings = {
      ...next,
      difficulty: normalizeDifficulty(next.difficulty),
      rawVisuals: Boolean(next.rawVisuals),
      realisticShadows: Boolean(next.realisticShadows),
    };
    const shadowsOn = this.isRealisticShadowsActive();
    if (this.renderer.shadowMap.enabled !== shadowsOn) {
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.needsUpdate = true;
      if (!shadowsOn) {
        this.camcorderSpot.castShadow = false;
        this.heavyTorchSpot.castShadow = false;
        const releaseShadowMap = (light: THREE.SpotLight | undefined) => {
          if (light?.shadow?.map) {
            light.shadow.map.dispose();
            light.shadow.map = null;
          }
        };
        releaseShadowMap(this.camcorderSpot);
        releaseShadowMap(this.heavyTorchSpot);
        for (const slot of this.spotPool) {
          slot.light.castShadow = false;
          slot.assignedFl = null;
          releaseShadowMap(slot.light);
        }
        this.shadowedSpotLights.clear();
      }
    }
    this.audio.setMasterVolume(next.masterVolume);
    this.vhsPipeline.uniforms.uGrain.value = next.vhsGrain;
    this.updateRendererPixelRatio();
    this.syncEnvironmentLighting();
    this.needsPausedRender = true;
    if (this.isRawVisualsActive()) {
      this.cutBanner = null;
      this.manualCutTear = 0;
      this.sprintFovOffset = 0;
      this.rollBank = 0;
    }
    if (this.isPlaying) {
      this.saveCheckpoint();
    }
    this.emitHud();
  }

  private resetCombatState(): void {
    this.exitHideLocker(true);
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.wasUnderCrawlCover = false;
    this.hideSpotCompromised = false;
    this.lockerSlitsBlend = 0;
    this.hauntPhase = 'dormant';
    this.hauntWarningText = null;
    this.surgeonProximity = 0;
    this.playerHits = 0;
    this.bloodVignette = 0;
    this.damageInvulnTimer = 0;
    this.healRecoveryTimer = 0;
    this.playerSprinting = false;
    this.isHoldingBreath = false;
    this.breathHoldDuration = 0;
    this.breathMeter = 100;
    this.heavyBreathingTimer = 0;
    this.breathStabilized = true;
    this.noiseDb = 28;
    this.noiseSpikeDb = 0;
    this.loudNoiseTimer = 0;
    this.loudNoisePos = null;
    this.loungeEncounterPhase = 'idle';
    this.loungeSofaSpawned = false;
    this.loungeGlitchBurst = 0;
    this.loungeGlitchCueCooldown = 0;
    this.loungeBlackoutElapsed = 0;
    this.interactHoldActive = false;
    this.crankHoldProgress = 0;
    this.breathHeartbeatTimer = 0;
    this.disposeWard1ElizabethEvent(false);
    this.warningCueTimer = 0.8;
    this.warningFlashlightMult = 1.0;
  }

  public retryFromCheckpoint(): void {
    this.resetCombatState();
    this.isPaused = false;
    this.tipPaused = false;
    this.customOnboardingTip = null;
    this.onboardingStep = -1;
    this.keys.clear();
    this.touchMoveF = 0;
    this.touchMoveR = 0;
    this.touchSprinting = false;
    this.elevatorRide = null;
    this.zoneTransition = null;

    const resumed = this.resumeSavedGame();
    if (!resumed) {
      this.audio.init();
      this.audio.resume();
      this.isPlaying = true;
      this.isPaused = false;
      this.prologueActive = false;
      this.prologueCaption = null;
      this.loadZone('first_floor', true);
      if (this.currentZone) {
        this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
      }
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
      this.requestPointerLock();
    }
    this.showWhisper('Signal restored at last safe checkpoint.', 3.6);
    this.emitHud();
  }

  public startNewGame(): void {
    this.audio.init();
    this.audio.resume();
    this.resetCombatState();
    this.isPlaying = true;
    this.isPaused = false;
    this.battery = 100;
    this.spareCells = 3;
    this.batteryReloading = false;
    this.directorCheatsActive = this.directorsPass;
    this.flashlightOn = true;
    this.hasHeavyTorch = this.directorCheatsActive;
    this.heavyTorchOn = false;
    this.nightVisionOn = false;
    this.lighterOn = false;
    this.zoomLevel = 1.0;
    this.targetZoom = 1.0;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.elapsedTapeSeconds = 0;

    this.collectedDiaryIds.clear();
    for (const id of STARTING_DIARY_IDS) {
      this.collectedDiaryIds.add(id);
    }
    try {
      localStorage.removeItem(ENTRY_2_WRITTEN_STORAGE_KEY);
    } catch {
      // ignore storage failures
    }
    this.unlockedDoors.clear();
    this.solvedPuzzles.clear();
    this.inventoryKeys.clear();
    this.collectedPickups.clear();
    this.sequence1Flags.clear();
    this.sequence1Completed = false;
    this.visitedChapters.clear();
    this.openedCupboards.clear();
    this.breakerState = [false, false, false];
    this.generatorOn = false;
    this.hasCrucifix = false;
    this.crucifixHeld = false;
    this.crucifixCooldown = 0;
    this.crucifixBanishedTimer = 0;
    this.crucifixEquipBlend = 0;
    this.crucifixCastPulse = 0;
    this.hauntCueTimer = 14;
    this.newbornCryTimer = 10;
    this.activeLightSwitches = new Set(['circuit_b1e_east', 'circuit_b1e_west', 'circuit_mortuary']);
    this.manuallyOffCircuits.clear();
    this.surgeonHuntUnlocked = false;
    this.firstFloorPowerCut = !this.directorCheatsActive;
    this.inCorridorLoop = false;
    this.loopStage = 0;
    this.corridorEntryLocked = false;
    this.loop4FarDoorExitedOnce = false;
    this.hasSuitesKey = false;
    this.hasChapelCrucifix = false;
    this.loop2ElizabethWindowDone = false;
    this.loop2Room8RadioDone = false;
    this.loop3SurgeonCrawlDone = false;
    this.loop2WindowPeekDone = false;
    this.loop3WindowPeekDone = false;
    this.loopTeleportCooldown = 0;
    this.resetPart2BLoopRuntimeState();
    this.notebookUnread = false;
    this.prologueDripTriggered = false;
    this.loungeEncounterPhase = 'idle';
    this.loungeSofaSpawned = false;
    this.loungeGlitchBurst = 0;
    this.loungeGlitchCueCooldown = 0;
    this.loungeBlackoutElapsed = 0;
    this.generatorCranks = 0;
    this.interactHoldActive = false;
    this.crankHoldProgress = 0;
    this.lastCrankCompleteTime = -10;
    this.breathHeartbeatTimer = 0;
    this.hideSpotUses.clear();
    this.lastUsedHideSpotKey = null;
    this.lastUsedHideSpotPos = null;
    this.customOnboardingTip = null;
    this.tipPaused = false;
    this.disposeWard1ElizabethEvent(false);
    this.warningCueTimer = 0.8;
    this.warningFlashlightMult = 1.0;
    this.directorSurgeonChase = false;
    this.surgeonDirector.setHuntUnlocked(false);

    if (this.directorCheatsActive) {
      this.grantDirectorsPassAccess();
      this.surgeonDirector.preload();
    }

    this.loadZone('first_floor', true);
    this.firstFloorReturnPos.set(0, 1.65, 17.1);
    this.firstFloorReturnYaw = 0;
    this.zoneTransition = null;
    this.prologueActive = true;
    this.prologueTimer = 0;
    this.prologueCaption = getPrologueSubtitleForTime(0);
    this.chapterCard = null;
    this.onboardingStep = -1;

    this.audio.playUiSound('tape_insert');
    this.audio.updateAtmosphere('first_floor', 0.14, false);
    this.audio.playSpatialCue('drip', { x: -1.8, y: 2.2, z: 13.5 }, 0.72);
    this.playEntry2VoiceOver();

    this.saveCheckpoint();
    this.requestPointerLock();
    this.focusViewport();
    this.emitHud();
  }

  public resumeSavedGame(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return false;
      const save = JSON.parse(raw) as SaveData;
      this.audio.init();
      this.audio.resume();

      let validZone: ZoneId =
        save.zone === 'inpatient_wing' ||
        save.zone === 'forensic_wing' ||
        save.zone === 'ward_01' ||
        save.zone === 'ward_02' ||
        save.zone === 'prison' ||
        save.zone === 'autopsy' ||
        save.zone === 'mortuary' ||
        save.zone === 'basement' ||
        save.zone === 'basement_service' ||
        save.zone === 'second_floor' ||
        save.zone === 'mental_ward' ||
        save.zone === 'third_floor' ||
        save.zone === 'third_floor_quarters' ||
        save.zone === 'third_floor_solarium'
          ? save.zone
          : 'first_floor';

      let migratedLegacyForensic = false;
      let migratedSealedFreight = false;
      if (validZone === 'first_floor' && Array.isArray(save.playerPos) && save.playerPos.length === 3) {
        const [sx, , sz] = save.playerPos;
        const inBasementStairwell = sx >= 24.0 && sx <= 27.0 && sz <= -10.0 && sz >= -16.6;
        if (!inBasementStairwell && ((sz < -10.5 && sx >= 6.0) || (sx >= 4.4 && sx < 7.0 && sz < -50.0))) {
          validZone = 'forensic_wing';
          migratedLegacyForensic = true;
        } else if (sz < 9.6) {
          const inInpatientBounds = sx <= -6.0 && sz <= -7.5 && (sx <= -14.8 || sz <= -8.2);
          if (inInpatientBounds) {
            validZone = 'inpatient_wing';
          } else if (sx >= 16.8 && sx <= 20.0 && sz >= -5.6 && sz < -1.8) {
            migratedSealedFreight = true;
          }
        }
      }

      this.battery = THREE.MathUtils.clamp(save.battery ?? 100, 10, 100);
      this.spareCells = Math.max(0, save.spareCells ?? 3);
      this.elapsedTapeSeconds = Math.max(0, save.elapsedTapeSeconds ?? 0);
      this.flashlightOn = save.flashlightOn ?? true;
      const savedCheatsActive =
        save.directorCheatsActive !== undefined
          ? Boolean(save.directorCheatsActive)
          : Boolean(save.directorsPass || this.directorsPass);
      this.directorCheatsActive = savedCheatsActive;
      this.hasHeavyTorch = this.directorCheatsActive;
      this.heavyTorchOn = this.hasHeavyTorch ? Boolean(save.heavyTorchOn) : false;
      this.nightVisionOn = Boolean(save.nightVisionOn);
      this.lighterOn = false;
      this.collectedDiaryIds = new Set(save.collectedDiaryIds ?? []);
      for (const id of STARTING_DIARY_IDS) {
        this.collectedDiaryIds.add(id);
      }
      this.unlockedDoors = new Set(save.unlockedDoors ?? []);
      this.solvedPuzzles = new Set(save.solvedPuzzles ?? []);
      this.inventoryKeys = new Set(save.inventoryKeys ?? []);
      this.collectedPickups = new Set(save.collectedPickups ?? []);
      this.sequence1Flags = new Set(save.sequence1Flags ?? []);
      this.sequence1Completed = Boolean(save.sequence1Completed || validZone === 'ward_02');
      this.visitedChapters = new Set(
        (save.visitedChapters ?? []).filter(
          (z): z is ZoneId =>
            z === 'first_floor' ||
            z === 'inpatient_wing' ||
            z === 'forensic_wing' ||
            z === 'ward_01' ||
            z === 'ward_02' ||
            z === 'prison' ||
            z === 'autopsy' ||
            z === 'mortuary' ||
            z === 'basement' ||
            z === 'basement_service' ||
            z === 'second_floor' ||
            z === 'mental_ward' ||
            z === 'third_floor' ||
            z === 'third_floor_quarters' ||
            z === 'third_floor_solarium'
        )
      );
      this.breakerState = save.breakerState ?? [false, false, false];
      this.generatorOn = Boolean(save.generatorOn);
      if (!this.generatorOn && this.battery < 100) {
        this.battery = 100;
      }
      this.hasCrucifix = Boolean(save.hasCrucifix);
      this.crucifixHeld = Boolean(save.crucifixHeld && save.hasCrucifix);
      this.crucifixCooldown = 0;
      this.crucifixBanishedTimer = 0;
      this.crucifixEquipBlend = this.crucifixHeld ? 1 : 0;
      this.crucifixCastPulse = 0;
      this.openedCupboards = new Set(save.openedCupboards ?? []);
      this.activeLightSwitches = new Set(save.activeLightSwitches ?? []);
      if (!save.activeLightSwitches || save.activeLightSwitches.length === 0) {
        this.activeLightSwitches.add('circuit_b1e_east');
        this.activeLightSwitches.add('circuit_b1e_west');
        this.activeLightSwitches.add('circuit_mortuary');
      } else {
        // Ensure legacy saves without standalone B1-East / Post-Mortem Annex circuits start illuminated
        if (validZone === 'basement_service') {
          this.activeLightSwitches.add('circuit_b1e_east');
          this.activeLightSwitches.add('circuit_b1e_west');
        }
        if (validZone === 'mortuary') {
          this.activeLightSwitches.add('circuit_mortuary');
        }
      }
      this.manuallyOffCircuits.clear();
      if (save.difficulty) {
        const syncedDifficulty = normalizeDifficulty(save.difficulty);
        if (syncedDifficulty !== this.settings.difficulty) {
          this.settings = { ...this.settings, difficulty: syncedDifficulty };
          this.callbacks.onSettingsSync?.(this.settings);
        }
      }
      if (save.directorsPass) {
        this.directorsPass = true;
      }
      this.surgeonHuntUnlocked = Boolean(save.surgeonHuntUnlocked || this.directorCheatsActive);
      this.inCorridorLoop = Boolean(save.inCorridorLoop && validZone === 'inpatient_wing');
      const rawStage = save.loopStage;
      this.loopStage =
        rawStage === 1 || rawStage === 2 || rawStage === 3 || rawStage === 4
          ? rawStage
          : this.inCorridorLoop
            ? 1
            : 0;
      this.hasSuitesKey = Boolean(save.hasSuitesKey || this.inventoryKeys.has(PART2A_IDS.SUITES_KEY_ITEM));
      this.corridorEntryLocked = Boolean(
        validZone === 'inpatient_wing' && (save.corridorEntryLocked || this.inCorridorLoop)
      );
      this.loop4FarDoorExitedOnce = Boolean(save.loop4FarDoorExitedOnce);
      this.hasChapelCrucifix = Boolean(save.hasChapelCrucifix);
      this.loop2ElizabethWindowDone = Boolean(save.loop2ElizabethWindowDone);
      this.loop2Room8RadioDone = Boolean(save.loop2Room8RadioDone);
      this.loop3SurgeonCrawlDone = Boolean(save.loop3SurgeonCrawlDone);
      this.loop2WindowPeekDone = Boolean(save.loop2WindowPeekDone);
      this.loop3WindowPeekDone = Boolean(save.loop3WindowPeekDone);
      this.loopTeleportCooldown = 0;
      this.resetPart2BLoopRuntimeState();
      this.generatorCranks = Math.max(0, Math.min(3, save.generatorCranks ?? (this.generatorOn ? 3 : 0)));
      this.interactHoldActive = false;
      this.crankHoldProgress = 0;
      this.lastCrankCompleteTime = -10;
      this.breathHeartbeatTimer = 0;
      this.hideSpotUses.clear();
      if (save.hideSpotUses && typeof save.hideSpotUses === 'object') {
        for (const [key, val] of Object.entries(save.hideSpotUses)) {
          if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
            this.hideSpotUses.set(key, Math.floor(val));
          }
        }
      }
      this.lastUsedHideSpotKey = null;
      this.lastUsedHideSpotPos = null;
      this.customOnboardingTip = null;
      this.tipPaused = false;
      this.firstFloorPowerCut = Boolean(
        save.firstFloorPowerCut && !this.generatorOn && !this.directorCheatsActive
      );
      this.loungeEncounterPhase = 'idle';
      this.loungeSofaSpawned = false;
      this.loungeGlitchBurst = 0;
      this.loungeGlitchCueCooldown = 0;
      this.loungeBlackoutElapsed = 0;
      this.warningCueTimer = 0.8;
      this.warningFlashlightMult = 1.0;
      this.surgeonDirector.setHuntUnlocked(this.surgeonHuntUnlocked);
      if (this.directorCheatsActive) {
        this.grantDirectorsPassAccess();
      }

      if (Array.isArray(save.returnPos) && save.returnPos.length === 3) {
        this.firstFloorReturnPos.set(save.returnPos[0], save.returnPos[1], save.returnPos[2]);
        this.firstFloorReturnYaw = save.returnYaw ?? 0;
      } else if (validZone === 'ward_01') {
        this.firstFloorReturnPos.set(-13.35, 1.65, 5.2);
        this.firstFloorReturnYaw = -Math.PI / 2;
      } else if (validZone === 'ward_02') {
        this.firstFloorReturnPos.set(13.35, 1.65, 3.2);
        this.firstFloorReturnYaw = Math.PI / 2;
      } else if (validZone === 'forensic_wing' || validZone === 'prison') {
        this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
        this.firstFloorReturnYaw = Math.PI;
      } else if (validZone === 'basement') {
        this.firstFloorReturnPos.set(24.0, -1.95, -15.3);
        this.firstFloorReturnYaw = Math.PI;
      } else if (validZone === 'basement_service' || validZone === 'mortuary') {
        this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
        this.firstFloorReturnYaw = Math.PI;
      } else if (
        validZone === 'second_floor' ||
        validZone === 'mental_ward' ||
        validZone === 'autopsy' ||
        validZone === 'third_floor' ||
        validZone === 'third_floor_quarters' ||
        validZone === 'third_floor_solarium'
      ) {
        this.firstFloorReturnPos.set(13.2, 1.65, 7.1);
        this.firstFloorReturnYaw = Math.PI / 2;
      } else {
        this.firstFloorReturnPos.set(0, 1.65, 17.1);
        this.firstFloorReturnYaw = 0;
      }

      this.resetCombatState();
      this.isPlaying = true;
      this.isPaused = false;
      this.prologueActive = false;
      this.prologueCaption = null;
      this.zoneTransition = null;
      this.batteryReloading = false;
      this.batteryReloadTimer = 0;
      this.keys.clear();
      this.touchMoveF = 0;
      this.touchMoveR = 0;
      this.touchSprinting = false;
      this.hoveredInteractable = null;
      this.zoomLevel = 1.0;
      this.targetZoom = 1.0;
      this.stamina = 100;
      this.sprintExhausted = false;
      this.cutBanner = null;
      this.cutBannerTimer = 0;
      this.chapterCard = null;
      this.chapterCardTimer = 0;
      this.onboardingStep = -1;

      this.loadZone(validZone, false);
      if (shouldSilenceAmbientOnInpatientLoad(validZone, this.inCorridorLoop, this.hasSuitesKey)) {
        this.audio.setAmbientSilenced(true, 0.08);
        this.showWhisper(PART2C_TEXT.DONT_LOOK_WHISPER, 9.8);
      }
      if (migratedLegacyForensic) {
        this.playerPos.set(0, 1.65, -2.0);
        this.yaw = 0;
        this.pitch = 0;
      } else if (migratedSealedFreight) {
        this.playerPos.set(18.4, 1.65, -0.7);
        this.yaw = Math.PI;
        this.pitch = 0;
      } else if (Array.isArray(save.playerPos) && save.playerPos.length === 3) {
        const [sx, sy, sz] = save.playerPos;
        const inDoctorsLounge = sx >= -4.2 && sx <= 5.8 && sz >= -17.5 && sz < -10.5;
        const inBasementStairwell = sx >= 24.0 && sx <= 27.0 && sz <= -10.0 && sz >= -16.6;
        const inNwVestibule = sx >= -18.2 && sx <= -14.8 && sz >= -7.5 && sz <= 0.4;
        if (
          validZone === 'first_floor' &&
          sz < 9.6 &&
          !inNwVestibule &&
          !inDoctorsLounge &&
          !inBasementStairwell &&
          (sx < -17.4 ||
            (sx < -14.8 && (sz > 0.4 || sz < -7.5)) ||
            (sx >= -14.8 && sx < -8.2 && sz < -7.5))
        ) {
          this.playerPos.set(-16.5, 1.65, -0.7);
          this.yaw = 0;
          this.pitch = 0;
        } else if (validZone === 'first_floor' && sx >= 18.5 && sx <= 29.5 && sz > 0.3 && sz <= 2.2) {
          this.playerPos.set(24.0, 1.65, -1.6);
          this.yaw = save.yaw ?? 0;
          this.pitch = 0;
        } else if (validZone === 'basement' && sz >= 7.5 && sx < 2.0) {
          this.playerPos.set(-8.0, 1.65, 5.5);
          this.yaw = 0;
          this.pitch = 0;
        } else if (validZone === 'basement_service' && sx >= 11.4 && sx <= 14.6 && sz >= 10.0 && sz <= 13.8) {
          this.playerPos.set(20.9, 1.65, 6.4);
          this.yaw = Math.PI / 2;
          this.pitch = 0;
        } else {
          this.playerPos.set(sx, sy, sz);
          this.yaw = save.yaw ?? 0;
          this.pitch = save.pitch ?? 0;
        }
      }
      if (this.currentZone) {
        this.ensurePlayerNotBlocked(this.currentZone.colliders, false, true);
        this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
      }
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
      this.showWhisper(`Resumed at ${ZONE_METADATA[validZone].title}.`);
      this.requestPointerLock();
      this.focusViewport();
      this.emitHud();
      return true;
    } catch {
      return false;
    }
  }

  public returnToTitle(): void {
    this.stopPrologueVoice();
    this.audio.stopVoice('elizabeth_dont_look', 0.1);
    this.audio.stopVoice('lion_roar', 0.1);
    this.audio.stopSpatialRadio(0.05);
    this.disposeLoop4ExitEvent();
    this.loop4Room12ExitTriggered = false;
    this.camcorderCrashBlackout = 0;
    this.camcorderCrashTimer = 0;
    this.disposeRoom8OldManEvent();
    this.loop2Room8RadioDone = false;
    this.resetCombatState();
    this.isPlaying = false;
    this.isPaused = false;
    this.prologueActive = false;
    this.prologueCaption = null;
    this.notebookUnread = false;
    this.zoneTransition = null;
    this.batteryReloading = false;
    this.batteryReloadTimer = 0;
    this.keys.clear();
    this.touchMoveF = 0;
    this.touchMoveR = 0;
    this.touchSprinting = false;
    this.hoveredInteractable = null;
    this.zoomLevel = 1.0;
    this.targetZoom = 1.0;
    this.stamina = 100;
    this.sprintExhausted = false;
    this.activeWhisper = null;
    this.activeWhisperTimer = 0;
    this.cutBanner = null;
    this.cutBannerTimer = 0;
    this.chapterCard = null;
    this.chapterCardTimer = 0;
    this.onboardingStep = -1;
    this.customOnboardingTip = null;
    this.tipPaused = false;
    this.hasCrucifix = false;
    this.crucifixHeld = false;
    this.crucifixCooldown = 0;
    this.crucifixBanishedTimer = 0;
    this.crucifixEquipBlend = 0;
    this.crucifixCastPulse = 0;
    if (this.crucifixViewRig) this.crucifixViewRig.visible = false;
    this.inventoryKeys.clear();
    this.collectedPickups.clear();
    this.sequence1Flags.clear();
    this.sequence1Completed = false;
    this.directorCheatsActive = this.directorsPass;
    this.hasHeavyTorch = this.directorCheatsActive;
    this.heavyTorchOn = false;
    this.surgeonHuntUnlocked = false;
    this.firstFloorPowerCut = false;
    this.loungeEncounterPhase = 'idle';
    this.loungeSofaSpawned = false;
    this.loungeGlitchBurst = 0;
    this.loungeGlitchCueCooldown = 0;
    this.loungeBlackoutElapsed = 0;
    this.generatorCranks = 0;
    this.interactHoldActive = false;
    this.crankHoldProgress = 0;
    this.lastCrankCompleteTime = -10;
    this.breathHeartbeatTimer = 0;
    this.hideSpotUses.clear();
    this.lastUsedHideSpotKey = null;
    this.lastUsedHideSpotPos = null;
    this.warningCueTimer = 0.8;
    this.warningFlashlightMult = 1.0;
    this.directorSurgeonChase = false;
    this.directorSurgeonMode = 'floor';
    this.surgeonDirector.setHuntUnlocked(false);
    this.exitPointerLock();
    this.loadZone('first_floor', true);
    this.surgeonDirector.detachFromScene();
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.needsPausedRender = true;
    if (paused) {
      this.audio.stopSpatialRadio(0.08);
      this.keys.clear();
      this.exitPointerLock();
    } else if (this.isPlaying) {
      this.focusViewport();
    }
    this.emitHud();
  }

  public getCollectedDiaryIds(): string[] {
    return Array.from(this.collectedDiaryIds);
  }

  public getBreakerState(_puzzleId: string): [boolean, boolean, boolean] {
    return [...this.breakerState] as [boolean, boolean, boolean];
  }

  public updateBreaker(puzzleId: string, next: [boolean, boolean, boolean]): boolean {
    this.audio.playUiSound('breaker_flip');
    if (puzzleId === 'service_breaker') {
      this.breakerState = [...next] as [boolean, boolean, boolean];
      const solved = next[0] === true && next[1] === false && next[2] === true;
      if (solved && !this.solvedPuzzles.has('service_breaker')) {
        this.solvedPuzzles.add('service_breaker');
        if (this.generatorOn || this.directorCheatsActive) {
          this.activeLightSwitches.add('circuit_forensic');
          this.activeLightSwitches.add('circuit_autopsy');
          this.activeLightSwitches.add('circuit_mortuary');
          this.manuallyOffCircuits.delete('circuit_forensic');
          this.manuallyOffCircuits.delete('circuit_autopsy');
          this.manuallyOffCircuits.delete('circuit_mortuary');
        }
        this.audio.playUiSound('unlock');
        if (this.currentZone) {
          const brk = this.currentZone.interactables.find((i) => i.id === 'breaker_service_cabinet');
          if (brk) {
            brk.subLabel = 'Main Relay: ENERGIZED';
          }
          if (this.generatorOn || this.directorCheatsActive) {
            for (const sw of this.currentZone.lightSwitches) {
              if (sw.circuitId === 'circuit_forensic') {
                sw.isOn = true;
                sw.leverPivot.rotation.x = 0.55;
                sw.indicatorMat.color.setHex(0xf5ecd5);
                sw.interactable.subLabel = 'Turn Lights OFF';
              }
            }
            for (const fl of this.currentZone.flickerLights) {
              if (
                !fl.permanentlyDead &&
                (fl.circuitId === 'circuit_forensic' ||
                  fl.circuitId === 'circuit_autopsy' ||
                  fl.circuitId === 'circuit_mortuary')
              ) {
                fl.active = true;
                fl.cutoutTimer = 0;
                if (fl.flickerMode === 'fluorescent') {
                  fl.restrikeTimer = 0.25 + Math.random() * 0.55;
                }
              }
            }
          }
        }
        this.syncCurrentZoneState();
        this.showWhisper(
          'Main Relay energized! Restricted Forensic Wing and Doctors Lounge Double Door (pair with Key), Autopsy Keypad & Forensic Spine powered.'
        );
        this.saveCheckpoint();
        this.emitHud();
      }
      return solved;
    }
    return false;
  }

  public triggerKeypadDigitFeedback(): void {
    this.audio.playUiSound('keypad_beep');
    this.triggerNoiseSpike(78, this.playerPos);
    this.triggerHaptic(15);
  }

  public solveKeypad(puzzleId: string): void {
    if (puzzleId === 'keypad_autopsy') {
      this.solvedPuzzles.add('keypad_autopsy');
      this.audio.playUiSound('unlock');
      this.syncCurrentZoneState();
      this.showWhisper('2F Surgery Suite Keypad verified (4812). Proceed to the OR-1 & Room Z doors.');
      this.saveCheckpoint();
      this.emitHud();
    } else if (puzzleId === 'keypad_security_safe') {
      this.solvedPuzzles.add('keypad_security_safe');
      this.inventoryKeys.add(SEQ1_KEY_IDS.WARD_01);
      this.collectedDiaryIds.add('item_ward01_key');
      this.audio.playUiSound('unlock');
      this.syncCurrentZoneState();
      this.showWhisper(
        'Security Safe unlocked (3814)! Acquired Ward 01 Male Brass Key — search Ward 01 on the West Corridor.',
        5.2
      );
      this.saveCheckpoint();
      this.emitHud();
    } else if (puzzleId === 'keypad_ward1') {
      this.solvedPuzzles.add('keypad_ward1');
      this.unlockedDoors.add('door_ward1_enter');
      this.audio.playUiSound('mag_bolt_clunk');
      this.triggerHaptic([35, 20, 50]);
      if (this.currentZone) {
        const ward1Door = this.currentZone.interactables.find((i) => i.id === 'door_ward1_enter');
        if (ward1Door) {
          ward1Door.subLabel = 'Enter Ward 1';
        }
        const ward1Keypad = this.currentZone.interactables.find((i) => i.id === 'keypad_ward1');
        if (ward1Keypad) {
          ward1Keypad.subLabel = 'Unlocked (1948)';
        }
      }
      this.syncCurrentZoneState();
      this.showWhisper('Heavy magnetic bolt disengages — Ward 1 unlocked.', 4.8);
      this.saveCheckpoint();
      this.emitHud();
    }
  }

  private disposeCustomRuntimeHitBoxes(): void {
    for (const prop of this.customRuntimeProps) {
      prop.parent?.remove(prop);
      prop.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          const mat = child.material;
          if (Array.isArray(mat)) {
            for (const m of mat) m.dispose();
          } else {
            mat.dispose();
          }
        }
      });
    }
    this.customRuntimeProps = [];

    for (const box of this.customRuntimeHitBoxes) {
      box.parent?.remove(box);
      box.geometry.dispose();
      const mat = box.material;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else {
        mat.dispose();
      }
    }
    this.customRuntimeHitBoxes = [];
  }

  private applyPart1BFirstFloorBindings(zone: BuiltZone): void {
    const createNotePaperProp = (
      visualPos: [number, number, number],
      rotY: number,
      wallMounted: boolean
    ): THREE.Group => {
      const group = new THREE.Group();
      group.position.set(visualPos[0], visualPos[1], visualPos[2]);
      group.rotation.y = rotY;
      const paperMat = new THREE.MeshStandardMaterial({
        color: 0xe6dec6,
        roughness: 0.85,
        metalness: 0.02,
      });
      if (wallMounted) {
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.008), paperMat);
        sheet.rotation.z = -0.04;
        const tapeMat = new THREE.MeshStandardMaterial({
          color: 0x3a342c,
          roughness: 0.65,
        });
        const tape = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.012), tapeMat);
        tape.position.set(0, 0.165, 0.002);
        group.add(sheet, tape);
      } else {
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.31), paperMat);
        sheet.position.y = 0.004;
        group.add(sheet);
      }
      zone.root.add(group);
      this.customRuntimeProps.push(group);
      return group;
    };

    const addRuntimeInteractable = (
      id: string,
      kind: InteractableKind,
      label: string,
      pos: [number, number, number],
      size: [number, number, number],
      subLabel?: string,
      targetId?: string,
      visualMesh?: THREE.Object3D
    ) => {
      let mesh = visualMesh;
      if (!mesh) {
        const dummyGroup = new THREE.Group();
        dummyGroup.position.set(pos[0], pos[1], pos[2]);
        zone.root.add(dummyGroup);
        mesh = dummyGroup;
      }

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(size[0], size[1], size[2]),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(pos[0], pos[1], pos[2]);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id,
        kind,
        label,
        subLabel,
        mesh,
        hitBox,
        targetId,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    };

    const receptionMemo = zone.interactables.find((i) => i.id === SEQ1_NOTE_IDS.RECEPTION_MEMO);
    if (receptionMemo) {
      receptionMemo.id = PART1B_NOTE_IDS.UTILITY_KEY;
      receptionMemo.targetId = PART1B_NOTE_IDS.UTILITY_KEY;
      receptionMemo.label = 'Read Maintenance Log: Oct 1979';
      receptionMemo.subLabel = 'Notebook Evidence';
      if (this.collectedDiaryIds.has(PART1B_NOTE_IDS.UTILITY_KEY)) {
        receptionMemo.collected = true;
        receptionMemo.mesh.visible = false;
        receptionMemo.hitBox.layers.disableAll();
      }
    }

    const securityLog = zone.interactables.find((i) => i.id === SEQ1_NOTE_IDS.SECURITY_LOG);
    if (securityLog) {
      securityLog.id = PART1B_NOTE_IDS.CODE_PREFIX;
      securityLog.targetId = PART1B_NOTE_IDS.CODE_PREFIX;
      securityLog.label = 'Read Security Duty Log (19)';
      securityLog.subLabel = 'Notebook Evidence';
      if (this.collectedDiaryIds.has(PART1B_NOTE_IDS.CODE_PREFIX)) {
        securityLog.collected = true;
        securityLog.mesh.visible = false;
        securityLog.hitBox.layers.disableAll();
      }
    }

    const loungeDoor = zone.swingingDoors.find((d) => d.id === 'swing_doctors_lounge');
    if (loungeDoor && loungeDoor.locked && !this.unlockedDoors.has('swing_doctors_lounge') && !this.directorCheatsActive) {
      loungeDoor.interactable.subLabel = "Locked — Doctor's Lounge Key Required";
    }

    const legacyLoungeKey = zone.interactables.find((i) => i.id === 'pickup_lounge_key');
    if (legacyLoungeKey) {
      legacyLoungeKey.collected = true;
      legacyLoungeKey.mesh.visible = false;
      legacyLoungeKey.hitBox.layers.disableAll();
    }

    const legacyWard2Key = zone.interactables.find((i) => i.id === 'pickup_ward02_key');
    if (legacyWard2Key) {
      legacyWard2Key.collected = true;
      legacyWard2Key.mesh.visible = false;
      legacyWard2Key.hitBox.layers.disableAll();
    }

    const inpatientDoor = zone.interactables.find((i) => i.id === 'door_inpatient_enter');
    if (inpatientDoor) {
      const inpatientOpen =
        this.sequence1Flags.has('part1e_inpatient_unlocked') || this.directorCheatsActive;
      inpatientDoor.subLabel = inpatientOpen
        ? 'Enter Patient Wing'
        : 'Locked — Restore Utility Plant Power First';
    }

    const loungeLockerCoords: Array<[string, string, [number, number, number]]> = [
      ['lounge_locker_1', 'Locker #1', [5.08, 1.05, -15.15]],
      ['lounge_locker_2', 'Locker #2', [5.08, 1.05, -14.59]],
      ['lounge_locker_3', 'Locker #3', [5.08, 1.05, -14.03]],
      ['lounge_locker_4', 'Locker #4', [5.08, 1.05, -13.47]],
    ];
    for (const [id, label, pos] of loungeLockerCoords) {
      const isUtilityLocker = id === 'lounge_locker_4';
      const searched = isUtilityLocker
        ? this.collectedPickups.has('pickup_lounge_utility_key')
        : this.openedCupboards.has(id);
      addRuntimeInteractable(
        id,
        'lounge_locker',
        label,
        pos,
        [0.38, 1.75, 0.52],
        searched ? (isUtilityLocker ? 'Already Searched' : 'Empty') : 'Open Locker',
        id
      );
    }

    const ward1Door = zone.interactables.find((i) => i.id === 'door_ward1_enter');
    if (ward1Door) {
      const ward1Open =
        this.unlockedDoors.has('door_ward1_enter') ||
        this.solvedPuzzles.has('keypad_ward1') ||
        this.directorCheatsActive;
      ward1Door.subLabel = ward1Open
        ? 'Enter Ward 1'
        : 'Locked — 4-Digit Keypad Required';
    }

    if (!this.collectedDiaryIds.has(PART1B_NOTE_IDS.VISITOR_SHEET)) {
      const visitorPaper = createNotePaperProp([1.82, 0.775, 8.72], 0.14, false);
      addRuntimeInteractable(
        PART1B_NOTE_IDS.VISITOR_SHEET,
        'note',
        'Read Visitor Sign-In Sheet',
        [1.82, 0.9, 8.72],
        [0.72, 0.65, 0.72],
        'Reception Window Clipboard',
        PART1B_NOTE_IDS.VISITOR_SHEET,
        visitorPaper
      );
    }

    if (!this.collectedPickups.has('battery_reception_drawer')) {
      addRuntimeInteractable(
        'battery_reception_drawer',
        'battery_pickup',
        'Reception Desk Drawer — Betamovie Battery Cell',
        [1.25, 0.55, 8.32],
        [0.64, 0.52, 0.52],
        'Take Spare Betamovie Battery Cell (+1)',
        'battery_reception_drawer'
      );
    }

    addRuntimeInteractable(
      'inspect_reception_payphone',
      'lore_inspect',
      'Dead Payphone',
      [2.2, 0.85, 8.75],
      [0.48, 0.48, 0.48],
      'Lift Receiver',
      'inspect_reception_payphone'
    );
    addRuntimeInteractable(
      'inspect_reception_payphone_west',
      'lore_inspect',
      'Dead Payphone',
      [-2.05, 0.85, 8.75],
      [0.48, 0.48, 0.48],
      'Lift Receiver',
      'inspect_reception_payphone_west'
    );

    if (!this.collectedDiaryIds.has(PART1B_NOTE_IDS.LOUNGE_KEY)) {
      const loungePaper = createNotePaperProp([1.98, 1.45, -10.365], 0, true);
      addRuntimeInteractable(
        PART1B_NOTE_IDS.LOUNGE_KEY,
        'note',
        "Read Doctor's Lounge Door Note",
        [2.07, 1.38, -10.16],
        [0.92, 1.72, 0.58],
        'Posted Beside Door',
        PART1B_NOTE_IDS.LOUNGE_KEY,
        loungePaper
      );
    }

    if (!this.collectedDiaryIds.has(PART1B_NOTE_IDS.WARD1_LOCK)) {
      const ward1Paper = createNotePaperProp([-17.265, 1.45, 6.48], Math.PI / 2, true);
      addRuntimeInteractable(
        PART1B_NOTE_IDS.WARD1_LOCK,
        'note',
        'Read Ward 1 Security Notice',
        [-17.16, 1.38, 6.48],
        [0.52, 1.65, 0.85],
        'Posted Security Notice',
        PART1B_NOTE_IDS.WARD1_LOCK,
        ward1Paper
      );
    }

    addRuntimeInteractable(
      'keypad_ward1',
      'keypad',
      'Ward 1 Security Keypad',
      [-17.16, 1.38, 3.92],
      [0.52, 0.95, 0.68],
      this.solvedPuzzles.has('keypad_ward1') || this.directorCheatsActive
        ? 'Unlocked (1948)'
        : 'Enter 4-Digit Passcode',
      'keypad_ward1'
    );

    if (!this.collectedDiaryIds.has(PART1B_NOTE_IDS.CODE_SUFFIX)) {
      const suffixPaper = createNotePaperProp([9.85, 0.775, 3.56], -0.15, false);
      addRuntimeInteractable(
        PART1B_NOTE_IDS.CODE_SUFFIX,
        'note',
        "Read Nurse's Shift Card (48)",
        [9.85, 0.9, 3.56],
        [0.72, 0.65, 0.72],
        'Notebook Evidence',
        PART1B_NOTE_IDS.CODE_SUFFIX,
        suffixPaper
      );
    }

    addRuntimeInteractable(
      'inspect_nurses_rotary_phone',
      'lore_inspect',
      "Nurse's Station Rotary Phone",
      [9.38, 0.85, 3.35],
      [0.48, 0.48, 0.48],
      'Lift Receiver',
      'inspect_nurses_rotary_phone'
    );
  }

  private applyPart1CWard1Bindings(zone: BuiltZone): void {
    void loadModelTemplate(ELIZABETH_MODEL_URL, DEFAULT_ELIZABETH_OPTIONS);
    void this.audio.preloadVoice('elizabeth_ward1');

    const addWardRuntimeInteractable = (
      id: string,
      kind: InteractableKind,
      label: string,
      hitPos: [number, number, number],
      size: [number, number, number],
      subLabel: string,
      targetId: string,
      visualGroup: THREE.Object3D
    ) => {
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(size[0], size[1], size[2]),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(hitPos[0], hitPos[1], hitPos[2]);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id,
        kind,
        label,
        subLabel,
        mesh: visualGroup,
        hitBox,
        targetId,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    };

    const ward1Slip = zone.interactables.find((i) => i.id === SEQ1_NOTE_IDS.WARD1_SLIP);
    if (ward1Slip) {
      ward1Slip.id = PART1C_NOTE_IDS.WARD1_CHART;
      ward1Slip.targetId = PART1C_NOTE_IDS.WARD1_CHART;
      ward1Slip.label = 'Read Torn Patient Chart Fragment (Oct 1979)';
      ward1Slip.subLabel = 'Notebook Evidence';
      if (this.collectedDiaryIds.has(PART1C_NOTE_IDS.WARD1_CHART)) {
        ward1Slip.collected = true;
        ward1Slip.mesh.visible = false;
        ward1Slip.hitBox.layers.disableAll();
      }
    }

    if (
      !this.collectedPickups.has('pickup_ward1_lounge_key') &&
      !this.inventoryKeys.has(SEQ1_KEY_IDS.LOUNGE_117) &&
      !this.unlockedDoors.has('swing_doctors_lounge')
    ) {
      const keyGroup = new THREE.Group();
      keyGroup.position.set(8.92, 0.775, 3.6);
      keyGroup.rotation.y = 0.35;
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd4a94f,
        roughness: 0.32,
        metalness: 0.85,
      });
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0x9aa3ad,
        roughness: 0.35,
        metalness: 0.8,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 8, 16), steelMat);
      ring.rotation.x = Math.PI / 2;
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 8, 12), brassMat);
      bow.rotation.x = Math.PI / 2;
      bow.position.set(0.042, 0, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.006, 0.012), brassMat);
      blade.position.set(0.084, 0, 0);
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.014), brassMat);
      tooth.position.set(0.104, 0, 0.01);
      keyGroup.add(ring, bow, blade, tooth);
      zone.root.add(keyGroup);
      this.customRuntimeProps.push(keyGroup);

      addWardRuntimeInteractable(
        'pickup_ward1_lounge_key',
        'key_pickup',
        "Doctor's Lounge Key",
        [8.88, 0.88, 3.6],
        [0.68, 0.58, 0.68],
        "Take Dr. Jameson's Key Ring",
        SEQ1_KEY_IDS.LOUNGE_117,
        keyGroup
      );
    }

    if (!this.collectedPickups.has('battery_ward1_under_bed')) {
      const cellGroup = new THREE.Group();
      cellGroup.position.set(0.6, 0.04, -6.0);
      cellGroup.rotation.y = 0.25;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x22262b,
        roughness: 0.52,
        metalness: 0.35,
      });
      const labelMat = new THREE.MeshStandardMaterial({
        color: 0xc29338,
        roughness: 0.45,
        metalness: 0.5,
      });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.065, 0.08), bodyMat);
      pack.position.y = 0.032;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.067, 0.082), labelMat);
      band.position.set(0.02, 0.032, 0);
      cellGroup.add(pack, band);
      zone.root.add(cellGroup);
      this.customRuntimeProps.push(cellGroup);

      addWardRuntimeInteractable(
        'battery_ward1_under_bed',
        'battery_pickup',
        'Spare Betamovie Battery Cell',
        [0.6, 0.22, -6.0],
        [0.78, 0.36, 0.96],
        'Crouch to Reach Under Bedframe',
        'battery_ward1_under_bed',
        cellGroup
      );
    }
  }

  private applyPart2AInpatientBindings(zone: BuiltZone): void {
    if (!this.collectedDiaryIds.has(PART2A_IDS.SUITES_LOCK_NOTE)) {
      const group = new THREE.Group();
      group.position.set(-28.55, 1.45, -15.365);
      const paperMat = new THREE.MeshStandardMaterial({
        color: 0xe6dec6,
        roughness: 0.85,
        metalness: 0.02,
      });
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.008), paperMat);
      sheet.rotation.z = -0.04;
      const tapeMat = new THREE.MeshStandardMaterial({
        color: 0x3a342c,
        roughness: 0.65,
      });
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.012), tapeMat);
      tape.position.set(0, 0.165, 0.002);
      group.add(sheet, tape);
      zone.root.add(group);
      this.customRuntimeProps.push(group);

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 1.72, 0.58),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(-28.55, 1.38, -15.16);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id: PART2A_IDS.SUITES_LOCK_NOTE,
        kind: 'note',
        label: 'Read Patient Transfer Notice',
        subLabel: 'Posted Beside Door',
        mesh: group,
        hitBox,
        targetId: PART2A_IDS.SUITES_LOCK_NOTE,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    }

    const addFlatNote = (
      entryId: string,
      label: string,
      x: number,
      y: number,
      z: number,
      rotY: number
    ) => {
      if (this.collectedDiaryIds.has(entryId)) return;
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rotY;
      const paperMat = new THREE.MeshStandardMaterial({
        color: 0xe6dec6,
        roughness: 0.85,
        metalness: 0.02,
      });
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.31), paperMat);
      sheet.position.y = 0.004;
      g.add(sheet);
      zone.root.add(g);
      this.customRuntimeProps.push(g);

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.55, 0.72),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(x, y + 0.08, z);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id: entryId,
        kind: 'note',
        label,
        subLabel: 'Notebook Evidence',
        mesh: g,
        hitBox,
        targetId: entryId,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    };

    // Part 2B Room 2 optional battery cell pickup (on Room 2 nightstand at -15.65, -20.48)
    if (!this.collectedPickups.has(PART2B_IDS.ROOM2_BATTERY)) {
      const cellGroup = new THREE.Group();
      cellGroup.position.set(-15.65, 0.644, -20.48);
      cellGroup.rotation.y = 0.25;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x22262b,
        roughness: 0.52,
        metalness: 0.35,
      });
      const labelMat = new THREE.MeshStandardMaterial({
        color: 0xc29338,
        roughness: 0.45,
        metalness: 0.5,
      });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.065, 0.08), bodyMat);
      pack.position.y = 0.032;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.067, 0.082), labelMat);
      band.position.set(0.02, 0.032, 0);
      cellGroup.add(pack, band);
      zone.root.add(cellGroup);
      this.customRuntimeProps.push(cellGroup);

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.55, 0.55),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(-15.65, 0.72, -20.48);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id: PART2B_IDS.ROOM2_BATTERY,
        kind: 'battery_pickup',
        label: 'Spare Betamovie Battery Cell',
        subLabel: 'Room 2 Nightstand',
        mesh: cellGroup,
        hitBox,
        targetId: PART2B_IDS.ROOM2_BATTERY,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    }

    // Part 2B readable notes on Room 3 (Corridor 1), Room 7 (Corridor 2), and Room 10 (Corridor 3) nightstands
    addFlatNote(PART2B_IDS.ADMISSION_NOTE, 'Read Admission Log: Rooms 1–4', -15.65, 0.642, -28.52, 0.14);
    addFlatNote(
      PART2B_IDS.TRANSFER_NOTE,
      "Read Night Nurse's Shift Note",
      -8.75 + CORRIDOR_2_OFFSET_X,
      0.642,
      -24.98,
      -0.18
    );
    addFlatNote(
      PART2B_IDS.ALVARO_NOTE,
      "Read Father Alvaro's Torn Note",
      -8.75 + CORRIDOR_3_OFFSET_X,
      0.642,
      -33.98,
      0.22
    );

    // Part 2C Room 12 Suites Master Keycard pickup (Corridor 3 Room 12 nightstand)
    if (
      !this.hasSuitesKey &&
      !this.inventoryKeys.has(PART2A_IDS.SUITES_KEY_ITEM) &&
      !this.collectedPickups.has(PART2C_IDS.ROOM12_KEYCARD_PICKUP)
    ) {
      const cardX = -8.75 + CORRIDOR_3_OFFSET_X;
      const cardGroup = new THREE.Group();
      cardGroup.position.set(cardX, 0.645, -42.02);
      cardGroup.rotation.y = -0.22;
      const cardMat = new THREE.MeshStandardMaterial({
        color: 0xf1f5f3,
        emissive: 0x162a23,
        emissiveIntensity: 0.38,
        roughness: 0.36,
        metalness: 0.18,
      });
      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0x2d8a6e,
        emissive: 0x134e3e,
        emissiveIntensity: 0.45,
        roughness: 0.42,
        metalness: 0.22,
      });
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.006, 0.072), cardMat);
      card.position.y = 0.004;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.007, 0.018), stripeMat);
      stripe.position.set(0, 0.004, -0.018);
      cardGroup.add(card, stripe);
      zone.root.add(cardGroup);
      this.customRuntimeProps.push(cardGroup);

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.55, 0.58),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(cardX, 0.72, -42.02);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id: PART2C_IDS.ROOM12_KEYCARD_PICKUP,
        kind: 'key_pickup',
        label: 'Suites Master Keycard',
        subLabel: 'Room 12 Nightstand',
        mesh: cardGroup,
        hitBox,
        targetId: PART2A_IDS.SUITES_KEY_ITEM,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    }

    // Part 2D Suite 2 optional battery cell pickup (Suite 2 nightstand at -34.75, -25.55)
    if (!this.collectedPickups.has(PART2D_IDS.SUITE2_BATTERY)) {
      const cellGroup = new THREE.Group();
      cellGroup.position.set(-34.75, 0.644, -25.55);
      cellGroup.rotation.y = -0.3;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x22262b,
        roughness: 0.52,
        metalness: 0.35,
      });
      const labelMat = new THREE.MeshStandardMaterial({
        color: 0xc29338,
        roughness: 0.45,
        metalness: 0.5,
      });
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.065, 0.08), bodyMat);
      pack.position.y = 0.032;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.067, 0.082), labelMat);
      band.position.set(0.02, 0.032, 0);
      cellGroup.add(pack, band);
      zone.root.add(cellGroup);
      this.customRuntimeProps.push(cellGroup);

      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.55, 0.55),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(-34.75, 0.72, -25.55);
      hitBox.layers.set(1);

      const item: WorldInteractable = {
        id: PART2D_IDS.SUITE2_BATTERY,
        kind: 'battery_pickup',
        label: 'Spare Betamovie Battery Cell',
        subLabel: 'Suite 2 Nightstand',
        mesh: cellGroup,
        hitBox,
        targetId: PART2D_IDS.SUITE2_BATTERY,
        collected: false,
      };
      hitBox.userData.interactable = item;
      zone.root.add(hitBox);
      zone.interactables.push(item);
      zone.interactableHitBoxes.push(hitBox);
      this.customRuntimeHitBoxes.push(hitBox);
    }

    // Part 2D Suite 4 Mercer's Suite 4 Directive & Confidential Preliminary Report (Room 117)
    // Placed symmetrically across the 1.56m desk at (-24.2, -30.65) so 0.72m hitboxes do not overlap
    addFlatNote(
      PART2D_IDS.SUITE4_LOG_NOTE,
      "Read Mercer's Suite 4 Directive",
      -24.58,
      0.766,
      -30.65,
      -0.16
    );
    addFlatNote(
      PART2D_IDS.HALVORSEN_REPORT_NOTE,
      'Read Confidential Preliminary Report (Room 117)',
      -23.82,
      0.766,
      -30.65,
      0.14
    );

    void loadModelTemplate(ELIZABETH_MODEL_URL, DEFAULT_ELIZABETH_OPTIONS);
    void loadModelTemplate(FAT_OLD_MAN_MODEL_URL, DEFAULT_FAT_OLD_MAN_OPTIONS);
    void loadModelTemplate(GAME_DEMON_MODEL_URL, DEFAULT_GAME_DEMON_OPTIONS);
    void this.audio.preloadRadioMusic();
    void this.audio.preloadVoice('lion_roar');
    void this.audio.preloadVoice('elizabeth_dont_look');
    void loadSurgeonModelOnce().then((asset) => {
      if (asset) {
        this.surgeonLoadedAsset = asset;
      }
    });
    this.syncPart2AInpatientState(zone);
  }

  private resetPart2BLoopRuntimeState(): void {
    this.audio.stopSpatialRadio(0.05);
    this.audio.stopVoice('lion_roar', 0.05);
    this.disposeElizabethFlash();
    this.disposeRoom12ElizabethEvent();
    this.disposeRoom8OldManEvent();
    this.disposeCorridor3SurgeonEvent();
    this.disposeExteriorWindowSurgeonEvent();
    this.disposeLoop4ExitEvent();
    this.loadingCorridor3Surgeon = false;
    this.loadingExteriorWindowSurgeon = false;
    this.loop4Room12ExitTriggered = false;
    this.camcorderCrashBlackout = 0;
    this.camcorderCrashTimer = 0;
  }

  private disposeLoop4ExitEvent(): void {
    if (!this.loop4ExitEvent) return;
    const { demonGroup, demonMat, backLight } = this.loop4ExitEvent;
    if (backLight && backLight.parent) {
      backLight.parent.remove(backLight);
    }
    if (demonGroup && demonGroup.parent) {
      demonGroup.parent.remove(demonGroup);
    }
    if (demonGroup) {
      demonGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData.isDemonFallback) {
          obj.geometry.dispose();
        }
      });
    }
    if (demonMat) {
      demonMat.dispose();
    }
    this.loop4ExitEvent = null;
  }

  private applyShadowDemonSilhouetteMaterial(
    root: THREE.Object3D,
    demonMat: THREE.MeshStandardMaterial
  ): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
        obj.material = demonMat;
      }
    });
  }

  private startLoop4Room12ExitSequence(zone: BuiltZone): void {
    this.loop4Room12ExitTriggered = true;
    this.disposeLoop4ExitEvent();

    const demonX = getCorridorCenterX(this.inCorridorLoop, this.loopStage);
    const demonZ = -24.5;

    const demonMat = new THREE.MeshStandardMaterial({
      color: 0x050607,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.0,
      emissive: 0x020304,
      emissiveIntensity: 0.12,
    });

    const demonGroup = new THREE.Group();
    demonGroup.position.set(demonX, 0, demonZ);
    demonGroup.rotation.y = Math.PI; // Face north down Corridor 3 toward Blake

    const template = getLoadedModelSync(GAME_DEMON_MODEL_URL);
    if (template) {
      const clone = instantiateModelClone(template, {
        castShadow: false,
        receiveShadow: false,
      });
      this.applyShadowDemonSilhouetteMaterial(clone, demonMat);
      demonGroup.add(clone);
    } else {
      const fallback = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32, 1.55, 6, 10),
        demonMat
      );
      fallback.position.y = 1.15;
      fallback.userData.isDemonFallback = true;
      demonGroup.add(fallback);
      void loadModelTemplate(GAME_DEMON_MODEL_URL, DEFAULT_GAME_DEMON_OPTIONS).then((tpl) => {
        if (!tpl || !this.loop4ExitEvent || this.loop4ExitEvent.demonGroup !== demonGroup) return;
        demonGroup.remove(fallback);
        fallback.geometry.dispose();
        const clone = instantiateModelClone(tpl, {
          castShadow: false,
          receiveShadow: false,
        });
        this.applyShadowDemonSilhouetteMaterial(clone, demonMat);
        demonGroup.add(clone);
      });
    }

    // Dim corridor backlight behind the demon so its pure dark silhouette stands out sharply without lighting its front features
    const backLight = new THREE.PointLight(0x3b4844, 2.1, 9.5, 1.55);
    backLight.castShadow = false;
    backLight.position.set(demonX, 1.95, demonZ + 3.4);
    zone.root.add(backLight);
    zone.root.add(demonGroup);

    this.loop4ExitEvent = {
      phase: 'roar_lock',
      timer: 0,
      roarEnded: false,
      gazeAccum: 0,
      demonGroup,
      demonMat,
      backLight,
      demonX,
      demonZ,
    };

    this.playerSprinting = false;
    this.manualCutTear = Math.max(this.manualCutTear, 0.28);
    this.triggerHaptic([35, 20, 55]);
    this.audio.setAmbientSilenced(true, 0.12);
    this.audio.playVoice('lion_roar', {
      volume: 1.45,
      fadeInSec: 0.02,
      worldPos: { x: demonX, y: 1.75, z: -21.5 },
      refDistance: 5.5,
      maxDistance: 55,
      rolloffFactor: 0.72,
      onEnded: () => {
        if (this.loop4ExitEvent) {
          this.loop4ExitEvent.roarEnded = true;
        }
      },
    });
    this.emitHud();
  }

  private updateLoop4ExitEvent(dt: number, zone: BuiltZone): void {
    const ev = this.loop4ExitEvent;
    if (!ev) return;

    if (ev.phase === 'roar_lock') {
      ev.timer += dt;
      if (ev.timer >= 1.55 || (ev.roarEnded && ev.timer >= 0.85)) {
        ev.phase = 'warning_active';
        ev.timer = 0;
        this.playElizabethDontLookWhisper();
        this.emitHud();
      }
      return;
    }

    if (ev.phase === 'warning_active') {
      const lookDot = computeLookDotToward(
        this.playerPos.x,
        this.playerPos.z,
        this.yaw,
        ev.demonX,
        ev.demonZ
      );
      const lookingSouth = -Math.cos(this.yaw) >= 0.72;
      if (
        zone.zoneId === 'inpatient_wing' &&
        isWithinActiveCorridorX(this.playerPos.x, this.inCorridorLoop, this.loopStage) &&
        (lookDot >= 0.62 || lookingSouth)
      ) {
        ev.gazeAccum += dt;
        if (ev.gazeAccum >= 0.34) {
          ev.phase = 'demon_crashing';
          ev.timer = 0.95;

          this.camcorderCrashBlackout = 1.0;
          this.camcorderCrashTimer = 1.15;
          this.loungeGlitchBurst = Math.max(this.loungeGlitchBurst, 1.0);
          this.manualCutTear = Math.max(this.manualCutTear, 1.0);

          this.audio.stopVoice('elizabeth_dont_look', 0.05);
          this.audio.playUiSound('sound_overload_blast');
          this.audio.playUiSound('surgeon_hit');
          this.audio.playSpatialCue(
            'static_pop',
            { x: this.playerPos.x, y: 1.48, z: this.playerPos.z },
            1.0
          );

          this.pitch = THREE.MathUtils.clamp(this.pitch + 0.09, -1.32, 1.32);
          this.rollBank += (Math.random() > 0.5 ? 1 : -1) * 0.16;
          this.triggerHaptic([95, 45, 160]);

          // Inflict recoverable damage only (never fatal Game Over)
          this.playerHits = Math.min(1, this.playerHits + 1);
          this.bloodVignette = 1.0;
          this.damageInvulnTimer = 2.4;
          this.healRecoveryTimer = 18.0;

          this.showWhisper('CAMCORDER SIGNAL LOST — Something tore through the lens.', 4.2);
          this.emitHud();
        }
      } else {
        ev.gazeAccum = Math.max(0, ev.gazeAccum - dt * 1.5);
      }
      return;
    }

    if (ev.phase === 'demon_crashing') {
      ev.timer -= dt;
      if (ev.timer <= 0.65 && ev.demonGroup) {
        if (ev.backLight && ev.backLight.parent) {
          ev.backLight.parent.remove(ev.backLight);
        }
        if (ev.demonGroup.parent) {
          ev.demonGroup.parent.remove(ev.demonGroup);
        }
        ev.demonGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData.isDemonFallback) {
            obj.geometry.dispose();
          }
        });
        if (ev.demonMat) {
          ev.demonMat.dispose();
        }
        ev.demonGroup = null;
        ev.demonMat = null;
        ev.backLight = null;
      }
      if (ev.timer <= 0) {
        ev.phase = 'done';
        this.disposeLoop4ExitEvent();
      }
    }
  }

  private playElizabethDontLookWhisper(): void {
    const backX = this.playerPos.x + Math.sin(this.yaw) * 0.85;
    const backZ = this.playerPos.z + Math.cos(this.yaw) * 0.85;
    const worldPos = { x: backX, y: 1.48, z: backZ };
    this.audio.setAmbientSilenced(true, 0.12);
    this.audio.playSpatialCue('entity_breath', { x: backX, y: 1.42, z: backZ }, 0.65);
    this.audio.playVoice('elizabeth_dont_look', {
      volume: 1.15,
      fadeInSec: 0.02,
      worldPos,
    });
    this.showWhisper(PART2C_TEXT.DONT_LOOK_WHISPER, 9.8);
  }

  private disposeElizabethFlash(): void {
    if (!this.elizabethFlash) return;
    const { entity } = this.elizabethFlash;
    if (entity.parent) {
      entity.parent.remove(entity);
    }
    entity.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.isElizabethFallback) {
        obj.geometry.dispose();
        if (obj.material instanceof THREE.Material) {
          obj.material.dispose();
        }
      }
    });
    this.elizabethFlash = null;
  }

  private spawnElizabethFlash(
    zone: BuiltZone,
    spawnX: number,
    spawnZ: number,
    lookAtX: number,
    lookAtZ: number,
    durationSec = 0.38
  ): void {
    this.disposeElizabethFlash();
    const entity = new THREE.Group();
    entity.position.set(spawnX, 0, spawnZ);
    entity.rotation.y = Math.atan2(lookAtX - spawnX, lookAtZ - spawnZ);

    const template = getLoadedModelSync(ELIZABETH_MODEL_URL);
    if (template) {
      const clone = instantiateModelClone(template, {
        castShadow: false,
        receiveShadow: false,
      });
      entity.add(clone);
    } else {
      const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.9 });
      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, 1.5, 10),
        fallbackMat
      );
      fallback.position.y = 0.75;
      fallback.userData.isElizabethFallback = true;
      entity.add(fallback);
    }

    zone.root.add(entity);
    this.elizabethFlash = { entity, timer: durationSec };
  }

  private disposeRoom12ElizabethEvent(): void {
    if (!this.room12ElizabethEvent) return;
    const { entity, roomLight } = this.room12ElizabethEvent;
    if (roomLight && roomLight.parent) {
      roomLight.parent.remove(roomLight);
    }
    if (entity.parent) {
      entity.parent.remove(entity);
    }
    entity.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.isElizabethFallback) {
        obj.geometry.dispose();
        if (obj.material instanceof THREE.Material) {
          obj.material.dispose();
        }
      }
    });
    this.room12ElizabethEvent = null;
  }

  private spawnLoop2ElizabethWindow(zone: BuiltZone, fromReplay = false): void {
    this.disposeRoom12ElizabethEvent();
    this.loop2ElizabethWindowDone = true;

    // Ensure Room 12's bulb is brightly lit right behind her silhouette before it shorts out
    const r12Light = zone.corridor2Room12Light;
    if (r12Light) {
      r12Light.permanentlyDead = false;
      r12Light.active = true;
      r12Light.unstableFlicker = false;
      r12Light.currentIntensity = r12Light.baseIntensity;
    }

    const entity = new THREE.Group();
    entity.position.set(-10.02 + CORRIDOR_2_OFFSET_X, 0.34, ROOM_12_VIEWPORT_Z);
    entity.rotation.y = -Math.PI / 2;
    const template = getLoadedModelSync(ELIZABETH_MODEL_URL);
    if (template) {
      const clone = instantiateModelClone(template, {
        castShadow: false,
        receiveShadow: false,
      });
      entity.add(clone);
    } else {
      const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.9 });
      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, 1.5, 10),
        fallbackMat
      );
      fallback.position.y = 0.75;
      fallback.userData.isElizabethFallback = true;
      entity.add(fallback);
      void loadModelTemplate(ELIZABETH_MODEL_URL, DEFAULT_ELIZABETH_OPTIONS).then((tpl) => {
        if (!tpl || !this.room12ElizabethEvent || this.room12ElizabethEvent.entity !== entity) return;
        entity.remove(fallback);
        fallback.geometry.dispose();
        fallbackMat.dispose();
        const clone = instantiateModelClone(tpl, {
          castShadow: false,
          receiveShadow: false,
        });
        entity.add(clone);
      });
    }

    // Localized Room 12 bulb fill immediately inside the viewport so her face & silhouette read clearly before short-circuiting
    const roomLight = new THREE.PointLight(0xf3e4c6, 1.55, 2.9, 1.9);
    roomLight.castShadow = false;
    roomLight.position.set(-10.22 + CORRIDOR_2_OFFSET_X, 1.84, ROOM_12_VIEWPORT_Z);
    zone.root.add(roomLight);
    zone.root.add(entity);
    this.room12ElizabethEvent = {
      entity,
      roomLight,
      timer: fromReplay ? 2.75 : 2.25,
    };
    this.audio.playSpatialCue(
      'fluorescent_buzz',
      {
        x: ROOM_12_VIEWPORT_X + CORRIDOR_2_OFFSET_X,
        y: 1.75,
        z: ROOM_12_VIEWPORT_Z,
      },
      0.52
    );
    this.saveCheckpoint();
  }

  private updateLoop2ElizabethWindow(dt: number, zone: BuiltZone): void {
    if (!this.room12ElizabethEvent) return;
    this.room12ElizabethEvent.timer -= dt;
    if (this.room12ElizabethEvent.timer > 0) return;

    this.disposeRoom12ElizabethEvent();
    const r12Light = zone.corridor2Room12Light;
    if (r12Light) {
      r12Light.permanentlyDead = true;
      r12Light.active = false;
      r12Light.currentIntensity = 0;
      if (r12Light.bulbMat) {
        r12Light.bulbMat.color.copy(_offBulbColor);
      }
      if (r12Light.floorPoolMesh && r12Light.floorPoolMat) {
        r12Light.floorPoolMat.opacity = 0;
        r12Light.floorPoolMesh.visible = false;
      }
    }
    const popPos = {
      x: ROOM_12_VIEWPORT_X + CORRIDOR_2_OFFSET_X + 0.65,
      y: 2.85,
      z: ROOM_12_VIEWPORT_Z,
    };
    this.audio.playSpatialCue('static_pop', popPos, 0.85);
    this.audio.playSpatialCue('fluorescent_buzz', popPos, 0.45);
    this.manualCutTear = Math.max(this.manualCutTear, 0.34);
    this.triggerHaptic(35);
    this.saveCheckpoint();
  }

  private disposeRoom8OldManEvent(): void {
    if (!this.room8OldManEvent) return;
    const { root, light } = this.room8OldManEvent;
    if (light && light.parent) {
      light.parent.remove(light);
    }
    if (root.parent) {
      root.parent.remove(root);
    }
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.isOldManFallback) {
        obj.geometry.dispose();
        if (obj.material instanceof THREE.Material) {
          obj.material.dispose();
        }
      }
    });
    const r8Light = this.currentZone?.corridor2Room8Light;
    if (r8Light) {
      r8Light.permanentlyDead = false;
      r8Light.active = true;
      r8Light.unstableFlicker = true;
      if (r8Light.floorPoolMesh) {
        r8Light.floorPoolMesh.visible = true;
      }
    }
    this.room8OldManEvent = null;
  }

  private syncRoom8RadioState(zone: BuiltZone): void {
    if (zone.zoneId !== 'inpatient_wing') return;
    const active =
      this.inCorridorLoop && this.loopStage === 2 && !this.loop2Room8RadioDone;
    const radioItem = zone.interactables.find((item) => item.id === 'loop2_room8_radio');
    if (radioItem) {
      radioItem.collected = !active;
      radioItem.subLabel = active ? 'Turn Off Radio' : 'Radio Off';
      if (active) {
        radioItem.hitBox.layers.set(1);
      } else {
        radioItem.hitBox.layers.disableAll();
      }
    }
    if (zone.corridor2Room8RadioDialMat) {
      zone.corridor2Room8RadioDialMat.color.setHex(active ? 0xf4b45c : 0x161412);
    }
  }

  private updateRoom8RadioSequence(dt: number, zone: BuiltZone): void {
    const shouldPlay =
      this.isPlaying &&
      !this.isPaused &&
      zone.zoneId === 'inpatient_wing' &&
      this.inCorridorLoop &&
      this.loopStage === 2 &&
      !this.loop2Room8RadioDone &&
      !this.zoneTransition;

    if (shouldPlay && !this.audio.isSpatialRadioActive()) {
      this.audio.startSpatialRadio(
        {
          x: -8.75 + CORRIDOR_2_OFFSET_X,
          y: 0.82,
          z: -33.02,
        },
        0.78
      );
    } else if (!shouldPlay && this.audio.isSpatialRadioActive()) {
      this.audio.stopSpatialRadio(0.12);
    }

    if (!this.room8OldManEvent) return;
    const ev = this.room8OldManEvent;
    ev.timer -= dt;

    const bedPos = {
      x: -7.75 + CORRIDOR_2_OFFSET_X,
      y: ev.baseY + 0.35,
      z: -32.42,
    };

    if (ev.blackoutTimer > 0) {
      ev.blackoutTimer -= dt;
      ev.root.visible = false;
      if (ev.light) {
        ev.light.intensity = 0;
      }
    }

    if (ev.blackoutTimer <= 0 && !ev.flashTriggered) {
      ev.flashTriggered = true;
      ev.root.visible = true;
      if (ev.light) {
        ev.light.intensity = 3.55;
      }
      this.audio.playUiSound('surgeon_alert');
      this.audio.playUiSound('mutant_roar');
      this.audio.playSpatialCue('guttural_groan', bedPos, 0.96);
      this.audio.playSpatialCue('entity_breath', bedPos, 0.92);
      this.manualCutTear = Math.max(this.manualCutTear, 0.82);
      this.pitch = THREE.MathUtils.clamp(this.pitch + 0.085, -1.32, 1.32);
      this.rollBank += (Math.random() > 0.5 ? 1 : -1) * 0.14;
      this.triggerHaptic([70, 35, 95]);
    }

    if (ev.flashTriggered) {
      const revealSpan = Math.max(0.2, ev.duration - 0.065);
      const progress = THREE.MathUtils.clamp(1 - ev.timer / revealSpan, 0, 1);
      ev.root.position.y = ev.baseY + Math.sin(progress * Math.PI * 12) * 0.014;
      ev.root.rotation.z = Math.sin(progress * 46) * 0.036;
      if (ev.light) {
        ev.light.intensity =
          progress < 0.14
            ? 3.55
            : progress < 0.34
              ? 2.55 + Math.sin(progress * 78) * 0.85
              : 1.75 + Math.sin(progress * 58) * 0.7;
      }
    }

    if (ev.timer <= 0) {
      this.disposeRoom8OldManEvent();
      this.audio.playSpatialCue(
        'static_pop',
        { x: bedPos.x, y: 1.15, z: bedPos.z },
        0.88
      );
      this.manualCutTear = Math.max(this.manualCutTear, 0.48);
      this.triggerHaptic([45, 25, 65]);
      this.saveCheckpoint();
    }
  }

  private triggerRoom8RadioJumpscare(item: WorldInteractable, zone: BuiltZone): void {
    if (this.loop2Room8RadioDone) return;
    this.loop2Room8RadioDone = true;
    item.collected = true;
    item.subLabel = 'Radio Off';
    item.hitBox.layers.disableAll();
    if (zone.corridor2Room8RadioDialMat) {
      zone.corridor2Room8RadioDialMat.color.setHex(0x161412);
    }

    this.audio.stopSpatialRadio(0.02);
    const radioPos = {
      x: -8.75 + CORRIDOR_2_OFFSET_X,
      y: 0.82,
      z: -33.02,
    };
    const bedX = -7.75 + CORRIDOR_2_OFFSET_X;
    const bedY = 0.76;
    const bedZ = -32.42;

    // Phase A: Immediate blackout beat + tape snap before the overhead bed flash fires
    this.audio.playUiSound('click');
    this.audio.playUiSound('blackout_collapse');
    this.audio.playSpatialCue('static_pop', radioPos, 0.9);

    const r8Light = zone.corridor2Room8Light;
    if (r8Light) {
      r8Light.permanentlyDead = true;
      r8Light.active = false;
      r8Light.currentIntensity = 0;
      if (r8Light.bulbMat) {
        r8Light.bulbMat.color.copy(_offBulbColor);
      }
      if (r8Light.floorPoolMesh && r8Light.floorPoolMat) {
        r8Light.floorPoolMat.opacity = 0;
        r8Light.floorPoolMesh.visible = false;
      }
    }

    this.disposeRoom8OldManEvent();
    const root = new THREE.Group();
    // Place face-up / upright on Room 8's floor mattress (rotation.y = 0 matches bed orientation; never upside down)
    root.position.set(bedX, bedY, bedZ);
    root.rotation.set(0, 0, 0);
    root.visible = false;

    const template = getLoadedModelSync(FAT_OLD_MAN_MODEL_URL);
    if (template) {
      const clone = instantiateModelClone(template, {
        castShadow: false,
        receiveShadow: false,
      });
      root.add(clone);
    } else {
      const fallbackMat = new THREE.MeshStandardMaterial({
        color: 0x7a685c,
        roughness: 0.92,
      });
      const fallback = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.24, 1.05, 6, 10),
        fallbackMat
      );
      fallback.rotation.x = Math.PI / 2;
      fallback.position.y = 0.22;
      fallback.userData.isOldManFallback = true;
      root.add(fallback);
      void loadModelTemplate(FAT_OLD_MAN_MODEL_URL, DEFAULT_FAT_OLD_MAN_OPTIONS).then((tpl) => {
        if (!tpl || !this.room8OldManEvent || this.room8OldManEvent.root !== root) return;
        root.remove(fallback);
        fallback.geometry.dispose();
        fallbackMat.dispose();
        const clone = instantiateModelClone(tpl, {
          castShadow: false,
          receiveShadow: false,
        });
        root.add(clone);
      });
    }

    const bedLight = new THREE.PointLight(0xeef1f5, 0, 4.4, 1.75);
    bedLight.castShadow = false;
    bedLight.position.set(bedX, 1.92, bedZ);
    zone.root.add(bedLight);
    zone.root.add(root);

    this.room8OldManEvent = {
      root,
      light: bedLight,
      timer: 1.48,
      duration: 1.48,
      blackoutTimer: 0.065,
      flashTriggered: false,
      baseY: bedY,
    };

    this.manualCutTear = Math.max(this.manualCutTear, 0.28);
    this.showWhisper(
      'The mockingbird tape snaps dead — something heavy shifts onto the mattress beside you.',
      4.4
    );
    this.saveCheckpoint();
    this.emitHud();
  }

  private cloneSubduedSurgeonVisual(asset: SurgeonLoadedAsset): THREE.Object3D {
    const clone = cloneSkinned(asset.root);
    // SurgeonDirector mutates shared asset.root.visible/position/rotation and material opacities in enterDormant()/detachFromScene().
    // Reset all cloned transforms, visibility, and opaque materials so loop ghosts always render cleanly, while stripping lights.
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.set(1, 1, 1);
    clone.visible = true;
    const clonedPivot = clone.getObjectByName('SurgeonModelPivot');
    if (clonedPivot) {
      clonedPivot.position.set(0, 0, 0);
      clonedPivot.rotation.set(0, 0, 0);
      clonedPivot.scale.set(1, 1, 1);
      clonedPivot.visible = true;
    }
    clone.traverse((obj) => {
      if (obj instanceof THREE.PointLight || obj instanceof THREE.SpotLight) {
        obj.intensity = 0;
        obj.visible = false;
      } else {
        obj.visible = true;
        if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
          const cloneMat = (mat: THREE.Material) => {
            const origIdx = asset.materials.indexOf(mat);
            const baseOpacity = origIdx >= 0 ? (asset.baseOpacities[origIdx] ?? 1) : 1;
            const m = mat.clone();
            m.opacity = baseOpacity;
            m.transparent = baseOpacity < 0.995;
            m.depthWrite = !m.transparent;
            if (m instanceof THREE.MeshStandardMaterial) {
              m.emissive.setHex(0x222926);
              m.emissiveIntensity = 0.24;
              m.roughness = Math.min(m.roughness, 0.72);
            }
            m.needsUpdate = true;
            m.userData.isLoopEventClonedMat = true;
            return m;
          };
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map(cloneMat);
          } else if (obj.material) {
            obj.material = cloneMat(obj.material);
          }
        }
      }
    });
    return clone;
  }

  private disposeExteriorWindowSurgeonEvent(): void {
    if (!this.exteriorWindowSurgeonEvent) return;
    const { root, mixer, rimLight } = this.exteriorWindowSurgeonEvent;
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    }
    if (rimLight && rimLight.parent) {
      rimLight.parent.remove(rimLight);
    }
    if (root.parent) {
      root.parent.remove(root);
    }
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
        if (obj.userData.isWindowSurgeonFallback) {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (m instanceof THREE.Material && (m.userData.isLoopEventClonedMat || obj.userData.isWindowSurgeonFallback)) {
            m.dispose();
          }
        }
      }
    });
    this.exteriorWindowSurgeonEvent = null;
  }

  private spawnExteriorWindowSurgeon(zone: BuiltZone, spec: ExteriorWindowPeekSpec): void {
    this.disposeExteriorWindowSurgeonEvent();
    if (spec.loop === 2) {
      this.loop2WindowPeekDone = true;
    } else {
      this.loop3WindowPeekDone = true;
    }

    const root = new THREE.Group();
    root.position.set(spec.surgeonX, 0.26, spec.surgeonZ);
    root.rotation.y = spec.surgeonYaw;

    let mixer: THREE.AnimationMixer | null = null;
    const asset = this.surgeonLoadedAsset;
    if (asset) {
      const clone = this.cloneSubduedSurgeonVisual(asset);
      root.add(clone);
      mixer = new THREE.AnimationMixer(clone);
      const stareClip = asset.idleClip ?? asset.scaredClip ?? asset.walkClip;
      if (stareClip) {
        const action = mixer.clipAction(stareClip);
        action.timeScale = 0.72;
        action.play();
      }
    } else {
      const fallbackMat = new THREE.MeshStandardMaterial({
        color: 0x1a1d1c,
        emissive: 0x1c2422,
        emissiveIntensity: 0.26,
        roughness: 0.85,
      });
      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.26, 1.82, 10),
        fallbackMat
      );
      fallback.position.y = 0.91;
      fallback.userData.isWindowSurgeonFallback = true;
      root.add(fallback);
    }

    // Cold moonlit exterior side-front rim outside the glass so his pale mask and shoulders read clearly through the window
    const rimLight = new THREE.PointLight(0x88acd0, 1.75, 3.2, 1.8);
    rimLight.castShadow = false;
    rimLight.position.set(
      spec.windowX + (spec.loop === 2 ? 0.42 : -0.42),
      2.08,
      spec.surgeonZ + 0.24
    );
    zone.root.add(rimLight);
    zone.root.add(root);

    this.exteriorWindowSurgeonEvent = {
      root,
      mixer,
      rimLight,
      baseYaw: spec.surgeonYaw,
      timer: 2.85,
    };

    const windowCuePos = { x: spec.windowX, y: 1.72, z: spec.windowZ };
    this.audio.playSpatialCue('knock', windowCuePos, 0.68);
    this.audio.playSpatialCue('entity_breath', windowCuePos, 0.82);
    this.manualCutTear = Math.max(this.manualCutTear, 0.16);
    this.saveCheckpoint();
  }

  private updateExteriorWindowSurgeon(dt: number): void {
    const ev = this.exteriorWindowSurgeonEvent;
    if (!ev) return;

    if (ev.mixer) {
      ev.mixer.update(dt);
    }
    ev.timer -= dt;
    // Unsettling subtle head-twitch stare through the glass
    const elapsed = 2.85 - ev.timer;
    ev.root.rotation.y =
      ev.baseYaw + Math.sin(elapsed * 2.1) * 0.065 + (Math.sin(elapsed * 33) > 0.92 ? 0.14 : 0);

    if (ev.timer <= 0) {
      const vanishPos = {
        x: ev.root.position.x,
        y: 1.7,
        z: ev.root.position.z,
      };
      this.disposeExteriorWindowSurgeonEvent();
      this.audio.playSpatialCue('static_pop', vanishPos, 0.72);
      this.manualCutTear = Math.max(this.manualCutTear, 0.24);
      this.triggerHaptic(28);
      this.saveCheckpoint();
    }
  }

  private disposeCorridor3SurgeonEvent(): void {
    if (!this.corridor3SurgeonEvent) return;
    const { root, mixer } = this.corridor3SurgeonEvent;
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    }
    if (root.parent) {
      root.parent.remove(root);
    }
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
        if (obj.userData.isCeilingSurgeonFallback) {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (m instanceof THREE.Material && (m.userData.isLoopEventClonedMat || obj.userData.isCeilingSurgeonFallback)) {
            m.dispose();
          }
        }
      }
    });
    this.corridor3SurgeonEvent = null;
  }

  private spawnLoop3CeilingSurgeon(zone: BuiltZone): void {
    this.disposeCorridor3SurgeonEvent();
    this.loop3SurgeonCrawlDone = true;
    this.loadingCorridor3Surgeon = false;

    const root = new THREE.Group();
    const spawnX = -12.2 + CORRIDOR_3_OFFSET_X;
    const spawnZ = Math.max(-40.8, this.playerPos.z - 9.2);
    root.position.set(spawnX, 0, spawnZ);
    root.rotation.y = Math.atan2(this.playerPos.x - spawnX, this.playerPos.z - spawnZ);

    let modelPivot: THREE.Object3D = root;
    let mixer: THREE.AnimationMixer | null = null;
    let crawlAction: THREE.AnimationAction | null = null;
    let landingAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;

    const asset = this.surgeonLoadedAsset;
    if (asset) {
      const clone = this.cloneSubduedSurgeonVisual(asset);
      root.add(clone);
      modelPivot = clone.getObjectByName('SurgeonModelPivot') ?? clone;
      modelPivot.position.set(0, 3.52, 0);
      modelPivot.rotation.set(0, 0, Math.PI);

      mixer = new THREE.AnimationMixer(clone);
      if (asset.crawlClip) {
        crawlAction = mixer.clipAction(asset.crawlClip);
        crawlAction.timeScale = 1.85;
        crawlAction.play();
      }
      if (asset.landingClip) {
        landingAction = mixer.clipAction(asset.landingClip);
        landingAction.setLoop(THREE.LoopOnce, 1);
        landingAction.clampWhenFinished = true;
      }
      if (asset.walkClip) {
        walkAction = mixer.clipAction(asset.walkClip);
        walkAction.timeScale = 1.55;
      }
    } else {
      const fallbackMat = new THREE.MeshStandardMaterial({
        color: 0x161918,
        emissive: 0x202724,
        emissiveIntensity: 0.24,
        roughness: 0.92,
      });
      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.26, 1.8, 10),
        fallbackMat
      );
      fallback.position.y = 0.9;
      fallback.userData.isCeilingSurgeonFallback = true;
      root.add(fallback);
      modelPivot = fallback;
      modelPivot.position.set(0, 2.7, 0);
      modelPivot.rotation.set(0, 0, Math.PI);
    }

    zone.root.add(root);
    this.corridor3SurgeonEvent = {
      root,
      modelPivot,
      mixer,
      crawlAction,
      landingAction,
      walkAction,
      phase: 'crawl',
      z: spawnZ,
      timer: 0,
      ceilingBlend: 1,
      dropTimer: 0,
      scrapeCooldown: 0.65,
    };
    this.audio.playSpatialCue(
      'mutant_crawl_scrape',
      { x: spawnX, y: 3.35, z: spawnZ },
      0.92
    );
    this.audio.playSpatialCue(
      'mutant_ragged_breath',
      { x: spawnX, y: 3.35, z: spawnZ },
      0.84
    );
    this.manualCutTear = Math.max(this.manualCutTear, 0.24);
    this.triggerHaptic(32);
    this.saveCheckpoint();
  }

  private updateLoop3CeilingSurgeon(dt: number): void {
    const ev = this.corridor3SurgeonEvent;
    if (!ev) return;

    ev.timer += dt;
    if (ev.mixer) {
      ev.mixer.update(dt);
    }

    const dx = this.playerPos.x - ev.root.position.x;
    const dz = this.playerPos.z - ev.root.position.z;
    const spasmodicYaw =
      ev.phase === 'crawl'
        ? Math.sin(ev.timer * 27) * 0.12
        : ev.phase === 'walk'
          ? Math.sin(ev.timer * 22) * 0.09
          : 0;
    ev.root.rotation.y = Math.atan2(dx, dz) + spasmodicYaw;

    if (ev.phase === 'crawl') {
      ev.z += 2.65 * dt;
      ev.scrapeCooldown -= dt;
      if (ev.scrapeCooldown <= 0) {
        ev.scrapeCooldown = 0.72;
        this.audio.playSpatialCue(
          'mutant_crawl_scrape',
          { x: ev.root.position.x, y: 3.35, z: ev.z },
          0.88
        );
      }
      const targetX = THREE.MathUtils.clamp(
        ev.root.position.x + Math.sign(dx) * Math.min(Math.abs(dx), 1.05 * dt),
        -13.05 + CORRIDOR_3_OFFSET_X,
        -11.35 + CORRIDOR_3_OFFSET_X
      );
      ev.root.position.set(targetX, 0, ev.z);
      ev.modelPivot.position.set(0, 3.5, 0);
      ev.modelPivot.rotation.set(
        Math.sin(ev.timer * 21) * 0.08,
        0,
        Math.PI + Math.sin(ev.timer * 29) * 0.15
      );

      if (this.playerPos.z - ev.z <= 3.5 || ev.timer >= 3.8) {
        ev.phase = 'drop';
        ev.dropTimer = 0;
        if (ev.crawlAction) {
          ev.crawlAction.fadeOut(0.12);
        }
        if (ev.landingAction) {
          ev.landingAction.reset().fadeIn(0.08).play();
        } else if (ev.walkAction) {
          ev.walkAction.reset().fadeIn(0.14).play();
        }
        this.audio.playSpatialCue(
          'sofa_thud',
          { x: ev.root.position.x, y: 0.4, z: ev.root.position.z },
          1.0
        );
        this.audio.playSpatialCue(
          'mutant_attack_shriek',
          { x: ev.root.position.x, y: 1.5, z: ev.root.position.z },
          0.74
        );
        this.manualCutTear = Math.max(this.manualCutTear, 0.38);
        this.triggerHaptic([45, 25, 55]);
      }
      return;
    }

    if (ev.phase === 'drop') {
      ev.dropTimer += dt;
      const t = Math.min(1, ev.dropTimer / 0.42);
      ev.ceilingBlend = 1 - t * t * (3 - 2 * t);
      ev.modelPivot.position.set(0, THREE.MathUtils.lerp(0, 3.5, ev.ceilingBlend), 0);
      ev.modelPivot.rotation.set(0, 0, THREE.MathUtils.lerp(0, Math.PI, ev.ceilingBlend));

      if (t >= 1) {
        ev.phase = 'walk';
        ev.timer = 0;
        ev.modelPivot.position.set(0, 0, 0);
        ev.modelPivot.rotation.set(0, 0, 0);
        if (ev.landingAction) {
          ev.landingAction.fadeOut(0.14);
        }
        if (ev.walkAction) {
          ev.walkAction.reset().fadeIn(0.14).play();
        }
      }
      return;
    }

    // phase === 'walk': stalks straight toward Blake with zero damage/attack, then vanishes inches away
    ev.z += 2.95 * dt;
    const walkX = THREE.MathUtils.clamp(
      ev.root.position.x + Math.sign(dx) * Math.min(Math.abs(dx), 1.45 * dt),
      -13.05 + CORRIDOR_3_OFFSET_X,
      -11.35 + CORRIDOR_3_OFFSET_X
    );
    ev.root.position.set(walkX, 0, ev.z);
    ev.modelPivot.rotation.set(0, 0, Math.sin(ev.timer * 24) * 0.06);

    const distToPlayer = Math.hypot(
      this.playerPos.x - ev.root.position.x,
      this.playerPos.z - ev.root.position.z
    );
    if (distToPlayer <= 1.65 || ev.timer >= 3.4) {
      const vanishPos = { x: ev.root.position.x, y: 1.4, z: ev.root.position.z };
      this.disposeCorridor3SurgeonEvent();
      this.audio.playSpatialCue('static_pop', vanishPos, 0.92);
      this.audio.playSpatialCue('guttural_groan', vanishPos, 0.72);
      this.manualCutTear = Math.max(this.manualCutTear, 0.58);
      this.triggerHaptic(60);
      this.saveCheckpoint();
    }
  }

  private snapSwingingDoorClosed(door: SwingingDoor): void {
    door.isOpen = false;
    door.currentAngle = 0;
    door.targetAngle = 0;
    door.pivot.rotation.y = door.baseRotY;
    if (door.secondPivot && door.secondBaseRotY !== undefined) {
      door.secondPivot.rotation.y = door.secondBaseRotY;
    }
    door.collider.active = true;
  }

  private syncPart2AInpatientState(zone: BuiltZone, snapEntryClosed = false): void {
    if (zone.zoneId !== 'inpatient_wing') return;

    const activeCorridorIdx = getCorridorIndexForStage(this.inCorridorLoop, this.loopStage);

    const suitesDoor = zone.swingingDoors.find((d) => d.id === SUITES_MAIN_DOOR_ID);
    if (suitesDoor) {
      const permanentlyUnlocked =
        this.unlockedDoors.has(SUITES_MAIN_DOOR_ID) || this.directorCheatsActive;
      const canUnlock = canUnlockSuitesDoor(
        this.hasSuitesKey,
        this.inventoryKeys,
        this.directorCheatsActive,
        PART2A_IDS.SUITES_KEY_ITEM
      );
      if (permanentlyUnlocked) {
        suitesDoor.locked = false;
        suitesDoor.interactable.label = suitesDoor.interactable.label.replace(' [Locked]', '');
        suitesDoor.interactable.subLabel = suitesDoor.isOpen ? 'Close Door' : 'Open Door';
      } else if (canUnlock) {
        // Keep locked until the player interacts so the heavy magnetic bolt clack plays on unlock
        suitesDoor.locked = true;
        suitesDoor.requiredItem = PART2A_IDS.SUITES_KEY_ITEM;
        suitesDoor.interactable.subLabel = 'Unlock (Suites Master Keycard)';
      } else {
        suitesDoor.locked = true;
        suitesDoor.requiredItem = PART2A_IDS.SUITES_KEY_ITEM;
        suitesDoor.interactable.subLabel = PART2A_TEXT.SUITES_LOCKED_HUD;
      }
    }

    for (const door of zone.swingingDoors) {
      if (isCorridorEntryDoorId(door.id)) {
        if (this.inCorridorLoop || this.corridorEntryLocked || door.id !== CORRIDOR_LOOP_ENTRY_DOOR_ID) {
          door.locked = true;
          door.permanentlyLocked = true;
          door.isOpen = false;
          door.targetAngle = 0;
          door.collider.active = true;
          door.interactable.subLabel = 'Locked from the corridor side.';
          if (snapEntryClosed) {
            this.snapSwingingDoorClosed(door);
          }
        } else {
          door.locked = false;
          door.permanentlyLocked = false;
          door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
        }
        continue;
      }

      if (isCorridorFarDoorId(door.id)) {
        const farBlocker = zone.farCorridorDoorBlockers?.[door.id];
        const isLoop4TempExit =
          this.inCorridorLoop &&
          this.loopStage === 4 &&
          this.hasSuitesKey &&
          !this.loop4FarDoorExitedOnce &&
          door.id === CORRIDOR_3_FAR_DOOR_ID;
        const canOpenBathhouse =
          this.hasSuitesKey &&
          !isLoop4TempExit &&
          (door.id === CORRIDOR_LOOP_FAR_DOOR_ID ||
            (door.id === CORRIDOR_3_FAR_DOOR_ID && this.loop4FarDoorExitedOnce));
        if (isLoop4TempExit) {
          this.snapSwingingDoorClosed(door);
          door.locked = false;
          door.permanentlyLocked = false;
          if (farBlocker) {
            farBlocker.active = true;
          }
          door.interactable.subLabel = 'Exit to Concourse';
        } else if (canOpenBathhouse) {
          door.locked = false;
          door.permanentlyLocked = false;
          if (farBlocker) {
            farBlocker.active = false;
          }
          door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
        } else {
          this.snapSwingingDoorClosed(door);
          if (farBlocker) {
            farBlocker.active = true;
          }
          if (this.inCorridorLoop && this.loopStage === 4) {
            door.interactable.subLabel = 'Locked — Check Room 12';
          } else {
            door.interactable.subLabel = 'Enter';
          }
        }
        continue;
      }

      const info = parsePatientRoomDoorInfo(door.id);
      if (!info) continue;
      const inActiveCorridor = info.corridor === activeCorridorIdx;

      if (this.directorCheatsActive) {
        door.locked = false;
        door.interactable.label = door.interactable.label.replace(' [Locked]', '');
        if (this.inCorridorLoop && inActiveCorridor && !door.isOpen) {
          const ajar = getCorridorDoorAjarAngle(
            info.roomNumber,
            this.inCorridorLoop,
            this.loopStage,
            door.swingDir ?? 1
          );
          door.currentAngle = ajar;
          door.targetAngle = ajar;
          door.pivot.rotation.y = door.baseRotY + ajar;
          door.collider.active = true;
        }
        door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
        continue;
      }

      const canOpen =
        this.inCorridorLoop &&
        inActiveCorridor &&
        isPatientRoomOpenForLoopStage(info.roomNumber, this.loopStage);
      if (canOpen) {
        door.locked = false;
        door.interactable.label = door.interactable.label.replace(' [Locked]', '');
        if (!door.isOpen) {
          const ajar = getCorridorDoorAjarAngle(
            info.roomNumber,
            this.inCorridorLoop,
            this.loopStage,
            door.swingDir ?? 1
          );
          door.currentAngle = ajar;
          door.targetAngle = ajar;
          door.pivot.rotation.y = door.baseRotY + ajar;
          door.collider.active = true;
        }
        door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
      } else {
        if (door.isOpen || Math.abs(door.currentAngle) > 0.01) {
          this.snapSwingingDoorClosed(door);
        } else {
          door.collider.active = true;
        }
        door.locked = true;
        door.interactable.subLabel = 'Locked';
      }
    }

    // Keep Corridor 2 Room 12 light ON until Elizabeth shorts it out (or restore on replay)
    const r12Light = zone.corridor2Room12Light;
    if (r12Light) {
      if (this.loop2ElizabethWindowDone) {
        r12Light.permanentlyDead = true;
        r12Light.active = false;
        r12Light.currentIntensity = 0;
        if (r12Light.bulbMat) {
          r12Light.bulbMat.color.copy(_offBulbColor);
        }
        if (r12Light.floorPoolMesh && r12Light.floorPoolMat) {
          r12Light.floorPoolMat.opacity = 0;
          r12Light.floorPoolMesh.visible = false;
        }
      } else {
        r12Light.permanentlyDead = false;
        r12Light.active = true;
        r12Light.unstableFlicker = false;
      }
    }

    this.syncRoom8RadioState(zone);
  }

  private updateCorridorLoop(dt: number): void {
    if (this.loopTeleportCooldown > 0) {
      this.loopTeleportCooldown = Math.max(0, this.loopTeleportCooldown - dt);
    }
    const zone = this.currentZone;
    if (!zone || zone.zoneId !== 'inpatient_wing') {
      this.audio.stopSpatialRadio(0.08);
      this.disposeElizabethFlash();
      this.disposeRoom12ElizabethEvent();
      this.disposeRoom8OldManEvent();
      this.disposeCorridor3SurgeonEvent();
      this.disposeExteriorWindowSurgeonEvent();
      this.disposeLoop4ExitEvent();
      this.audio.stopVoice('lion_roar', 0.05);
      return;
    }

    this.updateLoop2ElizabethWindow(dt, zone);
    this.updateRoom8RadioSequence(dt, zone);
    this.updateLoop3CeilingSurgeon(dt);
    this.updateExteriorWindowSurgeon(dt);
    this.updateLoop4ExitEvent(dt, zone);

    // Active Elizabeth flash countdown (if spawned)
    if (this.elizabethFlash) {
      this.elizabethFlash.timer -= dt;
      if (this.elizabethFlash.timer <= 0) {
        const pos = this.elizabethFlash.entity.position;
        this.audio.playSpatialCue('static_pop', { x: pos.x, y: 1.35, z: pos.z }, 0.9);
        this.manualCutTear = Math.max(this.manualCutTear, 0.55);
        this.triggerHaptic([45, 25, 60]);
        this.disposeElizabethFlash();
      }
    }

    // First time Blake crosses inside Rooms 1–12 from the concourse (before Loop 1), shut & lock the entrance with a subtle distant roar
    if (
      !this.inCorridorLoop &&
      !this.hasSuitesKey &&
      !this.corridorEntryLocked &&
      this.playerPos.x >= -14.2 &&
      this.playerPos.x <= -10.2 &&
      this.playerPos.z <= -16.6
    ) {
      this.lockCorridorEntryOnFirstCrossing(zone);
    }

    if (!this.inCorridorLoop) return;

    const activeOffsetX = getCorridorOffsetX(this.inCorridorLoop, this.loopStage);

    // Loop 2: Elizabeth suddenly appears behind Corridor 2 Room 12's viewport facing out, then vanishes as bulb shorts
    if (
      !this.room12ElizabethEvent &&
      shouldTriggerLoop2ElizabethWindow(
        zone.zoneId,
        this.inCorridorLoop,
        this.loopStage,
        this.loop2ElizabethWindowDone,
        this.playerPos.x,
        this.playerPos.z,
        this.yaw
      )
    ) {
      this.spawnLoop2ElizabethWindow(zone);
    }

    // Loops 2 & 3: Surgeon looms outside exterior room windows (Room 6 in Loop 2, Room 9 in Loop 3), stares briefly, then vanishes
    if (!this.exteriorWindowSurgeonEvent && !this.loadingExteriorWindowSurgeon) {
      const peekSpec = getExteriorWindowPeekSpec(
        zone.zoneId,
        this.inCorridorLoop,
        this.loopStage,
        this.loop2WindowPeekDone,
        this.loop3WindowPeekDone,
        this.playerPos.x,
        this.playerPos.z,
        this.yaw
      );
      if (peekSpec) {
        if (this.surgeonLoadedAsset) {
          this.spawnExteriorWindowSurgeon(zone, peekSpec);
        } else {
          this.loadingExteriorWindowSurgeon = true;
          void loadSurgeonModelOnce().then((asset) => {
            this.loadingExteriorWindowSurgeon = false;
            if (asset) {
              this.surgeonLoadedAsset = asset;
            }
            const alreadyDone =
              peekSpec.loop === 2 ? this.loop2WindowPeekDone : this.loop3WindowPeekDone;
            if (
              !alreadyDone &&
              this.currentZone === zone &&
              this.zoneId === 'inpatient_wing' &&
              this.inCorridorLoop &&
              this.loopStage === peekSpec.loop
            ) {
              this.spawnExteriorWindowSurgeon(zone, peekSpec);
            }
          });
        }
      }
    }

    // Loop 3: Unlit Surgeon crawls straight along Corridor 3 ceiling toward Blake, drops, stalks, vanishes
    if (
      !this.corridor3SurgeonEvent &&
      !this.loadingCorridor3Surgeon &&
      shouldTriggerLoop3CeilingSurgeon(
        zone.zoneId,
        this.inCorridorLoop,
        this.loopStage,
        this.loop3SurgeonCrawlDone,
        this.playerPos.x,
        this.playerPos.z,
        this.yaw
      )
    ) {
      if (this.surgeonLoadedAsset) {
        this.spawnLoop3CeilingSurgeon(zone);
      } else {
        this.loadingCorridor3Surgeon = true;
        void loadSurgeonModelOnce().then((asset) => {
          this.loadingCorridor3Surgeon = false;
          if (asset) {
            this.surgeonLoadedAsset = asset;
          }
          if (
            this.currentZone === zone &&
            this.zoneId === 'inpatient_wing' &&
            this.inCorridorLoop &&
            this.loopStage === 3 &&
            !this.loop3SurgeonCrawlDone
          ) {
            this.spawnLoop3CeilingSurgeon(zone);
          }
        });
      }
    }

    // Part 2C Room 12 exit sequence: force turn toward exit, distant roar, delayed Elizabeth warning, shadowy demon reveal
    if (
      this.hasSuitesKey &&
      this.loopStage === 4 &&
      !this.loop4Room12ExitTriggered &&
      !this.loop4ExitEvent &&
      this.playerPos.x <= -11.25 + activeOffsetX &&
      isWithinActiveCorridorX(this.playerPos.x, this.inCorridorLoop, this.loopStage)
    ) {
      this.startLoop4Room12ExitSequence(zone);
    }

    // Once the player opens the Loop 4 Ward Bathhouse & Restrooms door and walks inside, seamlessly un-loop into Corridor 1's identical bathroom
    if (
      shouldUnloopInsideBathhouse(
        zone.zoneId,
        this.inCorridorLoop,
        this.loopStage,
        this.hasSuitesKey,
        this.playerPos.x,
        this.playerPos.z
      )
    ) {
      this.completeBathhouseUnloop(zone);
    }
  }

  private handleFarCorridorDoorInteraction(door: SwingingDoor): void {
    const zone = this.currentZone;
    if (!zone || zone.zoneId !== 'inpatient_wing') return;
    if (this.loop4ExitEvent?.phase === 'roar_lock') return;

    const action = resolveFarCorridorDoorAction(
      this.inCorridorLoop,
      this.loopStage,
      this.hasSuitesKey,
      this.collectedDiaryIds,
      this.loop4FarDoorExitedOnce
    );
    const entryZ = -16.85;
    const localDx = THREE.MathUtils.clamp(
      this.playerPos.x - getCorridorCenterX(this.inCorridorLoop, this.loopStage),
      -0.78,
      0.78
    );

    if (action === 'exit_corridor_temp') {
      this.loop4FarDoorExitedOnce = true;
      this.exitCorridorLoopToJunction(zone);
      return;
    }

    if (action === 'start_loop') {
      this.inCorridorLoop = true;
      this.loopStage = 1;
      this.corridorEntryLocked = true;
      this.loopTeleportCooldown = 0.65;
      this.surgeonDirector.suppressForCorridorLoop(zone, this.playerPos, this.settings.difficulty);
      const entryX = getCorridorCenterX(true, 1) + localDx;
      this.audio.playUiSound('door_slam');
      this.manualCutTear = Math.max(this.manualCutTear, 0.42);
      this.triggerHaptic(80);
      this.playerPos.x = entryX;
      this.playerPos.z = entryZ;
      this.yaw = 0;
      this.pitch = 0;
      this.camera.position.x = entryX;
      this.camera.position.z = entryZ;
      this.syncPart2AInpatientState(zone, true);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (action === 'advance_loop') {
      const nextStage = advanceCorridorLoopStage(this.loopStage, this.collectedDiaryIds);
      this.loopStage = nextStage;
      this.loopTeleportCooldown = 0.65;
      this.audio.stopSpatialRadio(0.06);
      this.disposeRoom12ElizabethEvent();
      this.disposeRoom8OldManEvent();
      this.disposeCorridor3SurgeonEvent();
      const entryX = getCorridorCenterX(true, nextStage) + localDx;
      this.audio.playUiSound('door_slam');
      this.manualCutTear = Math.max(this.manualCutTear, 0.46);
      this.triggerHaptic(55);
      this.playerPos.x = entryX;
      this.playerPos.z = entryZ;
      this.yaw = 0;
      this.pitch = 0;
      this.camera.position.x = entryX;
      this.camera.position.z = entryZ;
      this.syncPart2AInpatientState(zone, true);
      if (nextStage === 4) {
        this.audio.playSpatialCue(
          'surgeon_door_open',
          { x: -10.6 + CORRIDOR_3_OFFSET_X, y: 1.4, z: -40.25 },
          0.78
        );
      }
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (action === 'blocked_missing_note') {
      this.loopTeleportCooldown = 0.65;
      const entryX = getCorridorCenterX(this.inCorridorLoop, this.loopStage) + localDx;
      this.audio.playUiSound('door_rattle');
      this.manualCutTear = Math.max(this.manualCutTear, 0.28);
      this.triggerHaptic(35);
      this.playerPos.x = entryX;
      this.playerPos.z = entryZ;
      this.yaw = 0;
      this.pitch = 0;
      this.camera.position.x = entryX;
      this.camera.position.z = entryZ;
      this.showWhisper(getCorridorLoopMissingNoteHint(this.loopStage), 3.6);
      this.syncPart2AInpatientState(zone, true);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (action === 'blocked_need_room12_key') {
      this.audio.playUiSound('door_rattle');
      this.triggerNoiseSpike(74, door.worldPos);
      this.triggerHaptic(40);
      this.showWhisper('Find the Suites Master Keycard in Room 12 first.', 3.6);
      this.emitHud();
      return;
    }

    // action === 'open_bathroom'
    const farBlocker = zone.farCorridorDoorBlockers?.[door.id];
    if (farBlocker) {
      farBlocker.active = false;
    }
    door.locked = false;
    door.permanentlyLocked = false;
    door.isOpen = !door.isOpen;
    const swingDir = door.swingDir ?? 1;
    door.targetAngle = door.isOpen ? 1.54 * swingDir : 0;
    door.collider.active = false;
    door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
    this.audio.playUiSound('click');
    this.saveCheckpoint();
    this.emitHud();
  }

  private completeBathhouseUnloop(zone: BuiltZone): void {
    const c3FarDoor = zone.swingingDoors.find((d) => d.id === CORRIDOR_3_FAR_DOOR_ID);
    const c1FarDoor = zone.swingingDoors.find((d) => d.id === CORRIDOR_LOOP_FAR_DOOR_ID);

    this.inCorridorLoop = false;
    this.loopStage = 0;
    this.corridorEntryLocked = false;
    this.loop4Room12ExitTriggered = false;
    this.loopTeleportCooldown = 0.85;
    this.audio.stopVoice('elizabeth_dont_look', 0.25);
    this.audio.stopVoice('lion_roar', 0.15);
    this.audio.stopSpatialRadio(0.06);
    this.disposeElizabethFlash();
    this.disposeRoom12ElizabethEvent();
    this.disposeRoom8OldManEvent();
    this.disposeCorridor3SurgeonEvent();
    this.disposeLoop4ExitEvent();
    this.audio.setAmbientSilenced(false, 1.4);

    // Shift seamlessly into the identical local spot inside Corridor 1's Ward Bathhouse and Restrooms
    this.playerPos.x -= CORRIDOR_3_OFFSET_X;
    this.camera.position.x -= CORRIDOR_3_OFFSET_X;

    if (c1FarDoor) {
      const c1Blocker = zone.farCorridorDoorBlockers?.[c1FarDoor.id];
      if (c1Blocker) c1Blocker.active = false;
      c1FarDoor.locked = false;
      c1FarDoor.permanentlyLocked = false;
      c1FarDoor.isOpen = true;
      const swingDir = c1FarDoor.swingDir ?? 1;
      const angle = c3FarDoor ? c3FarDoor.currentAngle : 1.54 * swingDir;
      c1FarDoor.currentAngle = angle;
      c1FarDoor.targetAngle = 1.54 * swingDir;
      c1FarDoor.pivot.rotation.y = c1FarDoor.baseRotY + angle;
      if (c1FarDoor.secondPivot && c1FarDoor.secondBaseRotY !== undefined) {
        c1FarDoor.secondPivot.rotation.y = c1FarDoor.secondBaseRotY - angle;
      }
      c1FarDoor.collider.active = false;
      c1FarDoor.interactable.subLabel = 'Close Door';
    }
    if (c3FarDoor) {
      this.snapSwingingDoorClosed(c3FarDoor);
    }

    if (!this.collectedDiaryIds.has(PART2C_IDS.CORRIDOR_LOOP_JOURNAL)) {
      this.collectedDiaryIds.add(PART2C_IDS.CORRIDOR_LOOP_JOURNAL);
      this.notebookUnread = true;
    }
    this.surgeonDirector.resetToSafeDistance(zone, this.playerPos, this.settings.difficulty);
    this.syncPart2AInpatientState(zone, false);
    this.showWhisper(PART2C_TEXT.EXIT_OBJECTIVE, 5.2);
    this.saveCheckpoint();
    this.emitHud();
  }

  private lockCorridorEntryOnFirstCrossing(zone: BuiltZone): void {
    this.corridorEntryLocked = true;
    const entryDoor = zone.swingingDoors.find((d) => d.id === CORRIDOR_LOOP_ENTRY_DOOR_ID);
    if (entryDoor) {
      entryDoor.locked = true;
      entryDoor.permanentlyLocked = true;
      entryDoor.isOpen = false;
      entryDoor.targetAngle = 0;
      entryDoor.collider.active = true;
      entryDoor.interactable.subLabel = 'Locked from the corridor side.';
    }
    this.audio.playUiSound('door_slam');
    this.triggerHaptic(35);
    this.audio.playVoice('lion_roar', {
      volume: 0.18,
      fadeInSec: 0.08,
      worldPos: { x: -12.2, y: 1.75, z: -30.5 },
      refDistance: 6.0,
      maxDistance: 50,
      rolloffFactor: 0.85,
    });
    this.saveCheckpoint();
  }

  private exitCorridorLoopToJunction(zone: BuiltZone): void {
    this.inCorridorLoop = false;
    this.loopStage = 0;
    this.corridorEntryLocked = false;
    this.loop4Room12ExitTriggered = false;
    this.loopTeleportCooldown = 1.0;
    this.audio.stopVoice('elizabeth_dont_look', 0.25);
    this.audio.stopVoice('lion_roar', 0.15);
    this.audio.stopSpatialRadio(0.06);
    this.disposeElizabethFlash();
    this.disposeRoom12ElizabethEvent();
    this.disposeRoom8OldManEvent();
    this.disposeCorridor3SurgeonEvent();
    this.disposeLoop4ExitEvent();
    this.audio.setAmbientSilenced(false, 1.2);
    this.audio.playUiSound('click');
    const c1EntryDoor = zone.swingingDoors.find((d) => d.id === CORRIDOR_LOOP_ENTRY_DOOR_ID);
    if (c1EntryDoor) {
      const swingDir = c1EntryDoor.swingDir ?? -1;
      c1EntryDoor.locked = false;
      c1EntryDoor.permanentlyLocked = false;
      c1EntryDoor.isOpen = true;
      c1EntryDoor.currentAngle = 1.54 * swingDir;
      c1EntryDoor.targetAngle = 1.54 * swingDir;
      c1EntryDoor.pivot.rotation.y = c1EntryDoor.baseRotY + c1EntryDoor.currentAngle;
      if (c1EntryDoor.secondPivot && c1EntryDoor.secondBaseRotY !== undefined) {
        c1EntryDoor.secondPivot.rotation.y = c1EntryDoor.secondBaseRotY - c1EntryDoor.currentAngle;
      }
      c1EntryDoor.collider.active = false;
      c1EntryDoor.interactable.subLabel = 'Close Door';
    }
    this.playerPos.x = PATIENT_WING_JUNCTION_RETURN.x;
    this.playerPos.z = PATIENT_WING_JUNCTION_RETURN.z;
    this.yaw = PATIENT_WING_JUNCTION_RETURN.yaw;
    this.pitch = 0;
    this.camera.position.x = PATIENT_WING_JUNCTION_RETURN.x;
    this.camera.position.z = PATIENT_WING_JUNCTION_RETURN.z;
    this.collectedDiaryIds.add(PART2C_IDS.CORRIDOR_LOOP_JOURNAL);
    this.notebookUnread = true;
    this.surgeonDirector.resetToSafeDistance(zone, this.playerPos, this.settings.difficulty);
    this.syncPart2AInpatientState(zone, false);
    this.showWhisper(PART2C_TEXT.EXIT_OBJECTIVE, 5.2);
    this.saveCheckpoint();
    this.emitHud();
  }

  private loadZone(zoneId: ZoneId, useDefaultSpawn: boolean): void {
    this.audio.stopVoice('elizabeth_dont_look', 0.12);
    this.audio.stopVoice('lion_roar', 0.12);
    this.audio.stopSpatialRadio(0.06);
    this.disposeWard1ElizabethEvent(true);
    this.disposeElizabethFlash();
    this.disposeRoom12ElizabethEvent();
    this.disposeRoom8OldManEvent();
    this.disposeCorridor3SurgeonEvent();
    this.disposeExteriorWindowSurgeonEvent();
    this.disposeLoop4ExitEvent();
    this.camcorderCrashBlackout = 0;
    this.camcorderCrashTimer = 0;
    const keepSilent = shouldSilenceAmbientOnInpatientLoad(
      zoneId,
      this.inCorridorLoop,
      this.hasSuitesKey
    );
    this.audio.setAmbientSilenced(keepSilent, keepSilent ? 0.08 : 0.25);
    this.disposeCustomRuntimeHitBoxes();
    if (this.currentZone) {
      this.scene.remove(this.currentZone.root);
      this.currentZone.dispose();
      this.currentZone = null;
    }
    for (const slot of this.spotPool) {
      slot.assignedFl = null;
      slot.light.castShadow = false;
      slot.light.intensity = 0;
    }
    this.shadowedSpotLights.clear();

    this.zoneId = zoneId;
    const built = buildZoneWorld(
      zoneId,
      this.textures,
      {
        collectedDiaryIds: this.collectedDiaryIds,
        unlockedDoors: this.unlockedDoors,
        solvedPuzzles: this.solvedPuzzles,
        activeLightSwitches: this.activeLightSwitches,
        generatorOn: this.generatorOn || this.directorCheatsActive,
        directorsPass: this.directorCheatsActive,
        hasCrucifix: this.hasCrucifix,
        openedCupboards: this.openedCupboards,
        firstFloorPowerCut: this.firstFloorPowerCut,
        inventoryKeys: this.inventoryKeys,
        collectedPickups: this.collectedPickups,
      },
      this.isSoftwareGl
    );
    if (zoneId === 'first_floor') {
      this.applyPart1BFirstFloorBindings(built);
    } else if (zoneId === 'ward_01') {
      this.applyPart1CWard1Bindings(built);
    } else if (zoneId === 'inpatient_wing') {
      this.applyPart2AInpatientBindings(built);
    }
    this.currentZone = built;
    this.scene.add(built.root);

    this.zoneBaseAmbient = built.ambientIntensity;
    this.ambientLight.intensity = built.ambientIntensity;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = built.fogDensity;
      this.scene.fog.color.setHex(zoneId === 'mortuary' ? 0x04070a : 0x010202);
    }

    this.exitHideLocker(true);
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.wasUnderCrawlCover = false;
    this.hideSpotCompromised = false;
    this.lockerSlitsBlend = 0;

    if (useDefaultSpawn) {
      this.playerPos.copy(built.spawnPos);
      this.yaw = built.spawnYaw;
      this.pitch = 0;
    }

    this.syncCurrentZoneState();
    if (this.isPlaying) {
      if (this.directorCheatsActive) {
        this.surgeonDirector.preload();
      }
      this.surgeonDirector.onZoneLoaded(built, this.scene, this.playerPos, this.settings.difficulty);
    } else {
      this.surgeonDirector.detachFromScene();
    }
    this.hauntPhase = this.surgeonDirector.getHauntPhase();
    this.hauntWarningText = this.surgeonDirector.getWarningText();
    this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
    this.lastSurgeonOnCeiling = this.surgeonDirector.isOnCeilingNow();
    this.hoveredInteractable = null;
    this.needsPausedRender = true;
  }

  private saveCheckpoint(): void {
    if (!this.isPlaying || this.playerHits >= this.maxPlayerHits) return;
    const data: SaveData = {
      zone: this.zoneId,
      playerPos: [this.playerPos.x, this.playerPos.y, this.playerPos.z],
      yaw: this.yaw,
      pitch: this.pitch,
      returnPos: [this.firstFloorReturnPos.x, this.firstFloorReturnPos.y, this.firstFloorReturnPos.z],
      returnYaw: this.firstFloorReturnYaw,
      battery: Math.round(this.battery),
      spareCells: this.spareCells,
      elapsedTapeSeconds: Math.floor(this.elapsedTapeSeconds),
      flashlightOn: this.flashlightOn,
      heavyTorchOn: this.heavyTorchOn,
      nightVisionOn: this.nightVisionOn,
      collectedDiaryIds: Array.from(this.collectedDiaryIds),
      unlockedDoors: Array.from(this.unlockedDoors),
      solvedPuzzles: Array.from(this.solvedPuzzles),
      inventoryKeys: Array.from(this.inventoryKeys),
      collectedPickups: Array.from(this.collectedPickups),
      sequence1Flags: Array.from(this.sequence1Flags),
      sequence1Completed: this.sequence1Completed,
      visitedChapters: Array.from(this.visitedChapters),
      breakerState: [...this.breakerState] as [boolean, boolean, boolean],
      activeLightSwitches: Array.from(this.activeLightSwitches),
      generatorOn: this.generatorOn,
      directorsPass: this.directorsPass,
      directorCheatsActive: this.directorCheatsActive,
      difficulty: this.settings.difficulty,
      hasCrucifix: this.hasCrucifix,
      crucifixHeld: this.crucifixHeld,
      openedCupboards: Array.from(this.openedCupboards),
      surgeonHuntUnlocked: this.surgeonHuntUnlocked,
      firstFloorPowerCut: this.firstFloorPowerCut,
      hideSpotUses: Object.fromEntries(this.hideSpotUses.entries()),
      generatorCranks: this.generatorCranks,
      inCorridorLoop: this.inCorridorLoop,
      loopStage: this.loopStage,
      corridorEntryLocked: this.corridorEntryLocked,
      loop4FarDoorExitedOnce: this.loop4FarDoorExitedOnce,
      hasSuitesKey: this.hasSuitesKey,
      hasChapelCrucifix: this.hasChapelCrucifix,
      loop2ElizabethWindowDone: this.loop2ElizabethWindowDone,
      loop2Room8RadioDone: this.loop2Room8RadioDone,
      loop3SurgeonCrawlDone: this.loop3SurgeonCrawlDone,
      loop2WindowPeekDone: this.loop2WindowPeekDone,
      loop3WindowPeekDone: this.loop3WindowPeekDone,
    };
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota issues
    }
  }

  private showWhisper(text: string, duration = 4.4): void {
    this.activeWhisper = text;
    this.activeWhisperTimer = duration;
    this.emitHud();
  }

  public onPaperInspectClosed(entryId: string): void {
    if (!this.isPlaying) return;
    if (entryId === SEQ1_NOTE_IDS.WARD1_SLIP && !this.sequence1Flags.has('ward1_scare_played')) {
      this.sequence1Flags.add('ward1_scare_played');
      this.audio.playSpatialCue('surgeon_door_check', { x: -12.5, y: 1.4, z: 0 }, 0.85);
      this.manualCutTear = Math.max(this.manualCutTear, 0.16);
      this.showWhisper(
        'Metal rattles sharply inside the Ward 01 washroom — Utility Key is in Ward 02! Check Dr. Mercer’s Office (Room 115).',
        5.2
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }
    if (entryId === PART2A_IDS.SUITES_LOCK_NOTE) {
      this.notebookUnread = true;
      this.showWhisper(PART2A_TEXT.SUITES_BLAKE_VO, 7.2);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }
    if (entryId === PART2D_IDS.SUITE4_LOG_NOTE) {
      this.notebookUnread = true;
      this.showWhisper(PART2D_TEXT.SUITE4_BLAKE_VO, 7.8);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }
    const entryObj = findDiaryEntry(entryId);
    if (entryObj) {
      this.notebookUnread = true;
      this.showWhisper(`Added to Notebook: ${entryObj.title}`, 4.4);
      this.saveCheckpoint();
    }
    this.emitHud();
  }

  private interactWith(item: WorldInteractable): void {
    if (item.collected) return;

    if (item.kind === 'note' || item.kind === 'diary_item') {
      const entryId = item.targetId || item.id;
      this.collectedDiaryIds.add(entryId);
      item.collected = true;
      item.mesh.visible = false;
      item.hitBox.layers.disableAll();
      this.audio.playUiSound('page_turn');
      this.triggerHaptic(15);
      this.notebookUnread = true;
      if (
        this.zoneId === 'inpatient_wing' &&
        this.inCorridorLoop &&
        (entryId === PART2B_IDS.ADMISSION_NOTE ||
          entryId === PART2B_IDS.TRANSFER_NOTE ||
          entryId === PART2B_IDS.ALVARO_NOTE)
      ) {
        this.audio.playSpatialCue(
          'surgeon_door_check',
          {
            x: getCorridorCenterX(true, this.loopStage),
            y: 1.4,
            z: -42.5,
          },
          0.62
        );
      }
      const entryObj = findDiaryEntry(entryId);
      const addedToast = entryObj
        ? `Added to Notebook: ${entryObj.title}`
        : `Added to Notebook: ${item.label}`;
      this.showWhisper(addedToast, 4.4);

      if (PAPER_INSPECT_SPECS[entryId]) {
        this.setPaused(true);
        this.callbacks.onOpenModal({
          type: 'paper_inspect',
          entryId,
        });
        this.saveCheckpoint();
        this.emitHud();
        return;
      }

      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'diary',
        initialEntryId: entryId,
        initialTab: entryObj?.category,
      });
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'key_pickup') {
      const keyId = item.targetId || item.id;
      if (
        item.id === 'pickup_ward02_key' &&
        !this.collectedDiaryIds.has(LOUNGE_SURGEON_ENTRY_ID) &&
        !this.directorCheatsActive
      ) {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'The Pantry Keybox latch is jammed — inspect Dr. Mercer’s Surgical Directive on the lounge table first.',
          4.8
        );
        return;
      }
      item.collected = true;
      item.mesh.visible = false;
      item.hitBox.layers.disableAll();
      this.collectedPickups.add(item.id);
      this.inventoryKeys.add(keyId);
      if (keyId === SEQ1_KEY_IDS.LOUNGE_117) {
        this.collectedDiaryIds.add('item_lounge_key');
      } else if (keyId === SEQ1_KEY_IDS.WARD_02) {
        this.collectedDiaryIds.add('item_ward02_key');
      } else if (keyId === SEQ1_KEY_IDS.WARD_01) {
        this.collectedDiaryIds.add('item_ward01_key');
      } else if (keyId === PART2A_IDS.SUITES_KEY_ITEM) {
        this.hasSuitesKey = true;
        this.collectedDiaryIds.add(PART2A_IDS.SUITES_KEY_ITEM);
        this.loop4Room12ExitTriggered = false;
      }
      this.syncCurrentZoneState();
      this.notebookUnread = true;
      this.audio.playUiSound('unlock');
      this.triggerHaptic(22);
      const triggerWard1Elizabeth =
        keyId === SEQ1_KEY_IDS.LOUNGE_117 &&
        this.zoneId === 'ward_01' &&
        !this.sequence1Flags.has('ward1_elizabeth_triggered');
      if (keyId === PART2A_IDS.SUITES_KEY_ITEM) {
        this.showWhisper('Suites Master Keycard acquired. Head back out into the corridor.', 4.6);
      } else if (triggerWard1Elizabeth) {
        this.triggerWard1ElizabethSequence();
      } else {
        this.showWhisper(`Acquired ${item.label} — logged in Notebook.`, 4.8);
      }
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'battery_pickup') {
      if (item.id === 'battery_ward1_under_bed' && !this.isCrouching) {
        this.audio.playUiSound('locked');
        this.triggerHaptic(14);
        this.showWhisper('Crouch to reach under the bedframe.', 3.2);
        return;
      }
      const pickupKey = item.targetId || item.id;
      for (const candidate of this.currentZone?.interactables ?? []) {
        if (candidate.kind === 'battery_pickup' && (candidate.targetId || candidate.id) === pickupKey) {
          candidate.collected = true;
          candidate.mesh.visible = false;
          candidate.hitBox.layers.disableAll();
        }
      }
      item.collected = true;
      item.mesh.visible = false;
      item.hitBox.layers.disableAll();
      this.collectedPickups.add(pickupKey);
      this.spareCells += 1;
      this.audio.playUiSound('battery_load');
      this.triggerHaptic(18);
      this.showWhisper(`Picked up Spare NiCd Battery Cell (+1 · Total ${this.spareCells}).`, 3.6);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'lounge_locker') {
      this.audio.playUiSound('locker_creak');
      this.triggerNoiseSpike(78, item.hitBox.position);
      this.triggerHaptic(20);
      if (item.id === 'lounge_locker_4') {
        const l4 = this.currentZone?.loungeLocker4;
        if (l4 && !l4.isOpen) {
          l4.isOpen = true;
          l4.targetAngle = 1.85;
        }
        if (!this.collectedPickups.has('pickup_lounge_utility_key')) {
          this.collectedPickups.add('pickup_lounge_utility_key');
          this.collectedDiaryIds.add(PART1D_NOTE_IDS.UTILITY_KEY_ITEM);
          this.inventoryKeys.add('key_utility_plant');
          this.inventoryKeys.add(PART1D_NOTE_IDS.UTILITY_KEY_ITEM);
          this.openedCupboards.add(item.id);
          item.subLabel = 'Already Searched';
          this.notebookUnread = true;
          if (l4) {
            l4.isOpen = true;
            l4.targetAngle = 1.85;
            l4.keyMesh.visible = false;
          }
          this.syncCurrentZoneState();
          this.audio.playUiSound('unlock');
          this.audio.playSpatialCue('sofa_thud', { x: -3.26, y: 0.45, z: -14.85 }, 0.88);
          if (this.currentZone && this.currentZone.zoneId === 'first_floor' && !this.surgeonHuntUnlocked) {
            this.loungeEncounterPhase = 'awaiting_turn';
            this.loungeSofaSpawned = true;
            this.loungeWakeOrigin.set(this.playerPos.x, this.playerPos.z);
            this.loungeBlackoutElapsed = 0;
            this.surgeonDirector.startLoungeSofaSequence(
              this.currentZone,
              this.scene,
              -3.26,
              -14.85,
              Math.PI / 2
            );
            this.hauntPhase = this.surgeonDirector.getHauntPhase();
            try {
              this.renderer.compile(this.scene, this.camera);
            } catch {
              // ignore compile errors on restricted WebGL contexts
            }
          }
          this.openMajorTip({
            stepLabel: 'TIP — STAYING HIDDEN',
            title: 'Tap Flashlight OFF & Use Night Vision',
            detail: PART1D_STEALTH_TIP,
          });
          this.saveCheckpoint();
          this.emitHud();
        } else {
          this.showWhisper('Locker #4 is empty — you already retrieved the Utility Plant key.', 3.2);
        }
        return;
      }

      this.openedCupboards.add(item.id);
      item.subLabel = 'Empty';
      this.showWhisper(`${item.label} is empty—only rusted hangers and dust.`, 3.2);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'generator') {
      if (this.generatorOn || this.directorCheatsActive) {
        this.audio.playUiSound('click');
        this.showWhisper('Auxiliary Diesel Generator is already running (building power unstable).');
        return;
      }
      if (this.elapsed - this.lastCrankCompleteTime < 0.85) {
        return;
      }
      this.showWhisper(`Hold Interact to crank diesel starter (${this.generatorCranks}/3).`, 3.2);
      this.emitHud();
      return;
    }

    if (item.kind === 'light_switch') {
      const sw = this.currentZone?.lightSwitches.find((s) => s.id === item.id);
      if (!sw) return;
      if (sw.requiresGenerator && !this.generatorOn && !this.directorCheatsActive) {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'Building power is out — start the Auxiliary Diesel Generator in the East Utility Alcove.'
        );
        return;
      }
      if (
        sw.requiresBreakerId &&
        !this.solvedPuzzles.has(sw.requiresBreakerId) &&
        !this.directorCheatsActive
      ) {
        this.audio.playUiSound('locked');
        this.showWhisper('No power — install 30A Fuse & energize Service Spine Breaker Cabinet.');
        return;
      }
      sw.isOn = !sw.isOn;
      if (sw.isOn) {
        this.activeLightSwitches.add(sw.circuitId);
        this.manuallyOffCircuits.delete(sw.circuitId);
      } else {
        this.activeLightSwitches.delete(sw.circuitId);
        this.manuallyOffCircuits.add(sw.circuitId);
      }
      sw.leverPivot.rotation.x = sw.isOn ? 0.55 : -0.55;
      sw.indicatorMat.color.setHex(sw.isOn ? 0xf5ecd5 : 0x3b2220);
      sw.interactable.subLabel = sw.isOn ? 'Turn Lights OFF' : 'Turn Lights ON';
      if (this.currentZone) {
        for (const fl of this.currentZone.flickerLights) {
          if (fl.circuitId === sw.circuitId && !fl.permanentlyDead) {
            fl.active = sw.isOn;
            fl.cutoutTimer = 0;
            fl.sputterTimer = 0;
            if (sw.isOn && fl.flickerMode === 'fluorescent') {
              fl.restrikeTimer = 0.25 + Math.random() * 0.55;
            } else {
              fl.restrikeTimer = 0;
            }
          }
        }
      }
      this.audio.playUiSound('breaker_flip');
      this.showWhisper(`${sw.interactable.label}: ${sw.isOn ? 'ON' : 'OFF'}.`);
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'swing_door') {
      const door = this.currentZone?.swingingDoors.find((d) => d.id === item.id);
      if (!door) return;
      this.handleSwingingDoor(door);
      return;
    }

    if (item.kind === 'cell_gate') {
      const doorId = item.targetId || item.id;
      const door = this.currentZone?.slidingDoors.find((d) => d.id === doorId);
      if (!door) return;
      door.isOpen = !door.isOpen;
      door.targetSlide = door.isOpen ? door.slideDist : 0;
      door.collider.active = !door.isOpen;
      door.interactable.subLabel = door.isOpen ? 'Slide Cell Gate Close' : 'Slide Cell Gate Open';
      this.audio.playUiSound(door.isOpen ? 'unlock' : 'click');
      this.showWhisper(`${door.interactable.label} ${door.isOpen ? 'slides open' : 'locks shut'}.`);
      this.emitHud();
      return;
    }

    if (item.kind === 'elevator_door') {
      const doorId = item.targetId || item.id;
      const door = this.currentZone?.slidingDoors.find((d) => d.id === doorId);
      if (!door) return;
      door.isOpen = !door.isOpen;
      door.targetSlide = door.isOpen ? door.slideDist : 0;
      door.collider.active = !door.isOpen;
      const isServiceGate = doorId.startsWith('sliding_service_elevator');
      door.interactable.subLabel = door.isOpen
        ? isServiceGate
          ? 'Close Freight Gates'
          : 'Close Elevator Doors'
        : isServiceGate
          ? 'Open Freight Gates'
          : 'Open Elevator Doors';
      this.audio.playUiSound(door.isOpen ? 'elevator_gate' : 'click');
      if (door.isOpen) {
        if (doorId === 'sliding_service_elevator_b1e') {
          this.showWhisper('Freight elevator gates rattle open into Sub-Level B1-East.');
        } else if (doorId === 'sliding_service_elevator_2f') {
          this.showWhisper('Freight elevator gates rattle open into Floor 2F Freight & Supply Staging Bay (Room 202).');
        } else if (doorId === 'sliding_service_elevator_3f') {
          this.showWhisper('Freight elevator gates rattle open into Floor 3F Penthouse Service Hall.');
        } else if (doorId === 'sliding_service_elevator_1f') {
          this.showWhisper('Staff Freight Elevator gates open — multi-floor hoist (B1-E · 1F · 2F · 3F) ready.');
        } else if (this.zoneId === 'third_floor') {
          this.showWhisper('Brass elevator doors glide open into the Floor 3F Crimson Rotunda.');
        } else if (this.zoneId === 'second_floor') {
          this.showWhisper('Elevator doors slide open into Floor 2X Lobby.');
        } else {
          this.showWhisper('Patient Elevator doors open — Floors 1F, 2F & 3F hoist ready.');
        }
      }
      this.emitHud();
      return;
    }

    if (item.kind === 'elevator_panel') {
      if (this.elevatorRide || this.zoneTransition) return;
      if (!this.generatorOn && !this.directorCheatsActive) {
        this.audio.playUiSound('locked');
        this.showWhisper('Elevator carriage unpowered — restore the East Utility Plant power first.');
        return;
      }

      const isService =
        item.id.startsWith('service_elev_panel') ||
        this.zoneId === 'basement_service' ||
        this.zoneId === 'forensic_wing';

      this.audio.playUiSound('click');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'elevator',
        elevatorKind: isService ? 'freight' : 'patient',
        currentZone: this.zoneId,
      });
      return;
    }

    if (item.kind === 'keypad') {
      this.triggerNoiseSpike(74, item.mesh.position);
      if (item.id === 'keypad_ward1' || item.targetId === 'keypad_ward1') {
        if (
          this.solvedPuzzles.has('keypad_ward1') ||
          this.unlockedDoors.has('door_ward1_enter') ||
          this.directorCheatsActive
        ) {
          this.audio.playUiSound('click');
          this.showWhisper('Ward 1 Security Keypad (1948) is already unlocked.');
          return;
        }
        this.audio.playUiSound('click');
        this.setPaused(true);
        this.callbacks.onOpenModal({
          type: 'keypad',
          puzzleId: 'keypad_ward1',
          label: 'Ward 1 Security Keypad',
          expectedCode: WARD1_KEYPAD_CODE,
          hint: "4-digit split code: Security Room + Nurse's Station ledger",
        });
        return;
      }
      if (item.id === 'keypad_security_safe' || item.targetId === 'keypad_security_safe') {
        if (this.solvedPuzzles.has('keypad_security_safe') || this.directorCheatsActive) {
          this.audio.playUiSound('click');
          this.showWhisper('Security Key Safe (3814) is unlocked — Ward 01 Male Brass Key claimed.');
          return;
        }
        this.audio.playUiSound('click');
        this.setPaused(true);
        this.callbacks.onOpenModal({
          type: 'keypad',
          puzzleId: 'keypad_security_safe',
          label: 'Security Key Safe (Room 103)',
          expectedCode: SECURITY_SAFE_CODE,
          hint: '4 digits split across ER Intake (ER-105) and Blood & X-Ray Lab (Room 111)',
        });
        return;
      }
      this.audio.playUiSound('click');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'keypad',
        puzzleId: 'keypad_autopsy',
        label: '2F Surgery OR-1 Keypad',
        expectedCode: '4812',
        hint: '4-digit code (2F Surgery Suite access)',
      });
      return;
    }

    if (item.kind === 'breaker') {
      this.triggerNoiseSpike(76, item.mesh.position);
      this.audio.playUiSound('click');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'breaker',
        puzzleId: 'service_breaker',
        title: 'Rear Doctor Foyer Breaker Cabinet',
        description:
          'Toggle the three main relay breakers (I UP · II DN · III UP) to energize the Diagnostic & Forensic lighting circuits.',
        solution: [true, false, true],
        energizedLabel: 'Main Relay: ENERGIZED',
        offlineLabel: 'Main Relay: STANDBY',
      });
      return;
    }

    if (item.kind === 'fuse_box') {
      if (item.id === 'basement_fuse_box') {
        if (this.solvedPuzzles.has('basement_fuse_box') || this.directorCheatsActive) {
          this.audio.playUiSound('click');
          this.showWhisper('20A Boiler Circuit energized — Boiler Plant & Sub-Level Lab lit.');
          return;
        }
        this.solvedPuzzles.add('basement_fuse_box');
        this.activeLightSwitches.add('circuit_basement_boiler');
        this.manuallyOffCircuits.delete('circuit_basement_boiler');
        if (this.currentZone) {
          for (const fl of this.currentZone.flickerLights) {
            if (fl.circuitId === 'circuit_basement_boiler' && !fl.permanentlyDead) {
              fl.active = true;
              fl.cutoutTimer = 0;
              if (fl.flickerMode === 'fluorescent') {
                fl.restrikeTimer = 0.25 + Math.random() * 0.55;
              }
            }
          }
        }
        this.audio.playUiSound('unlock');
        this.syncCurrentZoneState();
        this.showWhisper('20A Boiler Circuit energized — Boiler Plant & Sub-Level Lab lights restored.');
        this.saveCheckpoint();
        this.emitHud();
      }
      return;
    }

    if (item.kind === 'lore_inspect') {
      if (item.id === 'inspect_reception_payphone' || item.id === 'inspect_reception_payphone_west') {
        this.audio.playUiSound('static_pulse');
        this.triggerHaptic(15);
        this.showWhisper('A brief static pulse hisses in the earpiece, then the line clicks dead.', 3.8);
        return;
      }

      if (item.id === 'inspect_nurses_rotary_phone') {
        this.audio.playUiSound('phone_latin_whisper');
        this.triggerHaptic(15);
        this.showWhisper('"Non discedam..." — a muffled Latin whisper leaks through the handset, then dead air.', 4.4);
        return;
      }

      if (item.id === 'inspect_boiler_wall') {
        this.audio.playSpatialCue('brick_scrape', { x: -15.5, y: 1.3, z: 0 }, 0.75);
        this.showWhisper('Uneven 1978 masonry sealing the western boiler recess.');
        return;
      }

      if (item.id === 'inspect_er_ambulance_door') {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'The exterior ER ambulance doors are chained and welded shut from inside — no exit out to the street.',
          4.8
        );
        return;
      }

      if (item.id === 'inspect_ash_pit') {
        this.audio.playSpatialCue('brick_scrape', { x: -54.2, y: 0.72, z: 4.78 }, 0.65);
        this.showWhisper('Bolted incinerator grate & soot-stained drainage pit.');
        return;
      }

      if (item.id === 'inspect_3f_roof_hatch') {
        this.audio.playUiSound('locked');
        this.showWhisper(
          'The heavy steel rooftop bulkhead hatch is padlocked from the exterior per wind-load orders.',
          4.8
        );
        return;
      }

      if (item.id.startsWith('inspect_aquarium_')) {
        const powered = this.generatorOn || this.directorCheatsActive;
        if (powered) {
          this.audio.playUiSound('click');
          this.showWhisper(
            'Aeration pumps and reef lamps are running — oxygen bubbles stream smoothly through the coral display.',
            4.8
          );
        } else {
          this.audio.playUiSound('locked');
          this.showWhisper(
            'Dark, stagnant saltwater tank with dormant airstones — restore the 1F backup generator to power its lights and oxygen pump.',
            5.0
          );
        }
        return;
      }
    }

    if (item.kind === 'crucifix_pickup') {
      item.collected = true;
      item.mesh.visible = false;
      item.hitBox.layers.disableAll();
      this.hasCrucifix = true;
      this.crucifixHeld = true;
      this.crucifixCooldown = 0;
      this.audio.playUiSound('crucifix_ward');
      this.triggerHaptic(30);
      this.showWhisper(
        'Taken Blessed Crucifix! Tap Cross to toggle hold and Cast to ward away demons.',
        5.2
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'cupboard') {
      const cupboard = this.currentZone?.cupboards.find((c) => c.id === item.id);
      if (!cupboard) return;
      cupboard.isOpen = !cupboard.isOpen;
      cupboard.targetAngle = cupboard.isOpen ? 1.82 : 0;
      cupboard.interactable.subLabel = cupboard.isOpen ? 'Close Cupboard' : 'Open Cupboard';
      if (cupboard.isOpen) {
        this.openedCupboards.add(cupboard.id);
      } else {
        this.openedCupboards.delete(cupboard.id);
      }
      this.audio.playUiSound('click');
      this.showWhisper(
        cupboard.isOpen
          ? 'Opened Sacristy Oak Cupboard — brass chalice, prayer registers, and vestments stored inside.'
          : 'Closed Sacristy Oak Cupboard.',
        3.2
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    if (item.kind === 'hide_locker') {
      if (this.activeHideLocker) {
        this.exitHideLocker();
        return;
      }
      const locker = this.currentZone?.hideLockers.find((l) => l.id === item.id);
      if (locker) {
        this.enterHideLocker(locker);
      }
      return;
    }

    if (item.kind === 'radio_toggle') {
      if (this.currentZone) {
        this.triggerRoom8RadioJumpscare(item, this.currentZone);
      }
      return;
    }

    if (item.kind === 'door') {
      this.handleExitPortal(item);
    }
  }

  private handleSwingingDoor(door: SwingingDoor): void {
    if (this.zoneId === 'inpatient_wing' && isCorridorFarDoorId(door.id)) {
      this.handleFarCorridorDoorInteraction(door);
      return;
    }

    const patientDoorInfo =
      this.zoneId === 'inpatient_wing' ? parsePatientRoomDoorInfo(door.id) : null;
    const activeCorridorIdx = getCorridorIndexForStage(this.inCorridorLoop, this.loopStage);
    if (
      patientDoorInfo !== null &&
      !this.directorCheatsActive &&
      (!this.inCorridorLoop ||
        patientDoorInfo.corridor !== activeCorridorIdx ||
        !isPatientRoomOpenForLoopStage(patientDoorInfo.roomNumber, this.loopStage))
    ) {
      this.audio.playUiSound('door_rattle');
      this.triggerNoiseSpike(78, door.worldPos);
      this.triggerHaptic([24, 18, 24]);
      this.showWhisper('Locked.', 2.8);
      this.emitHud();
      return;
    }

    if (door.permanentlyLocked) {
      this.audio.playUiSound(isCorridorEntryDoorId(door.id) ? 'door_rattle' : 'locked');
      this.triggerNoiseSpike(78, door.worldPos);
      this.triggerHaptic([20, 15, 20]);
      this.showWhisper(
        door.interactable.subLabel || 'Permanently sealed with padlocked iron bars — no key exists.'
      );
      return;
    }

    if (door.locked && !this.unlockedDoors.has(door.id) && !this.directorCheatsActive) {
      const req = door.requiredItem;
      const hasRequiredKey =
        door.id === SUITES_MAIN_DOOR_ID || req === PART2A_IDS.SUITES_KEY_ITEM
          ? canUnlockSuitesDoor(
              this.hasSuitesKey,
              this.inventoryKeys,
              this.directorCheatsActive,
              PART2A_IDS.SUITES_KEY_ITEM
            )
          : Boolean(req && this.inventoryKeys.has(req));
      if (hasRequiredKey) {
        door.locked = false;
        this.unlockedDoors.add(door.id);
        door.interactable.label = door.interactable.label.replace(' [Locked]', '');
        if (door.id === SUITES_MAIN_DOOR_ID) {
          this.audio.playUiSound('unlock');
          this.audio.playSpatialCue(
            'surgeon_door_check',
            { x: door.worldPos.x, y: 1.4, z: door.worldPos.z },
            0.78
          );
          this.triggerNoiseSpike(74, door.worldPos);
          this.triggerHaptic([40, 25, 65]);
          this.showWhisper('Magnetic bolt releases — Suites 1–4 unlocked.', 4.0);
        } else {
          this.audio.playUiSound('unlock');
          this.triggerHaptic(24);
          this.showWhisper(`Unlocked ${door.interactable.label}.`, 3.4);
        }
      } else {
        if (door.id === SUITES_MAIN_DOOR_ID || req === PART2A_IDS.SUITES_KEY_ITEM) {
          this.audio.playUiSound('door_rattle');
          this.triggerNoiseSpike(82, door.worldPos);
          this.triggerHaptic([35, 25, 35, 25, 35]);
          this.sequence1Flags.add('part2a_tried_suites_door');
          this.cutBanner = PART2A_TEXT.SUITES_LOCKED_HUD;
          this.cutBannerTimer = 3.0;
          this.showWhisper(PART2A_TEXT.SUITES_LOCKED_HUD, 4.4);
          this.saveCheckpoint();
        } else if (req === 'key_utility_plant' || door.id === 'swing_east_service_door') {
          this.audio.playUiSound('door_rattle');
          this.triggerNoiseSpike(82, door.worldPos);
          this.triggerHaptic([35, 25, 35, 25, 35]);
          this.sequence1Flags.add('tried_utility');
          this.cutBanner = 'LOCKED — Auxiliary Key Required.';
          this.cutBannerTimer = 3.0;
          this.showWhisper(
            'Locked tight. Somebody had to keep a spare down here... check Reception.',
            5.2
          );
          this.saveCheckpoint();
        } else if (req === SEQ1_KEY_IDS.LOUNGE_117 || door.id === 'swing_doctors_lounge') {
          this.audio.playUiSound('door_rattle');
          this.triggerNoiseSpike(78, door.worldPos);
          this.triggerHaptic([24, 18, 24]);
          this.showWhisper(
            this.collectedDiaryIds.has(PART1B_NOTE_IDS.LOUNGE_KEY)
              ? "Locked — Retrieve the Doctor's Lounge key from the back desk inside Ward 1."
              : "Locked — Read the note taped just to the right of the Doctor's Lounge door.",
            4.8
          );
        } else {
          this.audio.playUiSound('locked');
          this.triggerNoiseSpike(78, door.worldPos);
          this.triggerHaptic([22, 18, 22]);
          this.showWhisper(door.interactable.subLabel || 'This door is locked.', 4.0);
        }
        this.emitHud();
        return;
      }
    } else if (door.locked) {
      door.locked = false;
      this.unlockedDoors.add(door.id);
      door.interactable.label = door.interactable.label.replace(' [Locked]', '');
    }

    door.isOpen = !door.isOpen;
    const swingDir = door.swingDir ?? 1;
    door.targetAngle = door.isOpen ? 1.54 * swingDir : 0;
    door.collider.active = false;
    door.interactable.subLabel = door.isOpen ? 'Close Door' : 'Open Door';
    this.audio.playUiSound('click');
    this.saveCheckpoint();
    this.emitHud();
  }

  public selectElevatorDestination(elevatorKind: 'patient' | 'freight', targetZone: ZoneId): void {
    this.isPaused = false;
    if (targetZone === this.zoneId || this.elevatorRide || this.zoneTransition) {
      this.requestPointerLock();
      this.emitHud();
      return;
    }

    const patientStops: Partial<
      Record<
        ZoneId,
        {
          pos: [number, number, number];
          yaw: number;
          doorId: string;
          banner: string;
          whisper: string;
          label: string;
          triggerChapter: boolean;
        }
      >
    > = {
      first_floor: {
        pos: [15.6, 1.65, 7.1],
        yaw: Math.PI / 2,
        doorId: 'sliding_elevator_door',
        banner: 'GRAND LOBBY // STRETCHER ELEVATOR VESTIBULE',
        whisper: 'Returned to Floor 1F Grand Lobby Elevator.',
        label: 'Floor 1F Grand Lobby',
        triggerChapter: false,
      },
      second_floor: {
        pos: [7.4, 1.65, 8.3],
        yaw: Math.PI / 2,
        doorId: 'sliding_elevator_door_2f',
        banner: 'FLOOR 2X // MENTAL WARDS, PSYCHIATRY & ADMIN',
        whisper: 'Arrived at Floor 2X — Mental Wards, Psychiatry & Admin.',
        label: 'Floor 2F (Mental Wards & Admin)',
        triggerChapter: true,
      },
      third_floor: {
        pos: [7.4, 1.65, 8.3],
        yaw: Math.PI / 2,
        doorId: 'sliding_elevator_door_3f',
        banner: 'FLOOR 3F // EXECUTIVE PENTHOUSE, LIBRARY & MACHINE ROOM',
        whisper: 'Arrived at Floor 3F — Executive Penthouse, Quarters & Auditorium.',
        label: 'Floor 3F (Executive Penthouse)',
        triggerChapter: true,
      },
    };

    const freightStops: Partial<
      Record<
        ZoneId,
        {
          pos: [number, number, number];
          yaw: number;
          doorId: string;
          banner: string;
          whisper: string;
          label: string;
          triggerChapter: boolean;
        }
      >
    > = {
      basement_service: {
        pos: [20.9, 1.65, 6.4],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_b1e',
        banner: 'SUB-LEVEL B1-EAST // SUPPLY, ARCHIVES & FREIGHT ANNEX',
        whisper: 'Arrived at Sub-Level B1-East — isolated from the Boiler Plant.',
        label: 'Sub-Level B1-East (Supply & Post-Mortem)',
        triggerChapter: true,
      },
      forensic_wing: {
        pos: [10.4, 1.65, -1.8],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_1f',
        banner: 'FORENSIC WING & DOCTORS LOUNGE // AIRLOCK FREIGHT LIFT',
        whisper: 'Arrived at Floor 1F Forensic Wing and Doctors Lounge Airlock.',
        label: 'Floor 1F (Forensic & Lounge)',
        triggerChapter: false,
      },
      second_floor: {
        pos: [10.9, 1.65, -11.1],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_2f',
        banner: 'FLOOR 2X // FREIGHT & SUPPLY STAGING BAY',
        whisper: 'Arrived at Floor 2F Central Freight & Supply Staging Bay (Room 202).',
        label: 'Floor 2F (Freight Bay 202)',
        triggerChapter: true,
      },
      third_floor: {
        pos: [10.9, 1.65, -11.1],
        yaw: Math.PI / 2,
        doorId: 'sliding_service_elevator_3f',
        banner: 'FLOOR 3F // PENTHOUSE SERVICE & MACHINE ROOM',
        whisper: 'Arrived at Floor 3F Freight Service Hall & Machine Room.',
        label: 'Floor 3F (Penthouse Service)',
        triggerChapter: true,
      },
    };

    const table = elevatorKind === 'freight' ? freightStops : patientStops;
    const src = table[this.zoneId];
    const dest = table[targetZone];
    if (!dest) {
      this.requestPointerLock();
      this.emitHud();
      return;
    }

    if (src) {
      const srcDoor = this.currentZone?.slidingDoors.find((d) => d.id === src.doorId);
      if (srcDoor && srcDoor.isOpen) {
        srcDoor.isOpen = false;
        srcDoor.targetSlide = 0;
        srcDoor.collider.active = true;
        srcDoor.interactable.subLabel =
          elevatorKind === 'freight' ? 'Open Freight Gates' : 'Open Elevator Doors';
      }
      this.playerPos.set(src.pos[0], src.pos[1], src.pos[2]);
      this.camera.position.copy(this.playerPos);
    }

    if (this.zoneId === 'first_floor') {
      this.firstFloorReturnPos.set(13.2, 1.65, 7.1);
      this.firstFloorReturnYaw = Math.PI / 2;
    } else if (this.zoneId === 'forensic_wing') {
      this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
      this.firstFloorReturnYaw = Math.PI;
    }

    this.exitHideLocker(true);
    this.hoveredInteractable = null;
    this.audio.playUiSound('elevator_gate');
    this.elevatorRide = {
      timer: 0,
      duration: elevatorKind === 'freight' ? 2.35 : 2.25,
      humPlayed: false,
      switched: false,
      doorOpened: false,
      targetZone,
      destPos: dest.pos,
      destYaw: dest.yaw,
      destDoorId: dest.doorId,
      bannerText: dest.banner,
      arrivalWhisper: dest.whisper,
      triggerChapter: dest.triggerChapter,
      shakeY: 0,
      shakeRoll: 0,
    };
    this.showWhisper(`Moving to ${dest.label}...`);
    this.requestPointerLock();
    this.emitHud();
  }

  private beginZoneTransition(
    targetZone: ZoneId,
    targetPos?: THREE.Vector3,
    targetYaw?: number,
    cutBannerText?: string,
    whisperText?: string,
    triggerChapter = false
  ): void {
    if (this.zoneTransition) return;
    this.exitHideLocker(true);
    this.hoveredInteractable = null;
    this.manualCutTear = 0.24;
    this.zoneTransition = {
      phase: 'out',
      timer: 0,
      durationOut: 0.2,
      durationIn: 0.22,
      targetZone,
      targetPos,
      targetYaw,
      cutBannerText,
      whisperText,
      triggerChapter,
    };
  }

  private handleExitPortal(item: WorldInteractable): void {
    if (this.zoneTransition) return;

    if (item.id === 'door_entrance_exit') {
      this.audio.playUiSound('unlock');
      this.setPaused(true);
      this.callbacks.onOpenModal({
        type: 'complete',
        entriesFound: this.collectedDiaryIds.size,
        timeSeconds: Math.floor(this.elapsedTapeSeconds),
        doorsUnlocked: this.unlockedDoors.size,
      });
      return;
    }

    const inpatientPortals: Record<
      string,
      { zone: ZoneId; pos: [number, number, number]; yaw: number; banner: string; whisper: string; chapter?: boolean }
    > = {
      door_inpatient_enter: {
        zone: 'inpatient_wing',
        pos: [-16.5, 1.65, -8.9],
        yaw: 0,
        banner: 'INPATIENT CARE WING // ROOMS 1–12, SUITES, REHAB & ISO-12',
        whisper: 'Entered the standalone NW Inpatient & Nursing Care Wing.',
        chapter: true,
      },
      door_inpatient_exit: {
        zone: 'first_floor',
        pos: [-16.5, 1.65, -6.1],
        yaw: Math.PI,
        banner: 'FLOOR 1F // NW INPATIENT VESTIBULE',
        whisper: 'Returned to First Floor (NW Access Vestibule).',
      },
    };
    const pairedPortal = inpatientPortals[item.id];
    if (pairedPortal) {
      if (
        item.id === 'door_inpatient_enter' &&
        !this.sequence1Flags.has('part1e_inpatient_unlocked') &&
        !this.directorCheatsActive
      ) {
        this.audio.playUiSound('locked');
        this.triggerHaptic([22, 18, 22]);
        this.showWhisper(
          'Locked — restore power at the Utility Plant to release the magnetic bolt.',
          4.4
        );
        this.emitHud();
        return;
      }
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        pairedPortal.zone,
        new THREE.Vector3(pairedPortal.pos[0], pairedPortal.pos[1], pairedPortal.pos[2]),
        pairedPortal.yaw,
        pairedPortal.banner,
        pairedPortal.whisper,
        Boolean(pairedPortal.chapter)
      );
      return;
    }

    if (item.id === 'door_ward1_enter') {
      const canOpen =
        this.directorCheatsActive ||
        this.unlockedDoors.has('door_ward1_enter') ||
        this.solvedPuzzles.has('keypad_ward1');
      if (!canOpen) {
        this.sequence1Flags.add('tried_ward1');
        this.audio.playUiSound('click');
        this.setPaused(true);
        this.callbacks.onOpenModal({
          type: 'keypad',
          puzzleId: 'keypad_ward1',
          label: 'Ward 1 Security Keypad',
          expectedCode: WARD1_KEYPAD_CODE,
          hint: "4-digit split code: Security Room + Nurse's Station ledger",
        });
        this.saveCheckpoint();
        this.emitHud();
        return;
      }
      const newlyUnlocked = !this.unlockedDoors.has('door_ward1_enter');
      this.unlockedDoors.add('door_ward1_enter');
      item.subLabel = 'Enter Ward 1';
      this.audio.playUiSound(newlyUnlocked ? 'mag_bolt_clunk' : 'click');
      this.firstFloorReturnPos.set(-15.95, 1.65, 5.2);
      this.firstFloorReturnYaw = -Math.PI / 2;
      this.beginZoneTransition(
        'ward_01',
        undefined,
        undefined,
        'WARD 01 // 8-BED BAY & BATH WING',
        newlyUnlocked ? 'Ward 1 magnetic bolt released.' : 'Entered Ward 1.',
        true
      );
      return;
    }

    if (item.id === 'door_ward2_enter') {
      const canOpen =
        this.directorCheatsActive ||
        this.unlockedDoors.has('door_ward2_enter') ||
        this.inventoryKeys.has(SEQ1_KEY_IDS.WARD_02);
      if (!canOpen) {
        this.sequence1Flags.add('tried_ward2');
        this.audio.playUiSound('locked');
        this.showWhisper(
          'Ward 02 Female is sealed by Dr. Mercer’s quarantine deadbolt — key missing.',
          4.8
        );
        this.saveCheckpoint();
        this.emitHud();
        return;
      }
      const firstBreach = !this.sequence1Completed;
      this.unlockedDoors.add('door_ward2_enter');
      this.sequence1Completed = true;
      this.collectedDiaryIds.add(SEQ1_NOTE_IDS.WARD2_BREACH);
      item.subLabel = 'Enter Ward 02 Female';
      this.loungeEncounterPhase = 'idle';
      this.audio.playUiSound('unlock');
      this.firstFloorReturnPos.set(15.35, 1.65, 3.2);
      this.firstFloorReturnYaw = Math.PI / 2;
      this.beginZoneTransition(
        'ward_02',
        undefined,
        undefined,
        firstBreach ? 'SEQUENCE 01 COMPLETE // WARD 02 FEMALE' : 'WARD 02 FEMALE // 8-BED BAY & BATH WING',
        firstBreach
          ? 'Sequence 1 Complete! Ward 02 Female unlocked — search Bay 7 for the Utility Key.'
          : 'Entered Ward 02 Female.',
        true
      );
      return;
    }

    if (item.id === 'door_forensic_enter') {
      this.unlockedDoors.add('door_forensic_enter');
      this.unlockedDoors.add('swing_restricted_wing_door');
      this.audio.playUiSound('click');
      this.firstFloorReturnPos.set(8.7, 1.65, -9.1);
      this.firstFloorReturnYaw = Math.PI;
      this.beginZoneTransition(
        'forensic_wing',
        new THREE.Vector3(0, 1.65, -2.0),
        0,
        'FORENSIC WING & DOCTORS LOUNGE // STANDALONE PAVILION',
        'Entered the Standalone Diagnostic, Forensic Wing and Doctors Lounge.',
        true
      );
      return;
    }

    if (item.id === 'door_forensic_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(8.7, 1.65, -9.1),
        Math.PI,
        'FLOOR 1F // REAR DOCTOR FOYER',
        'Returned to Floor 1F Rear Doctor Foyer.'
      );
      return;
    }

    if (item.id === 'door_prison_enter') {
      this.unlockedDoors.add('door_prison_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'prison',
        undefined,
        undefined,
        'PRISONER BLOCK // CELLS 1-8, GUARDS & SANATORY',
        'Entered Prisoner Detention Block.',
        true
      );
      return;
    }

    if (item.id === 'door_autopsy_enter') {
      this.unlockedDoors.add('door_autopsy_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'autopsy',
        undefined,
        undefined,
        '2F SURGERY SUITE // OR-1 & ROOM Z',
        'Entered 2F Surgery Suite (OR-1 & Room Z).',
        true
      );
      return;
    }

    if (item.id === 'door_b1e_sealed_enter') {
      this.unlockedDoors.add('door_b1e_sealed_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'mortuary',
        undefined,
        undefined,
        'POST-MORTEM ANNEX // BEYOND 1974 BULKHEAD',
        'Stepped through the 1974 sealed bulkhead into the foggy Post-Mortem Corridor.',
        true
      );
      return;
    }

    if (item.id === 'door_ward1_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(-15.95, 1.65, 5.2),
        -Math.PI / 2,
        'FLOOR 1F // WEST CORRIDOR',
        'Returned to Floor 1F West Corridor.'
      );
      return;
    }

    if (item.id === 'door_ward2_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(15.35, 1.65, 3.2),
        Math.PI / 2,
        'FLOOR 1F // EAST CORRIDOR',
        'Returned to Floor 1F East Corridor.'
      );
      return;
    }

    if (item.id === 'door_prison_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'forensic_wing',
        new THREE.Vector3(-3.6, 1.65, -43.25),
        -Math.PI / 2,
        'FORENSIC WING & DOCTORS LOUNGE // DETENTION VESTIBULE',
        'Returned to Forensic Wing and Doctors Lounge Detention Security Vestibule.'
      );
      return;
    }

    if (item.id === 'door_basement_enter') {
      this.unlockedDoors.add('door_basement_enter');
      this.audio.playUiSound('click');
      this.firstFloorReturnPos.set(25.5, -1.95, -15.3);
      this.firstFloorReturnYaw = Math.PI;
      this.beginZoneTransition(
        'basement',
        undefined,
        undefined,
        'HOSPITAL BASEMENT // BOILER, TUNNELS & LAUNDRY',
        'Descended stairwell into the Hospital Sub-Level Basement.',
        true
      );
      return;
    }

    if (item.id === 'door_basement_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'first_floor',
        new THREE.Vector3(25.5, -1.95, -15.3),
        Math.PI,
        'FLOOR 1F // POWER & UTILITY PLANT',
        'Ascended stairwell to Power & Utility Plant.'
      );
      return;
    }

    if (item.id === 'door_mental_ward_enter') {
      this.unlockedDoors.add('door_mental_ward_enter');
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'mental_ward',
        undefined,
        undefined,
        'MENTAL WARD // DAYROOM, ECT & SECLUSION 2B',
        'Entered the Standalone Mental Ward (2A & 2B).',
        true
      );
      return;
    }

    if (item.id === 'door_mental_ward_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'second_floor',
        new THREE.Vector3(-8.8, 1.65, 3.0),
        -Math.PI / 2,
        'FLOOR 2X // CENTRAL ADMIN & PSYCHIATRY',
        'Returned to Floor 2X Central Admin.'
      );
      return;
    }

    if (item.id === 'door_autopsy_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'second_floor',
        new THREE.Vector3(-9.6, 1.65, 8.8),
        -Math.PI / 2,
        'FLOOR 2X // SURGICAL VESTIBULE',
        'Returned to Floor 2X Surgical Vestibule.'
      );
      return;
    }

    if (item.id === 'door_mortuary_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'basement_service',
        new THREE.Vector3(-21.2, 1.65, 0),
        -Math.PI / 2,
        'SUB-LEVEL B1-EAST // 1974 SEALED BULKHEAD',
        'Returned to Sub-Level B1-East Service Gallery.'
      );
      return;
    }

    if (item.id === 'door_3f_quarters_enter') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor_quarters',
        new THREE.Vector3(-1.5, 1.65, 0),
        Math.PI / 2,
        'FLOOR 3F WEST // RESIDENT QUARTERS & CANTEEN',
        'Entered the 3F Resident Staff Quarters, Bunk Rooms 301–304 & Mess Hall.',
        true
      );
      return;
    }

    if (item.id === 'door_quarters_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor',
        new THREE.Vector3(-15.5, 1.65, 2.5),
        -Math.PI / 2,
        'FLOOR 3F // EXECUTIVE PENTHOUSE & HALLS',
        'Returned to the Floor 3F Crimson Spine.'
      );
      return;
    }

    if (item.id === 'door_3f_solarium_enter') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor_solarium',
        new THREE.Vector3(1.5, 1.65, 0),
        -Math.PI / 2,
        'FLOOR 3F EAST // AUDITORIUM, OT & OSTEOLOGY',
        'Entered the 3F Grand Medical Auditorium, Occupational Therapy & Osteology Hall.',
        true
      );
      return;
    }

    if (item.id === 'door_solarium_exit') {
      this.audio.playUiSound('click');
      this.beginZoneTransition(
        'third_floor',
        new THREE.Vector3(17.5, 1.65, 2.5),
        Math.PI / 2,
        'FLOOR 3F // EXECUTIVE PENTHOUSE & HALLS',
        'Returned to the Floor 3F Crimson Spine.'
      );
    }
  }

  private resolveAreaLabel(x: number, z: number): string {
    if (this.zoneId === 'forensic_wing') {
      if (x >= 8.5 && z >= -3.4 && z <= -0.2) return 'Staff Freight Elevator Cab (1F ↔ B1-E)';
      if (z >= -6.0) return 'Forensic Airlock & Security Vestibule (F-100)';
      if (x > 1.8 && x <= 8.0 && z >= -18.0 && z <= -10.5) return 'Coroner’s Office & Records (Room F-101)';
      if (x > 8.0 && z >= -18.0 && z <= -10.5) return 'Evidence & Specimen Vault (Room F-102)';
      if (x > 1.8 && z >= -26.5 && z <= -20.5) return 'Blood Bank & Stat Lab (Room F-103)';
      if (x > 1.8 && z >= -38.5 && z <= -28.5) {
        if (x > 8.6 && z <= -33.5) return 'Film Developing Darkroom (Room F-104A)';
        if (x > 8.6) return 'Clinical & Hematology Lab (Room F-104B)';
        return 'Radiology / X-Ray Suite (Room F-104)';
      }
      if (x > 1.8 && z >= -55.5 && z <= -39.5) {
        if (x > 13.6) return z <= -47.5 ? 'ICU Isolation Bay 7 (ISO-7)' : 'ICU Isolation Bay 8 (ISO-8)';
        return 'Expanded 8-Bed ICU (Room F-105)';
      }
      if (x < -1.8 && z >= -47.0 && z <= -39.5) return 'Detention Security Vestibule';
      return 'Restricted Forensic & Diagnostic Spine (F-100)';
    }
    if (this.zoneId === 'ward_01') {
      return x < -11.0 ? 'Ward 1 Bathrooms (Room 119)' : 'Ward 01 Male';
    }
    if (this.zoneId === 'ward_02') {
      return x > 11.0 ? 'Ward 2 Bathrooms (Room 120)' : 'Ward 02 Female';
    }
    if (this.zoneId === 'prison') {
      if (x < -14.0) return 'Cell Guards Control Booth (Room D-100)';
      if (x >= 4.6 && z >= 3.2) return 'Prisoner Sanatory Room (Room D-109)';
      if (z <= -3.2) {
        if (x < -9.5) return 'Solitary Cell 5 (D-105)';
        if (x < -5.0) return 'Cell 6 (D-106)';
        if (x < -0.5) return 'Cell 7 (D-107)';
        return 'Cell 8 (D-108)';
      }
      if (z >= 3.2) {
        if (x < -9.5) return 'Cell 4 (D-104)';
        if (x < -5.0) return 'Cell 3 (D-103)';
        if (x < -0.5) return 'Cell 2 (D-102)';
        return 'Cell 1 (D-101)';
      }
      if (x >= 4.0) return 'East Entry Hall';
      return 'Grand Cell Hall';
    }
    if (this.zoneId === 'autopsy') {
      return x > 5.0 ? 'Room Z Observation Gallery (Room 210-Z)' : '2F Surgery — Operating Room 1 (OR-1)';
    }
    if (this.zoneId === 'mortuary') {
      if (x <= -52.0 && z >= 9.0) return 'Cold Storage Freezer -18°C (Room B1-13)';
      if (x <= -52.0 && x >= -58.5 && z >= 5.2) return 'Mortuary Ash Pit & Crawlspace (B1-12)';
      if (x <= -52.0) return 'Mortuary 01 (Room B1-12)';
      if (x >= -45.0 && x <= -23.0 && z <= -1.7) return 'Storage Bay 02 (Unlit)';
      if (x >= -38.0 && x <= -22.0 && z >= 1.7) return 'Sub-Level Autopsy & Prepare Room (Room B1-11)';
      if (x >= -16.0 && x <= -6.0 && z <= -1.7) return 'Body Intake & Bio-Decontam Bay (Room B1-10)';
      return 'Sub-Level Post-Mortem Corridor';
    }
    if (this.zoneId === 'basement') {
      if (x >= 15.6 && z >= -1.35 && z <= 1.35) return 'Stairwell to Floor 1F';
      if (x >= 13.5 && z >= -3.2 && z <= 3.2) return 'Basement Stairwell Landing';
      if (x >= -2.0 && z >= -3.2 && z <= 3.2) return 'Main Pipe Spine';
      if (x < -11.5 && z >= -2.5 && z <= 2.5) return 'Bricked-Up Boiler Wall (1978)';
      if (x < -9.5 && z <= -8.0) return 'Clinical Incinerator Alcove';
      if (x < -2.0) return 'Central Boiler & Chiller Plant';
      if (x >= 2.0 && z > 3.2) return 'Central Laundry & Linen Chute (Room B1-02)';
      if (x >= 10.0 && z < -8.0) return 'Dr. Thorne’s Hidden Basement Lab (1976-Delta)';
      if (x >= 10.0 && z < -3.2) return 'Maintenance & Archive Vault (Room B1-01)';
      return 'Pipe & Sump Tunnels (B1-03)';
    }
    if (this.zoneId === 'basement_service') {
      if (x >= 19.0 && z >= 4.8 && z <= 8.0) return 'Staff Service / Freight Elevator Cab';
      if (x >= 14.6 && z >= 10.0) return 'Chemical & Cold Solvent Storage (Room B1-09)';
      if (x >= 8.0 && z >= 2.6) return 'Freight Lift Vestibule & Receiving Bay';
      if (x >= 0.0 && x < 8.0 && z >= 2.6) return 'Orderly Break & Locker Alcove (Room B1-04)';
      if (x >= -9.0 && x < 0.0 && z >= 2.6) return 'Electrical Switchgear & Pump Annex (Room B1-05)';
      if (x >= -18.0 && x < -9.0 && z >= 2.6) return 'Flooded Sump & Drainage Passage';
      if (x >= 10.0 && z <= -2.6) return 'Freight Ramp & Street Roll-Up Dock';
      if (x >= 0.0 && x < 10.0 && z <= -2.6) return 'Bulk Medical & Sterile Supply Depot (Room B1-06)';
      if (x >= -10.0 && x < 0.0 && z <= -2.6) return 'Sealed Patient Records & Microfilm Vault (Room B1-07)';
      if (x < -10.0 && z <= -2.6) return 'Decommissioned Equipment & Gurney Yard (Room B1-08)';
      if (x < -18.0) return '1974 Sealed Wall Portal (to Post-Mortem Annex)';
      return 'Central Sub-Level Service Gallery';
    }
    if (this.zoneId === 'second_floor') {
      if (x < -6.2 && z >= 5.0) return '2F Surgical Suite Vestibule (Room 210 · OR-1)';
      if (x >= 6.2 && x <= 8.6 && z >= 7.2 && z <= 9.4) return '2F Patient Elevator Cab';
      if (x >= 9.0 && x <= 12.8 && z >= -13.0 && z <= -9.0) return '2F Staff Freight Elevator Cab';
      if (x >= -6.2 && x <= 6.2 && z >= 5.0) return '2F Elevator Lobby & Reception';
      if (x >= 1.6 && x <= 6.6 && z >= -25.5 && z <= -19.5) return '2F Chapel Office (Room 208-A)';
      if (x >= -10.5 && x <= 1.6 && z >= -25.5 && z <= -15.5) return '2F Hospital Chapel (Room 208)';
      if (x >= -10.5 && x < -7.5 && z > -15.5 && z < 1.0) return '2F North Chapel Passage (to Room 208)';
      if (x >= -7.5 && x <= 1.6 && z <= -9.5) return 'Nursing Administration Office (Suite 203)';
      if (x >= -7.5 && x <= 1.6 && z < -2.0) return 'Stenography & Typist Pool (Room 201)';
      if (x > 1.6 && x <= 9.0 && z < -2.0) return 'Central Freight & Supply Staging Bay (Room 202)';
      if (x >= 18.5 && z >= 5.5) return 'Newborn Nursery (Room 212 · Cribs 1–4)';
      if (x >= 9.0 && z >= 5.5) return 'OB / Labor & Delivery Suite (Room 211)';
      if (x >= 23.0 && z < -1.5) return 'EEG Examination & Restraint Bay (Room 207-A)';
      if (x >= 23.0) return 'EEG Observation Control Room (Room 207)';
      if (x > 9.0 && z < -0.5) {
        if (x < 13.6) return 'Suite 204 · Sleep / Neuro-Monitoring';
        if (x < 18.2) return 'Psychiatry · Dr. Kessler’s Office (Room 205)';
        return 'Psychiatry · Dr. Mercer’s Office (Room 206)';
      }
      if (x > 9.0) return 'East Psychiatry Suite Corridor';
      if (x < -7.5 && z >= 1.0 && z <= 5.0) return 'Mental Ward Security Airlock (MW-00)';
      return '2F Central Administrative Spine';
    }
    if (this.zoneId === 'third_floor') {
      if (x >= 6.2 && x <= 8.6 && z >= 7.2 && z <= 9.4) return '3F Patient Elevator Cab';
      if (x >= 9.0 && x <= 12.8 && z >= -13.0 && z <= -9.2) return '3F Staff Freight Elevator Cab';
      if (x >= -4.0 && x <= 6.2 && z >= 5.0) return '3F Executive Rotunda & Reception';
      if (x >= -14.0 && x < -4.0 && z >= 5.0) return 'Institutional Storage (Room 305)';
      if (x >= 8.6 && z >= 5.0) return 'Medical Reference Library (Room 304)';
      if (x < -14.0) return '3F West Wing Portal Vestibule';
      if (x > 16.0) return '3F East Wing Portal Vestibule';
      if (x >= -14.0 && x < -6.0 && z < 0.0 && z >= -9.5) return 'Morbidity & Ethics Boardroom (Room 302)';
      if (x >= -6.0 && x <= 5.0 && z < 0.0 && z >= -9.5) return 'Executive Penthouse Reception (Room 301)';
      if (x >= -6.0 && x <= 5.0 && z < -9.5 && z >= -15.5) return 'Supt. Dr. Thorne’s Private Office (Room 301-A)';
      if (x >= 1.0 && x <= 5.0 && z < -15.5) return 'Superintendent’s Private Kitchenette (301-B)';
      if (x >= -6.0 && x < 1.0 && z < -15.5) return 'Superintendent’s Residence Parlor (Room 301-B)';
      if (x >= -14.0 && x < -6.0 && z < -14.5) return 'Superintendent’s Master Bedroom (Room 301-C)';
      if (x >= -14.0 && x < -6.0 && z >= -14.5 && z <= -9.5) return 'Superintendent’s En-Suite Bath (Room 301-D)';
      if (x > 5.0 && x <= 9.0 && z < 0.0) return '3F Freight Service Hall (Room 322)';
      if (x > 9.0 && z < 0.0) return 'Elevator Machine Room & HVAC Penthouse (Room 323)';
      return '3F Grand Crimson Spine';
    }
    if (this.zoneId === 'third_floor_quarters') {
      if (x <= -30.4 && z <= -3.0) return 'Dietary Kitchenette (Room 310)';
      if (x <= -30.4) return 'Staff Canteen & Mess Hall';
      if (x <= -23.4 && z >= -9.0 && z <= -2.2) return 'Shared Staff Bath & Shower (Room 307)';
      if (x <= -23.4 && z >= 2.2 && z <= 10.5) return 'Physicians’ Lounge (Room 309)';
      if (x <= -23.4 && z > -2.2 && z < 2.2) return '3F West Resident Corridor';
      if (x >= -23.4 && x <= -19.0) {
        if (z < -2.2) return 'North Resident Wing · 2-Bed Corridor';
        if (z > 2.2) return 'South Resident Wing · 4-Bed & Doctors';
        return '3F Resident Quarters Cross-Intersection';
      }
      if (x < -23.4 && z <= -9.0) {
        if (z >= -15.5) return 'Staff Room 312 (2-Bed Quarters)';
        return 'Staff Room 314 (2-Bed Quarters)';
      }
      if (x > -19.0 && z <= -9.0) {
        if (z >= -15.5) return 'Staff Room 311 (2-Bed Quarters)';
        return 'Staff Room 313 (2-Bed Quarters)';
      }
      if (x < -23.4 && z >= 10.5) {
        if (z <= 17.5) return 'Staff Dormitory 315 (4-Bed)';
        if (z <= 24.5) return 'Dr. Kessler’s Attending Suite (317)';
        return 'Dr. Vance’s Chief Resident Suite (319)';
      }
      if (x > -19.0 && z >= 10.5) {
        if (z <= 17.5) return 'Staff Dormitory 316 (4-Bed)';
        if (z <= 24.5) return 'Dr. Mercer’s Attending Suite (318)';
        return 'Surgical Fellows Dormitory 320 (4-Bed)';
      }
      if (z <= -2.2) {
        if (x >= -5.0) return 'Nursing Supervisor’s Office (Room 300)';
        if (x >= -12.0) return 'Resident On-Call Bunk 301';
        return 'Resident On-Call Bunk 302';
      }
      if (z >= 2.2) {
        if (x >= -5.0) return 'Clean Linen & Housekeeping (Room 306)';
        if (x >= -12.0) return 'Resident On-Call Bunk 303';
        return 'Resident On-Call Bunk 304';
      }
      return '3F Resident Quarters Corridor';
    }
    if (this.zoneId === 'third_floor_solarium') {
      if (x >= 38.0) return 'Rooftop Penthouse Stair Landing (Room 324)';
      if (x >= 35.8) return 'Auditorium Backstage Corridor';
      if (x >= 32.4 && Math.abs(z) <= 7.4) return 'Auditorium Lecture Stage & Screen';
      if (x >= 29.6 && Math.abs(z) < 9.4) return 'Auditorium Orchestra Pit';
      if (x >= 21.2 && Math.abs(z) < 9.4) return 'Grand Medical Amphitheater Seating';
      if (x >= 21.2) return 'Auditorium Side Promenade Gallery';
      if (x >= 18.0) return 'Grand Auditorium Foyer & Marine Tank';
      if (z <= -2.2) return 'Occupational Therapy Studio (Room 308)';
      if (z >= 2.2) return 'Comparative Anatomy & Osteology Hall (Room 321)';
      return '3F East Auditorium Corridor';
    }
    if (this.zoneId === 'mental_ward') {
      if (x < -10.5) return 'Mental Ward Security Airlock (MW-00)';
      if (x <= -1.5 && z < -9.5) return 'ECT & Restraint Treatment Suite (Suite 209)';
      if (x <= -1.5 && z < -2.0) return 'Nurses’ Observation Station (Room 215)';
      if (x > -1.5 && x < 2.5 && z < -2.0) return 'Ward 2B Cross-Corridor';
      if (x >= 21.5 && z < -2.0) return 'Hydrotherapy & Wet-Pack Bay';
      if (x >= 17.5 && x < 21.5 && z <= -12.0) return 'Restraint & Sterile Linen Room (Room 216)';
      if (x >= 17.5 && x < 21.5 && z < -2.0) return 'Ward 2B East Connector';
      if (x >= 2.5 && x < 17.5 && z <= -12.0) {
        if (x < 7.5) return 'Seclusion Cell 2B-1';
        if (x < 12.5) return 'Seclusion Cell 2B-2';
        return 'Seclusion Cell 2B-3';
      }
      if (x >= 2.5 && x < 17.5 && z >= -8.0 && z < -2.0) {
        if (x < 7.5) return 'Seclusion Cell 2B-4';
        if (x < 12.5) return 'Seclusion Cell 2B-5';
        return 'Seclusion Cell 2B-6';
      }
      if (x >= 2.5 && x < 17.5 && z < -2.0) return 'Ward 2B Seclusion Gallery';
      if (x >= 2.8 && x <= 11.4 && z >= 10.5) return 'Shared Unsegregated Washroom (Room 214)';
      if (x >= 6.5 && z >= -2.0) return 'Ward 2A Acute Inpatient Bay (Room 213)';
      return 'Patient Dayroom Lounge (MW-00)';
    }

    if (this.zoneId === 'first_floor' && z >= 9.6) {
      if (x >= 11.0 && z >= 16.6) {
        return x < 17.0 ? 'ER Triage & Waiting Bay (ER-105)' : 'ER Trauma & Resuscitation Bays 1–3 (ER-105)';
      }
      if (x >= 8.6 && x < 11.0 && z > 18.4) return 'Main Lobby · Emergency Entry Alcove';
      if (x >= -17.4 && x < -14.2 && z >= 13.0 && z <= 16.8) return 'Men’s Public Restroom (Room 101)';
      if (x >= -14.2 && x < -11.0 && z >= 13.0 && z <= 16.8) return 'Women’s Public Restroom (Room 102)';
      if (x < -11.0) return 'West Lobby & Restroom Alcove';
      if (x >= 11.0 && x <= 14.0 && z >= 13.6 && z <= 16.6) return 'Security & Information Office (Room 103)';
      if (x > 14.0 && x <= 16.8 && z >= 13.6 && z <= 16.6) return 'Staff Lockers Room (Room 104 · B-12)';
      if (x > 11.0) return 'East Stretcher Elevator Vestibule';
      return 'Main Hospital Waiting Hall · Lobby';
    }

    if (this.zoneId === 'inpatient_wing') {
      if (x >= -18.2 && x <= -14.8 && z >= -12.0 && z <= -7.5) return 'NW Inpatient Access Corridor';
      if (x >= -14.8 && x < -11.9 && z >= -12.0 && z <= -8.2) return 'Clean Linen & Sterile Supply (Room 121)';
      if (x >= -11.9 && x <= -9.0 && z >= -12.0 && z <= -8.2) return 'Soiled Utility & Med Prep (Room 122)';
      if (x >= -31.6 && x <= -23.6 && z >= -12.0 && z <= -5.8) return 'Family Visiting Lounge (Room 123)';
      if (x >= -39.6 && x < -31.6 && z >= -15.5 && z <= -8.5) return 'Physical Therapy & Rehabilitation (Room 124)';
      if (x >= -22.4 && x <= -18.4 && z >= -18.0 && z <= -14.0) return 'Central Inpatient Nursing Station (Room 125)';
      if (x >= -9.0 && x <= -6.0 && z >= -15.5 && z <= -12.0) return 'Patient Wing Shared Bath & Shower (Room 126)';
      if (x >= -31.6 && x < -9.0 && z >= -15.5 && z <= -12.0) return 'Inpatient Nursing Concourse';
      const corridorOx =
        x >= -18.4 + CORRIDOR_3_OFFSET_X && x <= -6.0 + CORRIDOR_3_OFFSET_X
          ? CORRIDOR_3_OFFSET_X
          : x >= -18.4 + CORRIDOR_2_OFFSET_X && x <= -6.0 + CORRIDOR_2_OFFSET_X
            ? CORRIDOR_2_OFFSET_X
            : x >= -18.4 && x <= -6.0
              ? 0
              : null;
      if (corridorOx !== null && z >= BATHHOUSE_MIN_Z && z < BATHHOUSE_MAX_Z) {
        const lx = x - corridorOx;
        if (lx >= -14.2 && lx <= -10.2 && z >= -46.0) {
          return 'Ward Bathhouse — Central Foyer';
        }
        if (lx < -12.2) {
          return 'Ward Bathhouse — Men’s Wing';
        }
        return 'Ward Bathhouse — Women’s Wing';
      }
      if (corridorOx !== null && z >= -42.5 && z < -15.5) {
        const lx = x - corridorOx;
        if (lx >= -13.8 && lx <= -10.6) return 'General Patient Corridor (Rooms 1–12)';
        if (lx >= -18.4 && lx < -13.8) {
          if (z > -20.0) return 'Patient Room 1';
          if (z > -24.5) return 'Patient Room 2';
          if (z > -29.0) return 'Patient Room 3';
          if (z > -33.5) return 'Patient Room 4';
          if (z > -38.0) return 'Patient Room 9';
          return 'Patient Room 10';
        }
        if (lx > -10.6 && lx <= -6.0) {
          if (z > -20.0) return 'Patient Room 5';
          if (z > -24.5) return 'Patient Room 6';
          if (z > -29.0) return 'Patient Room 7';
          if (z > -33.5) return 'Patient Room 8';
          if (z > -38.0) return 'Patient Room 11';
          return 'Patient Room 12';
        }
      }
      if (x >= -33.0 && x <= -26.8 && z >= -37.5 && z < -34.5) return 'Isolation Scrub Anteroom (ISO-12-A)';
      if (x >= -35.0 && x <= -24.8 && z >= -41.5 && z < -37.5) return 'Isolation Suite ISO-12';
      if (x >= -31.6 && x <= -28.2 && z >= -34.5 && z < -15.5) return 'Private Nursing Suites Corridor';
      if (x >= -37.4 && x < -31.6 && z >= -34.5 && z < -15.5) {
        if (z >= -22.3) return 'Private Nursing Suite 1';
        if (z >= -25.0) return 'Suite 1 En-Suite Bath (Room 1B)';
        if (z >= -31.8) return 'Private Nursing Suite 2';
        return 'Suite 2 En-Suite Bath (Room 2B)';
      }
      if (x > -28.2 && x <= -22.4 && z >= -34.5 && z < -15.5) {
        if (z >= -22.3) return 'Private Nursing Suite 3';
        if (z >= -25.0) return 'Suite 3 En-Suite Bath (Room 3B)';
        if (z >= -31.8) return 'Private Nursing Suite 4';
        return 'Suite 4 En-Suite Bath (Room 4B)';
      }
      return 'Inpatient Nursing Concourse';
    }

    if (x >= 24.3 && x <= 26.7 && z < -10.1 && z >= -16.4) {
      return 'Basement Stairwell (Utility Plant)';
    }

    if (x >= 20.0 && x <= 31.0 && z >= -10.1 && z <= 0.4) {
      return 'Power & Utility Plant (Room 118)';
    }

    if (z >= 0.4 && z < 9.6) {
      if (x >= -4.6 && x < -0.6 && z >= 4.6) return 'Triage Nurse Intake (Room 106)';
      if (x >= -0.6 && x <= 4.6 && z >= 4.6) return 'Admissions Counter (Room 106)';
      if (x >= -14.8 && x <= -6.2 && z <= 5.4) return 'OPD Exam Suite (Room 107 · Bays A/B)';
      if (x >= 6.2 && x <= 11.4 && z <= 4.8) return 'Nurses’ Station Records (Room 108)';
      if (x > 11.4 && x <= 14.6 && z <= 4.8) return 'Outpatient Pharmacy & Dispensary (Room 109)';
      if (x < -14.8) return 'West Outpatient Corridor';
      if (x >= 14.4 && x <= 16.8 && z >= 6.0 && z <= 8.2) return 'Patient Elevator Cab';
      if (x > 14.6) return 'East Outpatient Corridor';
      return 'Outpatient Concourse';
    }

    if (x >= 16.8 && z >= -1.8 && z <= 0.4) {
      return 'East Service Corridor (Room 118-A)';
    }

    if (x >= -18.2 && x < -14.8 && z >= -7.5 && z < -1.8) {
      return 'NW Inpatient Wing Vestibule';
    }

    if (x >= -14.8 && x < -10.8 && z >= -7.5 && z < -1.8) {
      return 'Patients Registry Room (Room 110)';
    }

    if (x >= -10.8 && x < -8.2 && z >= -7.5 && z < -1.8) {
      return 'Outpatient Blood & X-Ray Lab (Room 111)';
    }

    if (x >= -8.2 && x <= 7.0 && z >= -7.5 && z < -1.8) {
      if (x < -4.4) return 'Doctor Room 1 (Room 112 · Diagnostics)';
      if (x < -0.6) return 'Doctor Room 2 (Room 113 · Radiology)';
      if (x < 3.2) return 'Doctor Room 3 (Room 114 · Neurology)';
      return 'Doctor Room 4 (Room 115 · Cardiology)';
    }

    if (x >= 10.4 && x <= 15.6 && z >= -7.5 && z < -1.8) {
      return 'Outpatient Cast & Vitals Clinic (Room 116)';
    }

    if (x >= 7.0 && x <= 10.4 && z >= -10.5 && z < -1.8) {
      return 'East Clinical Access Passage';
    }

    if (x >= -8.2 && x <= 10.4 && z >= -10.5 && z < -7.5) {
      return 'Rear Doctor Foyer · Forensic Portal';
    }

    if (x >= -4.2 && x <= 5.8 && z >= -17.5 && z < -10.5) {
      return 'Doctors’ Lounge & Staff Suite (Room 117)';
    }

    if (x >= -18.2 && x <= 16.8 && z >= -1.8 && z < 0.4) {
      return 'North Cross-Corridor';
    }

    return 'Outpatient Corridor';
  }

  private computeFloorYAt(x: number, z: number): number {
    if (this.zoneId === 'first_floor' && x >= 24.3 && x <= 26.7 && z <= -10.1 && z >= -16.4) {
      const t = THREE.MathUtils.clamp((-10.1 - z) / 4.8, 0, 1);
      return -3.6 * t;
    }
    if (this.zoneId === 'basement' && x >= 15.6 && x <= 24.5 && z >= -1.35 && z <= 1.35) {
      const t = THREE.MathUtils.clamp((x - 15.6) / 6.4, 0, 1);
      return 3.6 * t;
    }
    if (this.zoneId === 'third_floor_solarium' && x >= 21.2 && x <= 35.8 && z > -9.4 && z < 9.4) {
      if (x < 23.3) return -0.18;
      if (x < 25.4) return -0.36;
      if (x < 27.5) return -0.54;
      if (x < 32.0) return -0.72;
      if (x < 32.4 && z >= -2.2 && z <= 2.2) return -0.45;
      if (z >= -7.4 && z <= 7.4) return -0.18;
      return -0.72;
    }
    return 0;
  }

  private computeTargetEyeY(): number {
    const eyeHeight = THREE.MathUtils.lerp(GameEngine.STANDING_EYE_HEIGHT, 0.45, this.crouchBlend);
    return this.computeFloorYAt(this.playerPos.x, this.playerPos.z) + eyeHeight;
  }

  private static readonly DOOR_PLAYER_RADIUS = 0.28;

  private isPositionBlocked(
    x: number,
    z: number,
    colliders: AabbCollider[],
    ignoreCrawlable = false
  ): boolean {
    const r = 0.34;
    for (const c of colliders) {
      if (!c.active) continue;
      if (ignoreCrawlable && c.crawlableUnder) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private ensurePlayerNotBlocked(
    colliders: AabbCollider[],
    ignoreCrawlable = false,
    allowSpawnFallback = false
  ): void {
    if (!this.isPositionBlocked(this.playerPos.x, this.playerPos.z, colliders, ignoreCrawlable)) {
      return;
    }
    const r = 0.345;
    let x = this.playerPos.x;
    let z = this.playerPos.z;
    for (let pass = 0; pass < 3; pass += 1) {
      let pushed = false;
      for (const c of colliders) {
        if (!c.active) continue;
        if (ignoreCrawlable && c.crawlableUnder) continue;
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
          const pushLeft = (x + r) - c.minX;
          const pushRight = c.maxX - (x - r);
          const pushUp = (z + r) - c.minZ;
          const pushDown = c.maxZ - (z - r);
          const minPush = Math.min(pushLeft, pushRight, pushUp, pushDown);
          if (minPush <= 0.75) {
            if (minPush === pushLeft) x -= pushLeft;
            else if (minPush === pushRight) x += pushRight;
            else if (minPush === pushUp) z -= pushUp;
            else z += pushDown;
            pushed = true;
          }
        }
      }
      if (!pushed) break;
    }
    if (!this.isPositionBlocked(x, z, colliders, ignoreCrawlable)) {
      this.playerPos.x = x;
      this.playerPos.z = z;
      return;
    }
    if (allowSpawnFallback && this.currentZone) {
      this.playerPos.copy(this.currentZone.spawnPos);
      this.yaw = this.currentZone.spawnYaw;
    }
  }

  private isStandingBlocked(): boolean {
    const zone = this.currentZone;
    if (!zone) return false;
    return this.isPositionBlocked(this.playerPos.x, this.playerPos.z, zone.colliders, false);
  }

  private isUnderCrawlCover(): boolean {
    return this.isCrouching && this.isStandingBlocked();
  }

  private closestPointOnSegment2D(
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): { cx: number; cz: number; dist: number } {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq)) : 0;
    const cx = ax + abx * t;
    const cz = az + abz * t;
    return { cx, cz, dist: Math.hypot(px - cx, pz - cz) };
  }

  private isDoorVerticallyRelevant(door: SwingingDoor): boolean {
    const feetY = this.playerPos.y - GameEngine.STANDING_EYE_HEIGHT;
    return feetY >= door.baseY - 0.5 && feetY <= door.baseY + door.height;
  }

  private getDoorLeafHit(
    x: number,
    z: number,
    door: SwingingDoor
  ): { cx: number; cz: number; dist: number; minDist: number; theta: number; isSecond: boolean } | null {
    if (!this.isDoorVerticallyRelevant(door)) return null;
    const inset = 0.04;
    const len = Math.max(inset + 0.05, door.leafWidth - 0.01);
    const minDist = GameEngine.DOOR_PLAYER_RADIUS + door.leafHalfThickness;

    let best: { cx: number; cz: number; dist: number; minDist: number; theta: number; isSecond: boolean } | null = null;

    const testLeaf = (px: number, pz: number, theta: number, isSecond: boolean): void => {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const ax = px + cosT * inset;
      const az = pz - sinT * inset;
      const bx = px + cosT * len;
      const bz = pz - sinT * len;
      const hit = this.closestPointOnSegment2D(x, z, ax, az, bx, bz);
      if (hit.dist < minDist && (!best || hit.dist < best.dist)) {
        best = { cx: hit.cx, cz: hit.cz, dist: hit.dist, minDist, theta, isSecond };
      }
    };

    testLeaf(door.pivot.position.x, door.pivot.position.z, door.baseRotY + door.currentAngle, false);
    if (door.secondPivot && door.secondBaseRotY !== undefined) {
      testLeaf(
        door.secondPivot.position.x,
        door.secondPivot.position.z,
        door.secondBaseRotY - door.currentAngle,
        true
      );
    }

    return best;
  }

  private getMinDoorLeafDistance(x: number, z: number, door: SwingingDoor): number {
    const inset = 0.04;
    const len = Math.max(inset + 0.05, door.leafWidth - 0.01);
    const calc = (px: number, pz: number, theta: number): number => {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      return this.closestPointOnSegment2D(
        x,
        z,
        px + cosT * inset,
        pz - sinT * inset,
        px + cosT * len,
        pz - sinT * len
      ).dist;
    };
    let dMin = calc(door.pivot.position.x, door.pivot.position.z, door.baseRotY + door.currentAngle);
    if (door.secondPivot && door.secondBaseRotY !== undefined) {
      dMin = Math.min(
        dMin,
        calc(door.secondPivot.position.x, door.secondPivot.position.z, door.secondBaseRotY - door.currentAngle)
      );
    }
    return dMin;
  }

  private findBlockingSwingingDoor(
    x: number,
    z: number,
    doors: SwingingDoor[],
    ignoreDoorId?: string,
    fromX?: number,
    fromZ?: number
  ): { door: SwingingDoor; cx: number; cz: number; dist: number; minDist: number; theta: number; isSecond: boolean } | null {
    let worst: {
      door: SwingingDoor;
      cx: number;
      cz: number;
      dist: number;
      minDist: number;
      theta: number;
      isSecond: boolean;
    } | null = null;
    for (const door of doors) {
      if (ignoreDoorId && door.id === ignoreDoorId) continue;
      const hit = this.getDoorLeafHit(x, z, door);
      if (!hit) continue;
      // If the player started slightly overlapping this leaf, permit movement that strictly separates from it
      if (fromX !== undefined && fromZ !== undefined) {
        const curDist = this.getMinDoorLeafDistance(fromX, fromZ, door);
        if (curDist < hit.minDist - 0.001 && hit.dist > curDist + 0.0002) {
          continue;
        }
      }
      if (!worst || hit.dist < worst.dist) {
        worst = { door, ...hit };
      }
    }
    return worst;
  }

  private isWorldPositionBlocked(
    x: number,
    z: number,
    colliders: AabbCollider[],
    doors: SwingingDoor[],
    ignoreDoorId?: string,
    fromX?: number,
    fromZ?: number,
    ignoreCrawlable = false
  ): boolean {
    if (this.isPositionBlocked(x, z, colliders, ignoreCrawlable)) return true;
    return this.findBlockingSwingingDoor(x, z, doors, ignoreDoorId, fromX, fromZ) !== null;
  }

  private resolveSwingingDoorPush(
    door: SwingingDoor,
    prevAngle: number,
    nextAngle: number,
    colliders: AabbCollider[],
    allDoors: SwingingDoor[]
  ): boolean {
    let px = this.playerPos.x;
    let pz = this.playerPos.z;
    let moved = false;

    for (let iter = 0; iter < 2; iter++) {
      const hit = this.getDoorLeafHit(px, pz, door);
      if (!hit) break;

      const vx = px - hit.cx;
      const vz = pz - hit.cz;
      let nx: number;
      let nz: number;
      if (hit.dist > 1e-4) {
        nx = vx / hit.dist;
        nz = vz / hit.dist;
      } else {
        const dTheta = (hit.isSecond ? -1 : 1) * (nextAngle - prevAngle);
        const dir = dTheta >= 0 ? 1 : -1;
        nx = -Math.sin(hit.theta) * dir;
        nz = -Math.cos(hit.theta) * dir;
      }

      const pushDist = hit.minDist - hit.dist + 0.008;
      const candidates: Array<[number, number]> = [
        [px + nx * pushDist, pz + nz * pushDist],
      ];
      if (Math.abs(nx) > 0.15) {
        candidates.push([px + Math.sign(nx) * Math.min(0.32, pushDist / Math.abs(nx)), pz]);
      }
      if (Math.abs(nz) > 0.15) {
        candidates.push([px, pz + Math.sign(nz) * Math.min(0.32, pushDist / Math.abs(nz))]);
      }

      let resolved = false;
      for (const [tx, tz] of candidates) {
        if (Math.hypot(tx - px, tz - pz) > 0.36) continue;
        if (this.isWorldPositionBlocked(tx, tz, colliders, allDoors, door.id)) continue;
        const postDist = this.getMinDoorLeafDistance(tx, tz, door);
        if (postDist >= hit.minDist - 0.003 || postDist > hit.dist + 0.004) {
          px = tx;
          pz = tz;
          moved = true;
          resolved = true;
          break;
        }
      }

      if (!resolved) {
        return false;
      }
    }

    // Final safety check against both leaves after push
    if (this.getDoorLeafHit(px, pz, door)) {
      return false;
    }

    if (moved) {
      this.playerPos.x = px;
      this.playerPos.z = pz;
    }
    return true;
  }

  private resolveFloorSurface(x: number, z: number): FloorSurface {
    const zone = this.currentZone;
    if (!zone) return 'tile';
    for (const sz of zone.surfaceZones) {
      if (x >= sz.minX && x <= sz.maxX && z >= sz.minZ && z <= sz.maxZ) {
        return sz.surface;
      }
    }
    return zone.defaultSurface;
  }

  private isPlayerInLitRoom(): boolean {
    const zone = this.currentZone;
    if (!zone) return false;
    for (const fl of zone.flickerLights) {
      if (fl.permanentlyDead || fl.currentIntensity <= 0.45) continue;
      if (fl.roomBounds) {
        for (const b of fl.roomBounds) {
          if (
            this.playerPos.x >= b.minX &&
            this.playerPos.x <= b.maxX &&
            this.playerPos.z >= b.minZ &&
            this.playerPos.z <= b.maxZ
          ) {
            return true;
          }
        }
      } else if (fl.position.distanceTo(this.playerPos) < 9.5) {
        return true;
      }
    }
    return false;
  }

  private updatePlayer(dt: number): void {
    const zone = this.currentZone;
    if (!zone) return;

    if (this.loop4ExitEvent?.phase === 'roar_lock') {
      this.playerSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }
      this.yaw = this.lerpAngleShortest(this.yaw, 0, Math.min(1, dt * 14));
      this.pitch = THREE.MathUtils.damp(this.pitch, 0, 14, dt);
      this.updateStealthAndNoise(dt, false, false, false);
      const targetEyeY = this.computeTargetEyeY();
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetEyeY, 12, dt);
      this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, 0, 8, dt);
      this.rollBank = THREE.MathUtils.damp(this.rollBank, 0, 10, dt);
      return;
    }

    if (this.ward1ElizabethEvent?.phase === 'playing_voice') {
      this.playerSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }
      this.clampLookDuringElizabethVoice();
      this.updateStealthAndNoise(dt, false, false, false);
      const targetEyeY = this.computeTargetEyeY();
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetEyeY, 12, dt);
      this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, 0, 8, dt);
      this.rollBank = THREE.MathUtils.damp(this.rollBank, 0, 10, dt);
      return;
    }

    if (this.lockerAnim) {
      const anim = this.lockerAnim;
      anim.elapsed += dt;
      const p = Math.min(1, anim.elapsed / anim.duration);
      const ease = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };

      this.playerSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }

      if (anim.phase === 'entering') {
        if (p < 0.42) {
          const tA = ease(p / 0.42);
          this.playerPos.x = THREE.MathUtils.lerp(anim.startX, anim.threshX, tA);
          this.playerPos.z = THREE.MathUtils.lerp(anim.startZ, anim.threshZ, tA);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, tA * 0.7);
          this.yaw = this.lerpAngleShortest(anim.startYaw, anim.endYaw, tA);
          this.pitch = THREE.MathUtils.lerp(anim.startPitch, 0, tA);
        } else {
          const tB = ease((p - 0.42) / 0.58);
          this.playerPos.x = THREE.MathUtils.lerp(anim.threshX, anim.endX, tB);
          this.playerPos.z = THREE.MathUtils.lerp(anim.threshZ, anim.endZ, tB);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, 0.7 + tB * 0.3);
          this.yaw = anim.endYaw;
          this.pitch = 0;
          if (p >= 0.54 && !anim.doorCloseTriggered) {
            anim.doorCloseTriggered = true;
            anim.locker.targetAngle = 0;
          }
        }
      } else {
        // Exiting: swing door open first, then glide cleanly out into the room before door shuts
        if (p < 0.24) {
          const tWait = ease(p / 0.24) * 0.14;
          this.playerPos.x = THREE.MathUtils.lerp(anim.startX, anim.endX, tWait);
          this.playerPos.z = THREE.MathUtils.lerp(anim.startZ, anim.endZ, tWait);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, tWait);
          this.yaw = this.lerpAngleShortest(anim.startYaw, anim.endYaw, tWait);
          this.pitch = THREE.MathUtils.lerp(anim.startPitch, 0, tWait);
        } else {
          const tOut = ease(0.14 + 0.86 * ((p - 0.24) / 0.76));
          this.playerPos.x = THREE.MathUtils.lerp(anim.startX, anim.endX, tOut);
          this.playerPos.z = THREE.MathUtils.lerp(anim.startZ, anim.endZ, tOut);
          this.playerPos.y = THREE.MathUtils.lerp(anim.startY, anim.endY, tOut);
          this.yaw = this.lerpAngleShortest(anim.startYaw, anim.endYaw, tOut);
          this.pitch = THREE.MathUtils.lerp(anim.startPitch, 0, tOut);
          if (p >= 0.78 && !anim.doorCloseTriggered) {
            anim.doorCloseTriggered = true;
            anim.locker.targetAngle = 0;
          }
        }
      }

      if (p >= 1) {
        this.playerPos.set(anim.endX, anim.endY, anim.endZ);
        this.yaw = anim.endYaw;
        this.pitch = 0;
        if (!anim.doorCloseTriggered) {
          anim.locker.targetAngle = 0;
        }
        this.lockerAnim = null;
      }

      this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, 0, 8, dt);
      this.rollBank = THREE.MathUtils.damp(this.rollBank, 0, 10, dt);
      return;
    }

    this.crouchBlend = THREE.MathUtils.damp(
      this.crouchBlend,
      this.isCrouching && !this.activeHideLocker ? 1 : 0,
      12,
      dt
    );

    if (this.activeHideLocker) {
      this.playerSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }
      this.updateStealthAndNoise(dt, true, false, false);
      const lockerEye =
        this.computeFloorYAt(this.activeHideLocker.insidePos.x, this.activeHideLocker.insidePos.z) + 1.65;
      this.playerPos.x = this.activeHideLocker.insidePos.x;
      this.playerPos.z = this.activeHideLocker.insidePos.z;
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, lockerEye, 12, dt);
      this.clampLookInLocker();
      this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, 0, 8, dt);
      this.rollBank = THREE.MathUtils.damp(this.rollBank, 0, 10, dt);
      return;
    }

    let moveF = this.touchMoveF;
    let moveR = this.touchMoveR;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;

    const len = Math.hypot(moveF, moveR);
    if (len > 1) {
      moveF /= len;
      moveR /= len;
    }

    const wantSprint =
      !this.isCrouching &&
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprinting) &&
      len > 0.1 &&
      !this.sprintExhausted;
    this.playerSprinting = wantSprint;

    if (wantSprint && !this.directorCheatsActive) {
      this.stamina = Math.max(0, this.stamina - dt * 22);
      if (this.stamina <= 0.5) {
        this.sprintExhausted = true;
      }
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 26);
      if (this.sprintExhausted && this.stamina >= 28) {
        this.sprintExhausted = false;
      }
    }

    const speed = wantSprint ? 5.6 : this.isCrouching ? 1.85 : 3.55;
    _forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const dx = (_forwardVec.x * moveF + _rightVec.x * moveR) * speed * dt;
    const dz = (_forwardVec.z * moveF + _rightVec.z * moveR) * speed * dt;
    const ignoreCrawl = this.isCrouching;
    if (this.isPositionBlocked(this.playerPos.x, this.playerPos.z, zone.colliders, ignoreCrawl)) {
      this.ensurePlayerNotBlocked(zone.colliders, ignoreCrawl, false);
    }

    let movedDist = 0;
    const startX = this.playerPos.x;
    const startZ = this.playerPos.z;
    const stepMag = Math.hypot(dx, dz);
    if (stepMag > 0.0001) {
      const targetX = startX + dx;
      const targetZ = startZ + dz;
      const staticFullBlocked = this.isPositionBlocked(targetX, targetZ, zone.colliders, ignoreCrawl);
      const doorHit = !staticFullBlocked
        ? this.findBlockingSwingingDoor(targetX, targetZ, zone.swingingDoors, undefined, startX, startZ)
        : null;

      if (!staticFullBlocked && !doorHit) {
        this.playerPos.x = targetX;
        this.playerPos.z = targetZ;
        movedDist = stepMag;
      } else {
        let slidAlongLeaf = false;
        if (doorHit && doorHit.dist > 1e-4) {
          const nx = (targetX - doorHit.cx) / doorHit.dist;
          const nz = (targetZ - doorHit.cz) / doorHit.dist;
          const tx = -nz;
          const tz = nx;
          const proj = dx * tx + dz * tz;
          if (Math.abs(proj) > 0.0001) {
            const sx = startX + tx * proj;
            const sz = startZ + tz * proj;
            if (
              !this.isWorldPositionBlocked(
                sx,
                sz,
                zone.colliders,
                zone.swingingDoors,
                undefined,
                startX,
                startZ,
                ignoreCrawl
              )
            ) {
              this.playerPos.x = sx;
              this.playerPos.z = sz;
              movedDist = Math.abs(proj);
              slidAlongLeaf = true;
            }
          }
        }

        if (!slidAlongLeaf) {
          if (Math.abs(dx) > 0.0001) {
            const nx = this.playerPos.x + dx;
            if (
              !this.isWorldPositionBlocked(
                nx,
                this.playerPos.z,
                zone.colliders,
                zone.swingingDoors,
                undefined,
                this.playerPos.x,
                this.playerPos.z,
                ignoreCrawl
              )
            ) {
              movedDist += Math.abs(dx);
              this.playerPos.x = nx;
            }
          }
          if (Math.abs(dz) > 0.0001) {
            const nz = this.playerPos.z + dz;
            if (
              !this.isWorldPositionBlocked(
                this.playerPos.x,
                nz,
                zone.colliders,
                zone.swingingDoors,
                undefined,
                this.playerPos.x,
                this.playerPos.z,
                ignoreCrawl
              )
            ) {
              movedDist += Math.abs(dz);
              this.playerPos.z = nz;
            }
          }
        }
      }
    }

    const underCoverNow = this.isUnderCrawlCover();
    if (underCoverNow && !this.wasUnderCrawlCover) {
      const spotKey = `cover_${Math.round(this.playerPos.x)}_${Math.round(this.playerPos.z)}`;
      this.lastUsedHideSpotKey = spotKey;
      this.lastUsedHideSpotPos = { x: this.playerPos.x, z: this.playerPos.z };
      this.hideSpotUses.set(spotKey, (this.hideSpotUses.get(spotKey) ?? 0) + 1);
      this.hideSpotCompromised = this.surgeonDirector.isPlayerCurrentlySpotted();
      if (this.hideSpotCompromised) {
        this.showWhisper('The Surgeon saw you duck under cover!', 3.0);
      }
    } else if (!underCoverNow && this.wasUnderCrawlCover) {
      this.hideSpotCompromised = false;
    }
    this.wasUnderCrawlCover = underCoverNow;
    this.updateStealthAndNoise(dt, underCoverNow, wantSprint, movedDist > 0.0005);

    const targetEyeY = this.computeTargetEyeY();
    if (movedDist > 0.0005) {
      this.bobPhase += dt * (wantSprint ? 13.5 : this.isCrouching ? 6.2 : 8.5);
      this.stepDistAccum += movedDist;
      const stepStride = wantSprint ? 1.75 : this.isCrouching ? 1.05 : 1.35;
      if (this.stepDistAccum >= stepStride) {
        this.stepDistAccum = 0;
        const surface = this.resolveFloorSurface(this.playerPos.x, this.playerPos.z);
        this.audio.playFootstep(
          surface,
          { x: this.playerPos.x, y: this.playerPos.y - GameEngine.STANDING_EYE_HEIGHT, z: this.playerPos.z },
          wantSprint ? 0.36 : this.isCrouching ? 0.08 : 0.22
        );
      }
    }
    const bobOffset =
      movedDist > 0.0005 ? Math.sin(this.bobPhase) * (wantSprint ? 0.048 : this.isCrouching ? 0.016 : 0.028) : 0;
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetEyeY + bobOffset, 12, dt);

    const targetFovOff = wantSprint && !this.isRawVisualsActive() ? 3.5 : 0;
    this.sprintFovOffset = THREE.MathUtils.damp(this.sprintFovOffset, targetFovOff, 8, dt);

    let yawDiff = this.yaw - this.prevYawForBank;
    if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.prevYawForBank = this.yaw;
    const targetBank = this.isRawVisualsActive()
      ? 0
      : THREE.MathUtils.clamp(yawDiff * 1.4, -0.04, 0.04);
    this.rollBank = THREE.MathUtils.damp(this.rollBank, targetBank, 10, dt);
  }

  private updateStealthAndNoise(
    dt: number,
    isHiding: boolean,
    wantSprint: boolean,
    moving: boolean
  ): void {
    if (wantSprint || this.sprintExhausted) {
      this.heavyBreathingTimer = Math.max(this.heavyBreathingTimer, this.sprintExhausted ? 2.4 : 0.8);
    } else {
      this.heavyBreathingTimer = Math.max(0, this.heavyBreathingTimer - dt);
    }

    if (isHiding) {
      const surgeonThreat =
        (this.surgeonDirector.getHauntPhase() === 'active' ||
          this.surgeonDirector.getHauntPhase() === 'appearing') &&
        this.surgeonDirector.getProximityTo(this.playerPos) > 0.25;
      if ((this.flashlightOn || this.heavyTorchOn) && !this.hideSpotCompromised && surgeonThreat) {
        this.hideSpotCompromised = true;
        this.audio.playUiSound('surgeon_alert');
        this.triggerHaptic([50, 30, 80]);
        this.showWhisper('Your light gave away your hiding spot!', 3.6);
      }

      if (this.isHoldingBreath) {
        this.breathHoldDuration += dt;
        this.breathHeartbeatTimer -= dt;
        if (this.breathHeartbeatTimer <= 0) {
          this.breathHeartbeatTimer = 0.68;
          this.audio.playHeartbeat(surgeonThreat ? 0.85 : 0.45);
          this.triggerHaptic(10);
        }
        this.heavyBreathingTimer = Math.max(0, this.heavyBreathingTimer - dt * 2.5);
        this.breathMeter = Math.max(0, this.breathMeter - dt * 16);
        this.breathStabilized = this.breathHoldDuration >= 1.1 && this.heavyBreathingTimer <= 0.1;
        if (this.breathMeter <= 0) {
          this.isHoldingBreath = false;
          this.breathHoldDuration = 0;
          this.breathHeartbeatTimer = 0;
          this.heavyBreathingTimer = 2.6;
          this.audio.playUiSound('breath_gasp');
          this.triggerNoiseSpike(80, this.playerPos);
          this.triggerHaptic([60, 30, 80]);
          if (surgeonThreat) {
            this.hideSpotCompromised = true;
            this.showWhisper('Out of breath! Your gasp echoed into the hall!', 3.4);
          }
        }
      } else {
        this.breathHeartbeatTimer = 0;
        this.breathMeter = Math.min(100, this.breathMeter + dt * 24);
        this.breathStabilized = this.heavyBreathingTimer <= 0.05;
      }
    } else {
      this.isHoldingBreath = false;
      this.breathHoldDuration = 0;
      this.breathHeartbeatTimer = 0;
      this.breathMeter = Math.min(100, this.breathMeter + dt * 28);
      this.breathStabilized = this.heavyBreathingTimer <= 0.05;
    }

    this.noiseSpikeDb = Math.max(0, this.noiseSpikeDb - dt * 22);
    if (this.loudNoiseTimer > 0) {
      this.loudNoiseTimer -= dt;
      if (this.loudNoiseTimer <= 0) {
        this.loudNoisePos = null;
      }
    }

    let baseDb = 28;
    if (isHiding) {
      baseDb = this.isHoldingBreath ? 24 : this.heavyBreathingTimer > 0 ? 56 : 31;
    } else if (wantSprint) {
      baseDb = 68;
    } else if (moving) {
      baseDb = this.isCrouching ? 34 : 44;
    }
    if (!this.isHoldingBreath && this.heavyBreathingTimer > 0) {
      baseDb = Math.max(baseDb, 58);
    }
    const targetDb = Math.max(baseDb, this.noiseSpikeDb);
    this.noiseDb = Math.round(THREE.MathUtils.damp(this.noiseDb, targetDb, 10, dt));
  }

  private updateBatteryAndOptics(dt: number): void {
    if (this.batteryReloading) {
      this.batteryReloadTimer += dt;
      const p = THREE.MathUtils.clamp(this.batteryReloadTimer / this.batteryReloadDuration, 0, 1);
      this.battery = Math.min(100, this.batteryReloadStartPct + p * 100);
      if (p >= 1) {
        this.batteryReloading = false;
        this.batteryReloadTimer = 0;
        this.battery = 100;
        this.spareCells = Math.max(0, this.spareCells - 1);
        this.flashlightOn = this.preReloadFlashlight;
        this.heavyTorchOn = this.preReloadHeavyTorch;
        this.nightVisionOn = this.preReloadNightVision;
        this.audio.playUiSound('battery_load');
        this.triggerHaptic(22);
        this.emitHud();
      }
    } else if (!this.directorCheatsActive && !this.prologueActive && this.generatorOn) {
      const drainMult = DIFFICULTY_CONFIG[this.settings.difficulty].batteryDrainMult;
      const baseDrain =
        (this.flashlightOn ? 1.2 : 0) +
        (this.heavyTorchOn ? 1.9 : 0) +
        (this.nightVisionOn ? 2.4 : 0);
      if (baseDrain > 0) {
        this.battery = Math.max(0, this.battery - baseDrain * drainMult * dt);
        if (this.battery <= 0) {
          this.flashlightOn = false;
          this.heavyTorchOn = false;
          this.nightVisionOn = false;
          this.audio.playUiSound('battery_empty');
          this.triggerHaptic([45, 30, 60]);
          if (this.spareCells > 0) {
            this.reloadBatteryCell();
          } else {
            this.showWhisper('Betamovie battery depleted — find a spare NiCd cell.', 4.0);
            this.emitHud();
          }
        }
      }
    }

    this.zoomLevel = THREE.MathUtils.damp(this.zoomLevel, this.targetZoom, 10, dt);
    const aspect = this.camera.aspect || 1;
    const portraitPad = aspect < 0.85 ? 6 : 0;
    const baseFov = (GameEngine.BASE_FOV + portraitPad) / this.zoomLevel + this.sprintFovOffset;
    if (Math.abs(this.camera.fov - baseFov) > 0.05) {
      this.camera.fov = baseFov;
      this.camera.updateProjectionMatrix();
    }

    const shakeY =
      (this.elevatorRide ? this.elevatorRide.shakeY : 0) +
      (this.loungeGlitchBurst > 0.01 && !this.isRawVisualsActive()
        ? Math.cos(this.elapsed * 64) * 0.012 * this.loungeGlitchBurst
        : 0);
    const shakeRoll =
      (this.elevatorRide ? this.elevatorRide.shakeRoll : 0) +
      (this.loungeGlitchBurst > 0.01 && !this.isRawVisualsActive()
        ? Math.sin(this.elapsed * 51) * 0.018 * this.loungeGlitchBurst
        : 0);
    this.camera.position.set(this.playerPos.x, this.playerPos.y + shakeY, this.playerPos.z);
    this.camera.rotation.set(this.pitch, this.yaw, this.rollBank + shakeRoll);

    this.camera.getWorldDirection(_forwardVec);
    _camRight.crossVectors(_forwardVec, _upVec).normalize();
    _camUp.crossVectors(_camRight, _forwardVec).normalize();
    this.setOffsetHandheldSpotPos(this.camcorderSpot, this.playerPos, _forwardVec, _camRight, _camUp);
    this.camcorderSpillSpot.position.copy(this.playerPos);
    this.heavyTorchSpot.position.copy(this.camcorderSpot.position);
    this.heavyTorchSpill.position.copy(this.playerPos);
    this.nightVisionSpot.position.copy(this.playerPos);
    this.camcorderTarget.position.copy(this.playerPos).addScaledVector(_forwardVec, 8.0);
    this.camcorderFillLight.position.copy(this.playerPos).addScaledVector(_forwardVec, 0.4);
    this.nightVisionFill.position.copy(this.playerPos).addScaledVector(_forwardVec, 0.35);

    // Position the emergency lighter flame slightly forward and low-left of the lens
    this.lighterLight.position
      .copy(this.playerPos)
      .addScaledVector(_forwardVec, 0.52)
      .addScaledVector(_camRight, -0.18)
      .addScaledVector(_camUp, -0.26);

    if (this.camcorderCrashTimer > 0) {
      this.camcorderCrashTimer = Math.max(0, this.camcorderCrashTimer - dt);
    }
    if (this.camcorderCrashBlackout > 0) {
      this.camcorderCrashBlackout = Math.max(0, this.camcorderCrashBlackout - dt * 1.15);
    }

    const crashFlicker =
      this.camcorderCrashTimer > 0.35
        ? 0
        : this.camcorderCrashTimer > 0
          ? Math.sin(this.elapsed * 54) > 0.15
            ? 0.45
            : 0.08
          : 1.0;

    const warnLamp =
      this.hauntPhase === 'warning' && !this.isRawVisualsActive() ? this.warningFlashlightMult : 1.0;
    const lowFactor =
      (this.battery < 10 && !this.directorCheatsActive && this.generatorOn
        ? 0.55 + Math.random() * 0.45
        : 1.0) *
      warnLamp *
      crashFlicker;
    const shadowsOn = this.isRealisticShadowsActive();
    // When shadows are enabled, attenuate unshadowed spill/fill lights so cast silhouettes stay grounded
    this.camcorderSpot.intensity = this.flashlightOn ? (shadowsOn ? 9.4 : 7.8) * lowFactor : 0;
    this.camcorderSpillSpot.intensity = this.flashlightOn ? (shadowsOn ? 0.62 : 2.4) * lowFactor : 0;
    this.camcorderFillLight.intensity = this.flashlightOn
      ? (shadowsOn ? 0.24 : 0.68) * lowFactor
      : this.heavyTorchOn
        ? (shadowsOn ? 0.14 : 0.38) * lowFactor
        : 0;

    this.heavyTorchSpot.intensity = this.heavyTorchOn ? (shadowsOn ? 16.8 : 14.5) * lowFactor : 0;
    this.heavyTorchSpill.intensity = this.heavyTorchOn ? (shadowsOn ? 0.92 : 4.2) * lowFactor : 0;

    // Invisible IR emitter powers realistic NightShot exploration without exposing player stealth
    this.nightVisionSpot.intensity = this.nightVisionOn ? 4.4 * crashFlicker : 0;
    this.nightVisionFill.intensity = this.nightVisionOn ? 0.95 * crashFlicker : 0;

    // Soft warm flickering flame (~6m reach) — reveals nearby doors in total darkness without replacing the flashlight
    const lighterFlicker =
      1.28 +
      Math.sin(this.elapsed * 19.3) * 0.12 +
      Math.sin(this.elapsed * 31.7 + 1.4) * 0.08 +
      (Math.random() - 0.5) * 0.08;
    this.lighterLight.intensity =
      this.lighterOn && !this.activeHideLocker ? Math.max(1.02, lighterFlicker) : 0;
  }

  private resolveObjectiveBearingDeg(): number | null {
    if (
      !this.isPlaying ||
      this.prologueActive ||
      Boolean(this.chapterCard) ||
      this.directorCheatsActive ||
      Boolean(this.activeHideLocker)
    ) {
      return null;
    }

    const readUtilityMemo = this.collectedDiaryIds.has(PART1B_NOTE_IDS.UTILITY_KEY);
    const readLoungeNote = this.collectedDiaryIds.has(PART1B_NOTE_IDS.LOUNGE_KEY);
    const readWard1Notice = this.collectedDiaryIds.has(PART1B_NOTE_IDS.WARD1_LOCK);
    const readPrefix = this.collectedDiaryIds.has(PART1B_NOTE_IDS.CODE_PREFIX);
    const readSuffix = this.collectedDiaryIds.has(PART1B_NOTE_IDS.CODE_SUFFIX);
    const unlockedWard1 =
      this.unlockedDoors.has('door_ward1_enter') || this.solvedPuzzles.has('keypad_ward1');
    const gotLoungeKey =
      this.inventoryKeys.has(SEQ1_KEY_IDS.LOUNGE_117) ||
      this.unlockedDoors.has('swing_doctors_lounge');
    const gotUtilityKey =
      this.inventoryKeys.has('key_utility_plant') ||
      this.inventoryKeys.has(PART1D_NOTE_IDS.UTILITY_KEY_ITEM) ||
      this.collectedDiaryIds.has(PART1D_NOTE_IDS.UTILITY_KEY_ITEM);
    const powerRestored = this.sequence1Flags.has('part1e_power_restored');
    const inpatientUnlocked =
      this.sequence1Flags.has('part1e_inpatient_unlocked') || this.sequence1Completed;
    const readSuitesNotice = this.collectedDiaryIds.has(PART2A_IDS.SUITES_LOCK_NOTE);
    const hasSuitesKey =
      this.hasSuitesKey || this.inventoryKeys.has(PART2A_IDS.SUITES_KEY_ITEM);
    const readSuite4Log = this.collectedDiaryIds.has(PART2D_IDS.SUITE4_LOG_NOTE);

    let target: [number, number] | null = null;

    if (this.zoneId === 'first_floor') {
      if (readSuite4Log) {
        return null;
      } else if (inpatientUnlocked) {
        target = [-16.5, -7.5];
      } else if (gotUtilityKey && !powerRestored) {
        target = [20.85, -4.4];
      } else if (gotLoungeKey && !gotUtilityKey) {
        target = [5.08, -13.47];
      } else if (unlockedWard1 && !gotLoungeKey) {
        target = [-17.4, 5.2];
      } else if (readWard1Notice) {
        if (!readPrefix) {
          target = [12.42, 15.22];
        } else if (!readSuffix) {
          target = [9.85, 3.56];
        } else {
          target = [-17.4, 5.2];
        }
      } else if (readLoungeNote) {
        target = [-17.16, 6.48];
      } else if (readUtilityMemo) {
        target = [2.07, -10.16];
      } else {
        target = [3.35, 5.4];
      }
    } else if (this.zoneId === 'ward_01') {
      if (!gotLoungeKey) {
        target = [8.88, 3.6];
      } else {
        // Point back toward Ward 01 exit door leading to First Floor (1F)
        target = [11.0, -2.7];
      }
    } else if (this.zoneId === 'inpatient_wing') {
      if (readSuite4Log) {
        return null;
      } else if (hasSuitesKey) {
        if (this.inCorridorLoop) {
          target =
            this.loopStage === 4 && !this.loop4FarDoorExitedOnce
              ? [-12.2 + CORRIDOR_3_OFFSET_X, -41.5]
              : [-12.2 + getCorridorOffsetX(this.inCorridorLoop, this.loopStage), -14.8];
        } else {
          target = [-24.58, -30.65];
        }
      } else if (this.inCorridorLoop) {
        if (this.loopStage === 1) {
          target = this.collectedDiaryIds.has(PART2B_IDS.ADMISSION_NOTE)
            ? [-12.2, -41.5]
            : [-15.65, -28.52];
        } else if (this.loopStage === 2) {
          target = this.collectedDiaryIds.has(PART2B_IDS.TRANSFER_NOTE)
            ? [-12.2 + CORRIDOR_2_OFFSET_X, -41.5]
            : [-8.75 + CORRIDOR_2_OFFSET_X, -24.98];
        } else if (this.loopStage === 3) {
          target = this.collectedDiaryIds.has(PART2B_IDS.ALVARO_NOTE)
            ? [-12.2 + CORRIDOR_3_OFFSET_X, -41.5]
            : [-8.75 + CORRIDOR_3_OFFSET_X, -33.98];
        } else if (this.loopStage === 4) {
          target = [-8.75 + CORRIDOR_3_OFFSET_X, -38.5];
        }
      } else if (!readSuitesNotice) {
        target = [-28.55, -15.16];
      } else {
        target = [-12.2, -14.8];
      }
    }

    if (!target) return null;
    return computeObjectiveBearingDeg(
      this.playerPos.x,
      this.playerPos.z,
      this.yaw,
      target[0],
      target[1]
    );
  }

  private updateWorldAnimations(dt: number): void {
    const zone = this.currentZone;
    if (!zone) return;

    for (const d of zone.swingingDoors) {
      const prevAngle = d.currentAngle;
      const nextAngle = THREE.MathUtils.damp(prevAngle, d.targetAngle, 10, dt);
      const angleDelta = Math.abs(nextAngle - prevAngle);
      d.currentAngle = nextAngle;

      if (angleDelta > 0.0004 && !this.elevatorRide && !this.zoneTransition) {
        const ok = this.resolveSwingingDoorPush(d, prevAngle, nextAngle, zone.colliders, zone.swingingDoors);
        if (!ok) {
          d.currentAngle = prevAngle;
        }
      }

      d.pivot.rotation.y = d.baseRotY + d.currentAngle;
      if (d.secondPivot && d.secondBaseRotY !== undefined) {
        d.secondPivot.rotation.y = d.secondBaseRotY - d.currentAngle;
      }

      if (!d.isDouble && Math.abs(d.currentAngle - prevAngle) > 0.0001) {
        const rotY = d.baseRotY + d.currentAngle;
        d.interactable.hitBox.position.set(
          d.pivot.position.x + Math.cos(rotY) * (d.leafWidth * 0.5),
          d.worldPos.y,
          d.pivot.position.z - Math.sin(rotY) * (d.leafWidth * 0.5)
        );
        d.interactable.hitBox.rotation.y = rotY;
      }
    }

    for (const sd of zone.slidingDoors) {
      sd.currentSlide = THREE.MathUtils.damp(sd.currentSlide, sd.targetSlide, 8, dt);
      if (sd.axis === 'z') {
        sd.leftLeaf.position.z = sd.leftClosedCoord - sd.currentSlide;
        if (sd.rightLeaf && sd.rightClosedCoord !== undefined) {
          sd.rightLeaf.position.z = sd.rightClosedCoord + sd.currentSlide;
        }
      } else {
        sd.leftLeaf.position.x = sd.leftClosedCoord - sd.currentSlide;
        if (sd.rightLeaf && sd.rightClosedCoord !== undefined) {
          sd.rightLeaf.position.x = sd.rightClosedCoord + sd.currentSlide;
        }
      }
    }

    for (const locker of zone.hideLockers) {
      locker.currentAngle = THREE.MathUtils.damp(locker.currentAngle, locker.targetAngle, 9, dt);
      locker.doorPivot.rotation.y = -locker.currentAngle;
      const animatingThisLocker = this.lockerAnim?.locker.id === locker.id;
      locker.doorMesh.visible = !(
        locker.occupied &&
        !animatingThisLocker &&
        Math.abs(locker.currentAngle) < 0.35
      );
    }

    if (zone.loungeLocker4) {
      const l4 = zone.loungeLocker4;
      l4.currentAngle = THREE.MathUtils.damp(l4.currentAngle, l4.targetAngle, 7.5, dt);
      l4.doorPivot.rotation.y = l4.currentAngle;
    }

    for (const cup of zone.cupboards) {
      cup.currentAngle = THREE.MathUtils.damp(cup.currentAngle, cup.targetAngle, 10, dt);
      cup.leftDoorPivot.rotation.y = -cup.currentAngle;
      cup.rightDoorPivot.rotation.y = cup.currentAngle;
    }
    const showSlits = Boolean(
      this.activeHideLocker &&
        (!this.lockerAnim ||
          (this.lockerAnim.phase === 'entering' &&
            this.lockerAnim.doorCloseTriggered &&
            Math.abs(this.activeHideLocker.currentAngle) < 0.55))
    );
    this.lockerSlitsBlend = THREE.MathUtils.damp(
      this.lockerSlitsBlend,
      showSlits ? 1 : 0,
      10,
      dt
    );

    const raw = this.isRawVisualsActive();
    const powerOnline = this.generatorOn || this.directorCheatsActive;
    let nearbyLit = false;

    for (const fl of zone.flickerLights) {
      const powerCut1F = zone.zoneId === 'first_floor' && this.firstFloorPowerCut && !fl.isExterior;
      const isSwitchedOff = Boolean(fl.circuitId && this.manuallyOffCircuits.has(fl.circuitId));
      const isInCorridorLoopWing =
        zone.zoneId === 'inpatient_wing' &&
        this.inCorridorLoop &&
        fl.circuitId === 'circuit_patient_wing' &&
        fl.position.z <= -15.5 &&
        fl.position.z >= -42.6;
      const canRunFull =
        !powerCut1F &&
        !fl.permanentlyDead &&
        !isSwitchedOff &&
        (fl.active || isInCorridorLoopWing) &&
        (!fl.requiresGenerator || powerOnline || isInCorridorLoopWing);
      const canEmergencyGlow =
        !powerCut1F &&
        !fl.permanentlyDead &&
        !canRunFull &&
        !isSwitchedOff &&
        (fl.emergencyIntensity ?? 0) > 0;

      if ((fl.buzzCooldown ?? 0) > 0) {
        fl.buzzCooldown = Math.max(0, (fl.buzzCooldown ?? 0) - dt);
      }

      if (!canRunFull && !canEmergencyGlow) {
        fl.currentIntensity = 0;
        if (fl.bulbMat) {
          fl.bulbMat.color.copy(_offBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = 0;
          fl.floorPoolMesh.visible = false;
        }
        continue;
      }

      if (canEmergencyGlow) {
        const w = Math.sin(this.elapsed * (fl.speed * 0.65) + fl.phase);
        const emergMult = 0.9 + w * 0.08;
        fl.currentIntensity = (fl.emergencyIntensity ?? 0.6) * emergMult;
        if (fl.bulbMat) {
          _litBulbColor.setHex(fl.litColorHex ?? 0xf6ebd2).multiplyScalar(0.32 * emergMult);
          fl.bulbMat.color.copy(_litBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = (fl.floorPoolBaseOpacity ?? 0.16) * 0.28 * emergMult;
          fl.floorPoolMesh.visible = fl.floorPoolMat.opacity > 0.005;
        }
        if (fl.currentIntensity > 0.45 && fl.position.distanceTo(this.playerPos) < 11.5) {
          nearbyLit = true;
        }
        continue;
      }

      if ((fl.cutoutTimer ?? 0) > 0) {
        fl.cutoutTimer = Math.max(0, (fl.cutoutTimer ?? 0) - dt);
        fl.currentIntensity = 0;
        if (fl.bulbMat) {
          fl.bulbMat.color.copy(_offBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = 0;
          fl.floorPoolMesh.visible = false;
        }
        if (fl.cutoutTimer === 0 && fl.flickerMode === 'fluorescent') {
          fl.restrikeTimer = 0.3 + Math.random() * 0.45;
        }
        continue;
      }

      if (fl.unstableFlicker && this.isPlaying && !raw) {
        fl.nextCutoutCooldown = (fl.nextCutoutCooldown ?? 16) - dt;
        if (fl.nextCutoutCooldown <= 0) {
          fl.cutoutTimer = 3.2 + Math.random() * 8.3;
          fl.nextCutoutCooldown = 14 + Math.random() * 28;
          if (fl.position.distanceTo(this.playerPos) < 14) {
            this.audio.playSpatialCue('static_pop', fl.position, 0.55);
          }
          fl.currentIntensity = 0;
          if (fl.bulbMat) {
            fl.bulbMat.color.copy(_offBulbColor);
          }
          if (fl.floorPoolMesh && fl.floorPoolMat) {
            fl.floorPoolMat.opacity = 0;
            fl.floorPoolMesh.visible = false;
          }
          continue;
        }

        fl.nextSputterCooldown = (fl.nextSputterCooldown ?? 8) - dt;
        if (fl.nextSputterCooldown <= 0) {
          fl.sputterTimer = 0.28 + Math.random() * 0.58;
          fl.nextSputterCooldown = 4.5 + Math.random() * 13.5 * (fl.ballastHealth ?? 0.7);
        }
      }

      let mult = 1.0;
      const mode = fl.flickerMode ?? (fl.strobePulse ? 'strobe' : fl.steady ? 'steady' : 'fluorescent');

      if (mode === 'strobe' || fl.strobePulse) {
        if (raw) {
          mult = 0.7;
          if (fl.bulbMat) {
            fl.bulbMat.color.setHex(fl.litColorHex ?? 0xff3b30);
          }
        } else {
          const pulse = Math.pow(Math.max(0, Math.sin(this.elapsed * fl.speed)), 6);
          mult = 0.14 + pulse * 0.92;
          if (fl.bulbMat) {
            if (pulse > 0.25) {
              fl.bulbMat.color.setHex(fl.litColorHex ?? 0xff3b30);
            } else {
              fl.bulbMat.color.copy(_strobeOffBulbColor);
            }
          }
        }
      } else if ((fl.restrikeTimer ?? 0) > 0 && !raw) {
        const rem = Math.max(0, (fl.restrikeTimer ?? 0) - dt);
        fl.restrikeTimer = rem;
        const arc =
          Math.sin(this.elapsed * 42 + fl.phase) * 0.45 +
          Math.sin(this.elapsed * 71 + fl.phase * 1.9) * 0.35;
        const warmup = 1.0 - THREE.MathUtils.clamp(rem / 0.8, 0, 1);
        mult = arc > 0.08 ? THREE.MathUtils.clamp(0.45 + warmup * 0.55, 0.2, 1.05) : 0.04;
        if (
          this.isPlaying &&
          (fl.buzzCooldown ?? 0) <= 0 &&
          fl.position.distanceTo(this.playerPos) < 12
        ) {
          this.audio.playSpatialCue('fluorescent_buzz', fl.position, 0.42);
          fl.buzzCooldown = 1.6;
        }
      } else if ((fl.sputterTimer ?? 0) > 0 && !raw) {
        fl.sputterTimer = Math.max(0, (fl.sputterTimer ?? 0) - dt);
        const burst =
          Math.sin(this.elapsed * 37 + fl.phase * 1.4) +
          Math.sin(this.elapsed * 61 + fl.phase * 2.7) * 0.5;
        mult = burst > 0.2 ? 0.84 : burst > -0.35 ? 0.36 : 0.11;
        if (
          mode === 'fluorescent' &&
          this.isPlaying &&
          (fl.buzzCooldown ?? 0) <= 0 &&
          fl.position.distanceTo(this.playerPos) < 12
        ) {
          this.audio.playSpatialCue('fluorescent_buzz', fl.position, 0.36);
          fl.buzzCooldown = 2.2;
        }
      } else if (fl.steady && !fl.unstableFlicker) {
        mult = 1.0;
      } else if (mode === 'incandescent') {
        const sag = Math.sin(this.elapsed * fl.speed * 1.5 + fl.phase) * 0.08;
        const dip = Math.sin(this.elapsed * 7.8 + fl.phase * 1.9) > 0.94 ? 0.72 : 1.0;
        mult = THREE.MathUtils.clamp((0.92 + sag) * dip, 0.55, 1.04);
      } else {
        const health = fl.ballastHealth ?? 0.72;
        const hum =
          Math.sin(this.elapsed * fl.speed * 2.1 + fl.phase) * (0.06 * (1.3 - health)) +
          Math.sin(this.elapsed * 29.5 + fl.phase * 2.3) * (0.035 * (1.4 - health));
        const quickDip = Math.sin(this.elapsed * 13.7 + fl.phase * 3.1) > 0.965 - (1 - health) * 0.06 ? 0.52 : 1.0;
        mult = THREE.MathUtils.clamp((0.96 + hum) * quickDip, 0.32, 1.06);
      }

      if (!raw && this.isPlaying) {
        if (this.hauntPhase === 'warning') {
          // Urgent 25-second warning flicker across the entire zone so the player clearly knows to hide.
          const pDist = fl.position.distanceTo(this.playerPos);
          const wProx = THREE.MathUtils.clamp(1 - pDist / 32.0, 0.45, 1.0);
          const surge =
            Math.sin(this.elapsed * 26.0 + fl.phase * 1.7) +
            Math.cos(this.elapsed * 43.0 + fl.phase * 2.3) * 0.78;
          if (surge > 0.25) {
            mult *= THREE.MathUtils.lerp(1.0, 0.1, wProx);
          } else if (surge < -0.5) {
            mult *= THREE.MathUtils.lerp(1.0, 0.42, wProx * 0.85);
          }
        } else if (this.hauntPhase === 'appearing' || this.hauntPhase === 'active' || this.surgeonDirector.isActiveInScene()) {
          // Sustained flicker across the whole zone while hunting, plus intense drops right around the Surgeon.
          const huntWave =
            Math.sin(this.elapsed * 18.5 + fl.phase * 2.1) +
            Math.cos(this.elapsed * 33.0 + fl.phase * 1.3) * 0.68;
          if (huntWave > 0.42) {
            mult *= 0.28;
          } else if (huntWave < -0.78) {
            mult *= 0.6;
          }
          if (this.surgeonDirector.isActiveInScene()) {
            const sdx = fl.position.x - this.surgeonDirector.position.x;
            const sdz = fl.position.z - this.surgeonDirector.position.z;
            const sdSq = sdx * sdx + sdz * sdz;
            if (sdSq < 9.0 * 9.0) {
              const prox = 1 - Math.sqrt(sdSq) / 9.0;
              const pulse = Math.sin(this.elapsed * 31 + fl.phase) * Math.cos(this.elapsed * 47 + fl.phase);
              if (pulse > 0.18) {
                mult *= THREE.MathUtils.lerp(1.0, 0.12, prox);
              } else {
                mult *= THREE.MathUtils.lerp(1.0, 0.58, prox * 0.65);
              }
            }
          }
        } else if (this.hauntPhase === 'vanishing') {
          const ease = Math.sin(this.elapsed * 9.0 + fl.phase);
          if (ease > 0.72) {
            mult *= 0.68;
          }
        }
      }

      if (this.zoneId === 'inpatient_wing' && fl.position.z <= -15.5 && fl.position.z >= -42.6) {
        const flOx =
          fl.position.x >= -18.4 + CORRIDOR_3_OFFSET_X && fl.position.x <= -6.0 + CORRIDOR_3_OFFSET_X
            ? CORRIDOR_3_OFFSET_X
            : fl.position.x >= -18.4 + CORRIDOR_2_OFFSET_X && fl.position.x <= -6.0 + CORRIDOR_2_OFFSET_X
              ? CORRIDOR_2_OFFSET_X
              : fl.position.x >= -18.4 && fl.position.x <= -6.0
                ? 0
                : null;
        if (flOx !== null) {
          const inMainCorridor =
            fl.position.x >= -13.8 + flOx && fl.position.x <= -10.6 + flOx;
          const isC2Room12 = fl === zone.corridor2Room12Light;
          if (!isC2Room12 && this.inCorridorLoop) {
            mult *= getCorridorLoopLightScale(this.inCorridorLoop, this.loopStage);
            if (inMainCorridor && this.loopStage >= 2) {
              const sputter =
                Math.sin(this.elapsed * (11.5 + this.loopStage * 3.5) + fl.phase * 2.1) +
                Math.cos(this.elapsed * 29.0 + fl.phase * 3.7) * 0.65;
              if (sputter > (this.loopStage >= 4 ? 0.25 : 0.65)) {
                mult *= this.loopStage >= 4 ? 0.14 : 0.28;
              }
            }
          }
        }
      }

      fl.currentIntensity = fl.baseIntensity * mult;
      if (fl.bulbMat && mode !== 'strobe' && !fl.strobePulse) {
        _litBulbColor.setHex(fl.litColorHex ?? 0xf6ebd2).multiplyScalar(0.84);
        const dimBlend = THREE.MathUtils.clamp(1.0 - mult * 0.94, 0, 0.96);
        _finalBulbColor.copy(_litBulbColor).lerp(_offBulbColor, dimBlend);
        fl.bulbMat.color.copy(_finalBulbColor);
      }
      if (fl.floorPoolMesh && fl.floorPoolMat) {
        const poolOpacity = (fl.floorPoolBaseOpacity ?? 0.16) * THREE.MathUtils.clamp(mult, 0, 1.15);
        fl.floorPoolMat.opacity = poolOpacity;
        fl.floorPoolMesh.visible = poolOpacity > 0.005;
      }

      const minNearbyLitIntensity =
        zone.zoneId === 'inpatient_wing' && this.inCorridorLoop ? 0.65 : 2.2;
      if (fl.currentIntensity > minNearbyLitIntensity && fl.position.distanceTo(this.playerPos) < 11.5) {
        nearbyLit = true;
      }
    }

    this.applyPooledZoneLights(zone);

    const isThirdFloorZone =
      this.zoneId === 'third_floor' ||
      this.zoneId === 'third_floor_quarters' ||
      this.zoneId === 'third_floor_solarium';
    const powerCut1FNow = this.zoneId === 'first_floor' && this.firstFloorPowerCut;
    const ambFloor = powerCut1FNow ? 0.0008 : isThirdFloorZone ? Math.max(0.018, this.zoneBaseAmbient) : 0.002;
    const envFloor = powerCut1FNow ? 0.0006 : isThirdFloorZone ? 0.015 : 0.002;
    const targetAmb = raw
      ? 0.38
      : !this.isPlaying
        ? 0.018
        : powerCut1FNow
          ? ambFloor
          : Math.max(ambFloor, nearbyLit ? Math.max(0.014, this.zoneBaseAmbient) : ambFloor);
    const targetEnv = raw
      ? 0.45
      : !this.isPlaying
        ? 0.01
        : powerCut1FNow
          ? envFloor
          : Math.max(envFloor, nearbyLit ? 0.016 : envFloor);
    const ambDampRate = powerCut1FNow ? 16 : 6;
    this.ambientLight.intensity = THREE.MathUtils.damp(this.ambientLight.intensity, targetAmb, ambDampRate, dt);
    this.scene.environmentIntensity = THREE.MathUtils.damp(
      this.scene.environmentIntensity,
      targetEnv,
      ambDampRate,
      dt
    );

    if (this.isPlaying && !this.isPaused && !this.prologueActive) {
      this.hauntCueTimer -= dt;
      if (this.hauntCueTimer <= 0) {
        this.hauntCueTimer = 14 + Math.random() * 14;
        const cues: Array<'drip' | 'pipe_creak' | 'floorboard_creak' | 'metal_scrape'> = [
          'drip',
          'pipe_creak',
          'floorboard_creak',
          'metal_scrape',
        ];
        const cue = cues[Math.floor(Math.random() * cues.length)];
        const ang = Math.random() * Math.PI * 2;
        const dist = 5.5 + Math.random() * 5.5;
        this.audio.playSpatialCue(
          cue,
          {
            x: this.playerPos.x + Math.cos(ang) * dist,
            y: 1.4,
            z: this.playerPos.z + Math.sin(ang) * dist,
          },
          0.48
        );
      }
    }

    if (zone.aquariums.length > 0) {
      const targetPower = powerOnline ? 1 : 0;
      for (const aq of zone.aquariums) {
        aq.powerBlend = THREE.MathUtils.damp(aq.powerBlend, targetPower, 4.5, dt);
        const pb = aq.powerBlend;
        const causticShimmer = 0.94 + Math.sin(this.elapsed * 3.6 + aq.phase) * 0.06;
        aq.light.intensity = pb > 0.004 ? aq.baseLightIntensity * pb * causticShimmer : 0;
        aq.bulbMat.color.copy(_aqOffBulbColor).lerp(_aqOnBulbColor, pb);
        aq.waterMat.color.copy(_aqOffWaterColor).lerp(_aqOnWaterColor, pb);
        aq.waterMat.opacity = THREE.MathUtils.lerp(0.46, 0.19, pb);
        aq.backdropMat.color.copy(_aqOffBackdropColor).lerp(_aqOnBackdropColor, pb);
        for (const cm of aq.coralGlowMats) {
          cm.emissiveIntensity = pb * 0.2;
        }
        aq.waterSurface.position.y = aq.baseSurfaceY + Math.sin(this.elapsed * 2.1 + aq.phase) * 0.004 * pb;
        aq.waterSurface.rotation.z = Math.sin(this.elapsed * 1.6 + aq.phase) * 0.008 * pb;

        if (pb < 0.025) {
          aq.bubbles.visible = false;
        } else {
          aq.bubbles.visible = true;
          const riseHeight = Math.max(0.18, aq.surfaceY - 0.04);
          for (let i = 0; i < aq.bubbleData.length; i++) {
            const b = aq.bubbleData[i];
            const progress = (b.phase + this.elapsed * b.speed) % 1;
            const y = b.baseY + progress * (riseHeight - b.baseY);
            const swayX = Math.sin(this.elapsed * 4.2 + b.wobblePhase + progress * 6.0) * 0.022;
            const swayZ = Math.cos(this.elapsed * 3.7 + b.wobblePhase + progress * 5.0) * 0.018;
            const s = b.scale * (0.72 + progress * 0.48) * pb;
            _aqDummy.position.set(b.baseX + swayX, y, b.baseZ + swayZ);
            _aqDummy.scale.setScalar(s);
            _aqDummy.updateMatrix();
            aq.bubbles.setMatrixAt(i, _aqDummy.matrix);
          }
          aq.bubbles.instanceMatrix.needsUpdate = true;
        }

        if (aq.interactable) {
          aq.interactable.label = powerOnline ? 'Aerated Marine Coral Aquarium' : 'Stagnant Marine Aquarium';
          aq.interactable.subLabel = powerOnline
            ? 'Generator Online — Coral Lighting & Oxygen Aeration Active'
            : 'Dark & Unlit — Requires 1F Generator Power';
        }
      }
    }

    if (zone.particleUniform) {
      zone.particleUniform.value = this.elapsed % 3600;
    }
  }

  private applyPooledZoneLights(zone: BuiltZone): void {
    const refPos = this.camera.position;
    const spotCands = this.spotCandidates;
    const pointCands = this.pointCandidates;
    const shadowedLights = this.shadowedSpotLights;
    spotCands.length = 0;
    pointCands.length = 0;
    shadowedLights.clear();

    const shadowsOn = this.isRealisticShadowsActive();
    const maxSpotDistSq = 24 * 24;
    const maxPointDistSq = 22 * 22;

    for (let i = 0; i < zone.flickerLights.length; i += 1) {
      const fl = zone.flickerLights[i];
      if (fl.currentIntensity <= 0.01) continue;

      if (fl.isSpot) {
        const dSq = fl.position.distanceToSquared(refPos);
        if (dSq <= maxSpotDistSq) {
          const dist = Math.sqrt(dSq);
          const fade = dist <= 18 ? 1 : 1 - (dist - 18) / 6;
          if (fade > 0.01) {
            spotCands.push({ fl, distSq: dSq, fade, shadowScore: dist });
          }
        }
      } else {
        const dSq = fl.position.distanceToSquared(refPos);
        if (dSq <= maxPointDistSq) {
          const dist = Math.sqrt(dSq);
          const fade = dist <= 16 ? 1 : 1 - (dist - 16) / 6;
          const ptInt = fl.currentIntensity * fade;
          if (ptInt > 0.01) {
            pointCands.push({
              pos: fl.position,
              colorHex: fl.colorHex,
              intensity: ptInt,
              distance: fl.distance,
              decay: fl.decay,
              distSq: dSq,
            });
          }
        }
      }
    }

    const slotAssignments: Array<SpotPoolCandidate | null> = new Array(SPOT_POOL_SIZE).fill(null);

    if (shadowsOn && spotCands.length > 0) {
      const shadowMaxDistSq = 16 * 16;
      const eligible: SpotPoolCandidate[] = [];
      const nonShadow: SpotPoolCandidate[] = [];

      for (let i = 0; i < spotCands.length; i += 1) {
        const cand = spotCands[i];
        const fl = cand.fl;
        if (cand.distSq <= shadowMaxDistSq && fl.currentIntensity * cand.fade > 0.22) {
          const dist = Math.sqrt(cand.distSq);
          const inSameRoom = Boolean(
            fl.roomBounds &&
              fl.roomBounds.some(
                (rb) =>
                  refPos.x >= rb.minX &&
                  refPos.x <= rb.maxX &&
                  refPos.z >= rb.minZ &&
                  refPos.z <= rb.maxZ
              )
          );
          const hasLos =
            inSameRoom ||
            this.segmentAabbHitFraction(
              refPos.x,
              refPos.z,
              fl.position.x,
              fl.position.z,
              zone.colliders,
              0
            ) === null;
          const wasShadowSlot =
            this.spotPool[0]?.assignedFl === fl ||
            this.spotPool[1]?.assignedFl === fl ||
            this.spotPool[2]?.assignedFl === fl;

          let score = dist;
          if (inSameRoom) score -= 2.5;
          else if (!hasLos) score += 9.0;
          if (wasShadowSlot) score -= 1.8;
          cand.shadowScore = score;
          eligible.push(cand);
        } else {
          nonShadow.push(cand);
        }
      }

      eligible.sort((a, b) => a.shadowScore - b.shadowScore);
      const chosenShadows = eligible.slice(0, SPOT_SHADOW_COUNT);
      for (let i = SPOT_SHADOW_COUNT; i < eligible.length; i += 1) {
        nonShadow.push(eligible[i]);
      }

      // Preserve existing slot index for continuing shadow casters to prevent shadow-map thrashing
      const remainingChosen: SpotPoolCandidate[] = [];
      for (const cand of chosenShadows) {
        let kept = false;
        for (let slotIdx = 0; slotIdx < SPOT_SHADOW_COUNT; slotIdx += 1) {
          if (!slotAssignments[slotIdx] && this.spotPool[slotIdx]?.assignedFl === cand.fl) {
            slotAssignments[slotIdx] = cand;
            shadowedLights.add(cand.fl);
            kept = true;
            break;
          }
        }
        if (!kept) {
          remainingChosen.push(cand);
        }
      }
      for (const cand of remainingChosen) {
        for (let slotIdx = 0; slotIdx < SPOT_SHADOW_COUNT; slotIdx += 1) {
          if (!slotAssignments[slotIdx]) {
            slotAssignments[slotIdx] = cand;
            shadowedLights.add(cand.fl);
            break;
          }
        }
      }

      nonShadow.sort((a, b) => a.distSq - b.distSq);
      let nsIdx = 0;
      for (let slotIdx = 0; slotIdx < SPOT_POOL_SIZE && nsIdx < nonShadow.length; slotIdx += 1) {
        if (!slotAssignments[slotIdx]) {
          slotAssignments[slotIdx] = nonShadow[nsIdx];
          nsIdx += 1;
        }
      }
    } else {
      if (spotCands.length > SPOT_POOL_SIZE) {
        spotCands.sort((a, b) => a.distSq - b.distSq);
      }
      const activeSpots = Math.min(SPOT_POOL_SIZE, spotCands.length);
      for (let i = 0; i < activeSpots; i += 1) {
        slotAssignments[i] = spotCands[i];
      }
    }

    for (let i = 0; i < SPOT_POOL_SIZE; i += 1) {
      const slot = this.spotPool[i];
      const cand = slotAssignments[i];
      if (cand) {
        const fl = cand.fl;
        const isShadowSlot = shadowsOn && i < SPOT_SHADOW_COUNT && shadowedLights.has(fl);
        slot.assignedFl = fl;
        slot.light.position.copy(fl.position);
        if (fl.targetPos) {
          slot.target.position.copy(fl.targetPos);
        } else {
          slot.target.position.set(fl.position.x, fl.position.y - 3, fl.position.z);
        }
        slot.light.color.setHex(fl.colorHex);
        slot.light.distance = fl.distance;
        slot.light.angle = fl.angle;
        slot.light.penumbra = fl.penumbra;
        slot.light.decay = fl.decay;
        // Compensate gently on shadow-casting fixtures since unshadowed fillPoint & floor pools are attenuated
        slot.light.intensity = fl.currentIntensity * cand.fade * (isShadowSlot ? 1.24 : 1.0);
        slot.light.castShadow = isShadowSlot;
        if (isShadowSlot) {
          const shadowFar = Math.min(11.5, Math.max(4.8, fl.distance * 0.92));
          const targetFocus = THREE.MathUtils.clamp(0.96 / Math.max(0.55, fl.angle), 0.7, 0.96);
          if (
            Math.abs(slot.light.shadow.camera.far - shadowFar) > 0.45 ||
            Math.abs(slot.light.shadow.focus - targetFocus) > 0.03
          ) {
            slot.light.shadow.camera.far = shadowFar;
            slot.light.shadow.focus = targetFocus;
            slot.light.shadow.camera.updateProjectionMatrix();
          }
          if (fl.floorPoolMesh) {
            fl.floorPoolMesh.visible = false;
          }
        }
      } else {
        slot.assignedFl = null;
        slot.light.intensity = 0;
        slot.light.castShadow = false;
      }
    }

    // Add overhead fillPoint bounce lights after shadow assignment so shadowed lamps don't wash out real silhouettes
    for (let i = 0; i < spotCands.length; i += 1) {
      const fl = spotCands[i].fl;
      if (!fl.hasFillPoint || !fl.fillPos) continue;
      const fdSq = fl.fillPos.distanceToSquared(refPos);
      if (fdSq > maxPointDistSq) continue;
      const dist = Math.sqrt(fdSq);
      const fade = dist <= 16 ? 1 : 1 - (dist - 16) / 6;
      const shadowAtten = shadowsOn && shadowedLights.has(fl) ? 0.28 : 1.0;
      const fillInt = fl.currentIntensity * (fl.fillRatio ?? 0.54) * fade * shadowAtten;
      if (fillInt > 0.01) {
        pointCands.push({
          pos: fl.fillPos,
          colorHex: fl.colorHex,
          intensity: fillInt,
          distance: fl.fillDistance ?? 7.5,
          decay: fl.fillDecay ?? 1.5,
          distSq: fdSq,
        });
      }
    }

    if (pointCands.length > POINT_POOL_SIZE) {
      pointCands.sort((a, b) => a.distSq - b.distSq);
    }

    const activePoints = Math.min(POINT_POOL_SIZE, pointCands.length);
    for (let i = 0; i < POINT_POOL_SIZE; i += 1) {
      const pt = this.pointPool[i];
      if (i < activePoints) {
        const cand = pointCands[i];
        pt.position.copy(cand.pos);
        pt.color.setHex(cand.colorHex);
        pt.distance = cand.distance;
        pt.decay = cand.decay;
        pt.intensity = cand.intensity;
      } else {
        pt.intensity = 0;
      }
    }
  }

  private updateInteractionRaycast(): void {
    const zone = this.currentZone;
    if (!zone || this.prologueActive || this.activeHideLocker || this.lockerAnim) {
      this.hoveredInteractable = null;
      return;
    }

    this.raycaster.setFromCamera(_rayCenter, this.camera);
    this.raycaster.layers.set(1);
    const hits = this.raycaster.intersectObjects(zone.interactableHitBoxes, false);
    let found: WorldInteractable | null = null;
    let targetDist = Infinity;
    for (const hit of hits) {
      const obj = hit.object.userData.interactable as WorldInteractable | undefined;
      if (obj && !obj.collected) {
        found = obj;
        targetDist = hit.distance;
        break;
      }
    }

    if (found) {
      if (found.id === 'battery_ward1_under_bed') {
        found.subLabel = this.isCrouching
          ? 'Take Spare Betamovie Battery Cell (+1)'
          : 'Crouch to Reach Under Bedframe';
      }

      const skipBedframeOcclusion = found.id === 'battery_ward1_under_bed' && this.isCrouching;
      if (!skipBedframeOcclusion) {
        let secondaryPivot: THREE.Object3D | undefined;
        if (found.kind === 'swing_door') {
          const door = zone.swingingDoors.find((d) => d.interactable === found);
          secondaryPivot = door?.secondPivot;
        }

        const isSelfOrChild = (obj: THREE.Object3D): boolean => {
          let cur: THREE.Object3D | null = obj;
          while (cur) {
            if (cur === found!.mesh || (secondaryPivot && cur === secondaryPivot)) {
              return true;
            }
            cur = cur.parent;
          }
          return false;
        };

        try {
          this.raycaster.layers.set(0);
          const occHits = this.raycaster.intersectObjects(zone.occluderMeshes, true);
          for (const occHit of occHits) {
            if (occHit.distance >= targetDist - 0.06) break;
            const obj = occHit.object;
            if (obj instanceof THREE.Points) continue;
            if (obj.userData.interactable) continue;
            if (!obj.visible) continue;
            if (isSelfOrChild(obj)) continue;
            found = null;
            break;
          }
        } finally {
          this.raycaster.layers.set(1);
        }
      }
    }

    if (found !== this.hoveredInteractable) {
      this.hoveredInteractable = found;
      this.emitHud();
    }
  }

  private updateAudioBeds(): void {
    this.camera.getWorldDirection(_forwardVec);
    _rightVec.crossVectors(_forwardVec, _upVec).normalize();
    this.audio.updateListener(this.playerPos, _forwardVec, _upVec);
    this.audio.updateAtmosphere(this.zoneId, 0.08, this.nightVisionOn);
  }

  private updateEnvironmentalHorror(dt: number): void {
    const zone = this.currentZone;
    if (!zone) return;

    for (let i = 0; i < zone.babyReflectionMeshes.length; i += 1) {
      const m = zone.babyReflectionMeshes[i];
      const mat = m.material as THREE.MeshBasicMaterial;
      const pulse = 0.1 + 0.18 * Math.abs(Math.sin(this.elapsed * 1.25 + i * 1.7));
      mat.opacity = this.nightVisionOn ? Math.min(0.45, pulse * 1.45) : pulse;
    }

    if (this.hauntPhase === 'warning') {
      // Flashlight stays 100% under player control (never auto-dim or auto-cut)
      this.warningFlashlightMult = 1.0;

      this.warningCueTimer -= dt;
      if (this.warningCueTimer <= 0) {
        this.warningCueTimer = 2.1 + Math.random() * 1.4;
        const angle = this.yaw + (Math.random() - 0.5) * 2.4;
        const dist = 7.5 + Math.random() * 4.5;
        const cuePos = {
          x: this.playerPos.x - Math.sin(angle) * dist,
          y: this.hasCrucifix ? 3.2 : 1.4,
          z: this.playerPos.z - Math.cos(angle) * dist,
        };
        const roll = Math.random();
        if (roll < 0.34) {
          this.audio.playSpatialCue('surgeon_door_check', cuePos, 0.72);
        } else if (roll < 0.68) {
          this.audio.playSpatialCue('surgeon_hum', cuePos, 0.62);
        } else {
          this.audio.playSpatialCue('static_pop', cuePos, 0.58);
        }
      }
    } else {
      this.warningCueTimer = 0.8;
      this.warningFlashlightMult = 1.0;
    }

    if (
      this.zoneId === 'first_floor' &&
      !this.directorCheatsActive &&
      !this.sequence1Flags.has('security_room_entered') &&
      this.playerPos.x >= 11.15 &&
      this.playerPos.x <= 13.85 &&
      this.playerPos.z >= 13.85 &&
      this.playerPos.z <= 16.45
    ) {
      this.sequence1Flags.add('security_room_entered');
      this.audio.playUiSound('elevator_cable_groan');
      this.audio.playUiSound('door_rattle');
      this.triggerNoiseSpike(80, { x: 12.5, z: 13.6 });
      this.triggerHaptic([40, 25, 45]);
      this.manualCutTear = Math.max(this.manualCutTear, 0.2);
      this.showWhisper(
        'Heavy elevator cables groan down the shaft as the security door rattles behind you.',
        4.6
      );
      this.saveCheckpoint();
    }

    if (
      this.zoneId === 'first_floor' &&
      !this.directorCheatsActive &&
      !this.sequence1Flags.has('er_scare_played') &&
      this.playerPos.x >= 20.5 &&
      this.playerPos.x <= 25.8 &&
      this.playerPos.z >= 15.8 &&
      this.playerPos.z <= 20.6
    ) {
      this.sequence1Flags.add('er_scare_played');
      this.audio.playSpatialCue('surgeon_door_check', { x: 25.4, y: 1.4, z: 12.2 }, 0.86);
      this.audio.playSpatialCue('static_pop', { x: 23.6, y: 1.6, z: 17.8 }, 0.72);
      this.manualCutTear = Math.max(this.manualCutTear, 0.24);
      this.showWhisper('Heavy scraping echoes behind the welded ER ambulance doors...', 4.6);
      this.saveCheckpoint();
    }

    if (this.zoneId === 'ward_02' || this.zoneId === 'second_floor' || this.zoneId === 'mental_ward') {
      this.newbornCryTimer -= dt;
      if (this.newbornCryTimer <= 0) {
        this.newbornCryTimer = 20 + Math.random() * 12;
        const cryPos =
          this.zoneId === 'ward_02'
            ? { x: 8.5, y: 1.4, z: 3.5 }
            : this.zoneId === 'second_floor'
              ? { x: 22.0, y: 1.4, z: 10.5 }
              : { x: -4.5, y: 1.4, z: -9.5 };
        this.audio.playSpatialCue('newborn_cry', cryPos, 0.45);
      }
    }
  }

  private getObjectiveWhisper(): string {
    return getSequence1ObjectiveWhisper({
      collectedDiaryIds: this.collectedDiaryIds,
      unlockedDoors: this.unlockedDoors,
      solvedPuzzles: this.solvedPuzzles,
      inventoryKeys: this.inventoryKeys,
      sequence1Flags: this.sequence1Flags,
      sequence1Completed: this.sequence1Completed,
      directorsPass: this.directorCheatsActive,
      hasSuitesKey: this.hasSuitesKey,
      hasCrucifix: this.hasCrucifix || this.hasChapelCrucifix,
    });
  }

  private getOnboardingTip(): OnboardingTipData | null {
    if (this.customOnboardingTip) {
      return this.customOnboardingTip;
    }
    if (this.onboardingStep === 0) {
      return {
        stepLabel: 'GUIDE 1/3',
        title: 'Camcorder Optics & Controls',
        detail: 'Move with Thumbstick, toggle Lamp or IR Night Vision (2x drain), and pinch or tap Zoom to focus.',
      };
    }
    if (this.onboardingStep === 1) {
      return {
        stepLabel: 'GUIDE 2/3',
        title: '3D Leather Notebook & Tasks',
        detail: 'Tap Notebook to inspect Journal Entries, collected Evidence, and active Objectives.',
      };
    }
    if (this.onboardingStep === 2) {
      return {
        stepLabel: 'GUIDE 3/3',
        title: 'Sequence 1: Restore Power',
        detail: 'Check the East Utility Plant (Room 118), inspect Reception notes in 3D, and break into Ward 02 Female.',
      };
    }
    return null;
  }

  private emitHud(): void {
    const meta = ZONE_METADATA[this.zoneId];
    const servicePowerOn = this.solvedPuzzles.has('service_breaker') || this.directorCheatsActive;
    const generatorOn = this.generatorOn || this.directorCheatsActive;
    const autopsyUnlocked = this.solvedPuzzles.has('keypad_autopsy') || this.directorCheatsActive;
    const diaryCategoryCounts = getDiaryCategoryCounts(this.collectedDiaryIds);
    const tasks = buildSequence1Tasks({
      collectedDiaryIds: this.collectedDiaryIds,
      unlockedDoors: this.unlockedDoors,
      solvedPuzzles: this.solvedPuzzles,
      inventoryKeys: this.inventoryKeys,
      sequence1Flags: this.sequence1Flags,
      sequence1Completed: this.sequence1Completed,
      directorsPass: this.directorCheatsActive,
      hasSuitesKey: this.hasSuitesKey,
      hasCrucifix: this.hasCrucifix || this.hasChapelCrucifix,
    });
    const inventoryKeysList = Array.from(this.inventoryKeys);

    const healthPercent =
      this.playerHits >= this.maxPlayerHits
        ? 0
        : this.playerHits === 1
          ? Math.round(
              THREE.MathUtils.clamp(50 + ((18 - this.healRecoveryTimer) / 18) * 50, 50, 99)
            )
          : 100;

    const nextSnapshot: HudSnapshot = {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      pointerLocked: this.pointerLocked,
      zone: this.zoneId,
      zoneTitle: meta.title,
      areaLabel: this.resolveAreaLabel(this.playerPos.x, this.playerPos.z),
      battery: Math.round(this.battery),
      spareCells: this.spareCells,
      flashlightOn: this.flashlightOn,
      hasHeavyTorch: this.hasHeavyTorch || this.directorCheatsActive,
      heavyTorchOn: this.heavyTorchOn,
      nightVisionOn: this.nightVisionOn,
      lighterOn: this.lighterOn,
      lowLightWarning:
        !this.isPlayerInLitRoom() &&
        !this.flashlightOn &&
        !this.heavyTorchOn &&
        !this.lighterOn,
      directorsPass: this.directorsPass,
      directorCheatsActive: this.directorCheatsActive,
      rawVisuals: this.settings.rawVisuals,
      hardwareShadowsSupported: !this.isSoftwareGl,
      zoomLevel: Math.round(this.zoomLevel * 10) / 10,
      stamina: Math.round(this.stamina),
      elapsedTapeSeconds: Math.floor(this.elapsedTapeSeconds),
      targetPrompt: this.activeHideLocker
        ? this.activeHideLocker.label
        : this.hoveredInteractable
          ? this.hoveredInteractable.label
          : null,
      targetSubPrompt: this.activeHideLocker
        ? 'Exit Locker'
        : this.hoveredInteractable?.subLabel
          ? this.hoveredInteractable.subLabel.replace(/\s*\[[A-Z]\]/g, '')
          : null,
      objectiveWhisper: this.getObjectiveWhisper(),
      tasks,
      inventoryKeys: inventoryKeysList,
      sequence1Completed: this.sequence1Completed,
      whisperText: this.activeWhisper,
      collectedDiaryCount: this.collectedDiaryIds.size,
      totalDiaryCount: DIARY_ENTRIES.length,
      diaryCategoryCounts,
      cutBanner: this.cutBanner,
      prologueActive: this.prologueActive,
      prologueCaption: this.prologueCaption,
      chapterCard: this.chapterCard,
      onboardingTip: this.getOnboardingTip(),
      isReloadingBattery: this.batteryReloading,
      batteryReloadProgress: this.batteryReloading
        ? THREE.MathUtils.clamp(this.batteryReloadTimer / this.batteryReloadDuration, 0, 1)
        : 0,
      difficulty: this.settings.difficulty,
      generatorOn,
      servicePowerOn,
      autopsyUnlocked,
      playerHits: this.playerHits,
      maxPlayerHits: this.maxPlayerHits,
      healthPercent,
      bloodVignette: Math.round(this.bloodVignette * 100) / 100,
      isCrouching: this.isCrouching,
      isHiddenInLocker: Boolean(this.activeHideLocker),
      isUnderCover: this.isUnderCrawlCover(),
      isHoldingBreath: this.isHoldingBreath,
      breathMeter: Math.round(this.breathMeter),
      breathStabilized: this.breathStabilized,
      noiseDb: this.noiseDb,
      notebookUnread: this.notebookUnread,
      hauntPhase: this.hauntPhase,
      hauntWarningText: this.hauntWarningText,
      surgeonProximity: Math.round(this.surgeonProximity * 100) / 100,
      hasCrucifix: this.hasCrucifix,
      crucifixHeld: this.crucifixHeld,
      crucifixCooldown: Math.ceil(this.crucifixCooldown),
      crucifixBanishedTimer: Math.ceil(this.crucifixBanishedTimer),
      directorSurgeonMode: this.directorSurgeonMode,
      directorSurgeonChase: this.directorSurgeonChase,
      surgeonOnCeiling: this.surgeonDirector.isOnCeilingNow(),
      inCorridorLoop: this.inCorridorLoop,
      loopStage: this.loopStage,
      hasSuitesKey: this.hasSuitesKey,
      hasChapelCrucifix: this.hasChapelCrucifix,
      objectiveBearingDeg: this.resolveObjectiveBearingDeg(),
    };

    const prev = this.lastHudSnapshot;
    if (prev) {
      let changed = false;
      for (const k of Object.keys(nextSnapshot) as Array<keyof HudSnapshot>) {
        if (k === 'chapterCard') {
          if ((prev.chapterCard?.number ?? null) !== (nextSnapshot.chapterCard?.number ?? null)) {
            changed = true;
            break;
          }
        } else if (k === 'onboardingTip') {
          if (
            (prev.onboardingTip?.stepLabel ?? null) !== (nextSnapshot.onboardingTip?.stepLabel ?? null) ||
            (prev.onboardingTip?.title ?? null) !== (nextSnapshot.onboardingTip?.title ?? null) ||
            (prev.onboardingTip?.detail ?? null) !== (nextSnapshot.onboardingTip?.detail ?? null)
          ) {
            changed = true;
            break;
          }
        } else if (k === 'diaryCategoryCounts') {
          const a = prev.diaryCategoryCounts;
          const b = nextSnapshot.diaryCategoryCounts;
          if (a.log !== b.log || a.map !== b.map || a.picture !== b.picture || a.item !== b.item) {
            changed = true;
            break;
          }
        } else if (k === 'tasks') {
          if (
            prev.tasks.length !== nextSnapshot.tasks.length ||
            prev.tasks.some(
              (t, idx) =>
                t.id !== nextSnapshot.tasks[idx]?.id ||
                t.status !== nextSnapshot.tasks[idx]?.status ||
                t.detail !== nextSnapshot.tasks[idx]?.detail
            )
          ) {
            changed = true;
            break;
          }
        } else if (k === 'inventoryKeys') {
          if (
            prev.inventoryKeys.length !== nextSnapshot.inventoryKeys.length ||
            prev.inventoryKeys.some((keyId, idx) => keyId !== nextSnapshot.inventoryKeys[idx])
          ) {
            changed = true;
            break;
          }
        } else if (prev[k] !== nextSnapshot[k]) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
    }

    this.lastHudSnapshot = nextSnapshot;
    this.callbacks.onHudUpdate(nextSnapshot);
  }

  private handleSurgeonAttackHit(): void {
    if (this.damageInvulnTimer > 0 || this.playerHits >= this.maxPlayerHits) return;
    if (this.activeHideLocker) {
      const rippedLocker = this.activeHideLocker;
      this.activeHideLocker = null;
      this.hideSpotCompromised = false;
      this.lockerAnim = null;
      this.lockerSlitsBlend = 0;
      this.isHoldingBreath = false;
      this.breathHoldDuration = 0;
      rippedLocker.occupied = false;
      rippedLocker.doorMesh.visible = true;
      rippedLocker.targetAngle = 1.82;
      rippedLocker.currentAngle = Math.max(rippedLocker.currentAngle, 1.1);
      rippedLocker.interactable.subLabel = 'Hide Inside Locker';
      const thresh = this.findSafeLockerThreshold(rippedLocker);
      this.playerPos.set(thresh.x, this.computeFloorYAt(thresh.x, thresh.z) + GameEngine.STANDING_EYE_HEIGHT, thresh.z);
    }
    if (this.directorCheatsActive) {
      this.bloodVignette = 0.88;
      this.damageInvulnTimer = 2.6;
      this.manualCutTear = 0.34;
      this.audio.playUiSound('surgeon_hit');
      this.pitch = THREE.MathUtils.clamp(this.pitch + 0.12, -1.32, 1.32);
      this.rollBank = (Math.random() > 0.5 ? 1 : -1) * 0.16;
      this.showWhisper('Director protection absorbed the attack.', 3.2);
      this.emitHud();
      return;
    }
    this.playerHits += 1;
    this.bloodVignette = 1.0;
    this.damageInvulnTimer = 2.4;
    this.healRecoveryTimer = 18.0;
    this.manualCutTear = 0.34;
    this.audio.playUiSound('surgeon_hit');
    this.pitch = THREE.MathUtils.clamp(this.pitch + 0.14, -1.32, 1.32);
    this.rollBank = (Math.random() > 0.5 ? 1 : -1) * 0.18;

    if (this.playerHits >= this.maxPlayerHits) {
      this.audio.stopSpatialRadio(0.05);
      this.disposeRoom8OldManEvent();
      this.setPaused(true);
      this.emitHud();
      this.callbacks.onOpenModal({
        type: 'game_over',
        cause: 'Intercepted by the Wandering Surgeon on Floor 1F.',
      });
      return;
    }

    this.showWhisper(
      'WOUNDED — Hide inside a locker, crawl under a desk/bed unseen, or vanish into darkness!',
      5.0
    );
    this.emitHud();
  }

  private handleSurgeonNonLethalScare(): void {
    this.manualCutTear = 0.42;
    this.audio.playUiSound('surgeon_alert');
    this.pitch = THREE.MathUtils.clamp(this.pitch + 0.12, -1.32, 1.32);
    this.rollBank = (Math.random() > 0.5 ? 1 : -1) * 0.14;
    this.showWhisper('The Surgeon dissolved into static — hide in a locker or under cover next time.', 4.4);
    this.emitHud();
  }

  private openDoorBySurgeon(door: SwingingDoor, enemyPos: THREE.Vector3): void {
    if (door.isOpen || door.locked || door.permanentlyLocked) return;
    door.isOpen = true;
    const swingDir = door.swingDir ?? 1;
    door.targetAngle = 1.54 * swingDir;
    door.collider.active = false;
    door.interactable.subLabel = 'Close Door';
    this.audio.playSpatialCue(
      'surgeon_door_open',
      { x: enemyPos.x, y: 1.4, z: enemyPos.z },
      0.92
    );
  }

  private forceOpenLockerBySurgeon(lockerId: string, enemyPos: THREE.Vector3): void {
    const locker = this.currentZone?.hideLockers.find((l) => l.id === lockerId);
    if (!locker) return;
    locker.doorMesh.visible = true;
    locker.targetAngle = 1.82;
    this.manualCutTear = Math.max(this.manualCutTear, 0.35);
    this.audio.playUiSound('locker_creak');
    this.audio.playSpatialCue(
      'surgeon_door_open',
      { x: enemyPos.x, y: 1.35, z: enemyPos.z },
      0.95
    );
  }

  private updateCombatRecovery(dt: number): void {
    if (this.damageInvulnTimer > 0) {
      this.damageInvulnTimer = Math.max(0, this.damageInvulnTimer - dt);
    }
    if (this.playerHits === 1) {
      this.healRecoveryTimer = Math.max(0, this.healRecoveryTimer - dt);
      if (this.healRecoveryTimer <= 0) {
        this.playerHits = 0;
        this.showWhisper('Bleeding stabilized.', 3.2);
      } else {
        const pulse = 0.36 + Math.sin(this.elapsed * 3.6) * 0.06;
        this.bloodVignette = THREE.MathUtils.damp(this.bloodVignette, pulse, 2.2, dt);
        return;
      }
    }
    if (this.bloodVignette > 0) {
      this.bloodVignette = THREE.MathUtils.damp(this.bloodVignette, 0, 3.2, dt);
      if (this.bloodVignette < 0.01) {
        this.bloodVignette = 0;
      }
    }
  }

  private triggerLoungeBlackoutSequence(): void {
    const zone = this.currentZone;
    this.firstFloorPowerCut = true;
    this.generatorOn = false;
    for (const cid of [
      'circuit_generator',
      'circuit_lobby',
      'circuit_opd',
      'circuit_nurses',
      'circuit_pharmacy',
      'circuit_med',
      'circuit_er',
    ]) {
      this.activeLightSwitches.delete(cid);
    }
    if (zone) {
      for (const em of zone.blackoutEmissives) {
        em.mat.emissiveIntensity = 0;
      }
      for (const sw of zone.lightSwitches) {
        sw.isOn = false;
        sw.leverPivot.rotation.x = -0.55;
        sw.indicatorMat.color.setHex(0x3b2220);
        sw.interactable.subLabel = 'Turn Lights ON';
      }
      for (const fl of zone.flickerLights) {
        if (fl.isExterior) continue;
        fl.active = false;
        fl.cutoutTimer = 0;
        fl.restrikeTimer = 0;
        fl.currentIntensity = 0;
        if (fl.bulbMat) {
          fl.bulbMat.color.copy(_offBulbColor);
        }
        if (fl.floorPoolMesh && fl.floorPoolMat) {
          fl.floorPoolMat.opacity = 0;
          fl.floorPoolMesh.visible = false;
        }
      }
      this.applyPooledZoneLights(zone);
      this.syncCurrentZoneState();
    }

    this.loungeGlitchBurst = 1.0;
    this.loungeGlitchCueCooldown = 0.25;
    this.manualCutTear = Math.max(this.manualCutTear, 0.45);
    this.audio.playUiSound('blackout_collapse');
    this.audio.playSpatialCue('static_pop', { x: -3.26, y: 1.35, z: -14.85 }, 0.65);

    if (zone && zone.zoneId === 'first_floor' && !this.surgeonHuntUnlocked) {
      this.loungeEncounterPhase = 'awaiting_turn';
      this.loungeWakeOrigin.set(this.playerPos.x, this.playerPos.z);
      this.loungeBlackoutElapsed = 0;
      this.surgeonDirector.startLoungeSofaSequence(zone, this.scene, -3.26, -14.85, Math.PI / 2);
      this.hauntPhase = this.surgeonDirector.getHauntPhase();
      this.showWhisper(
        'POWER CUT! Snatch the Ward 02 Key from the Pantry Keybox near the exit — something is on the sofa!',
        5.2
      );
    } else {
      this.showWhisper('File 117-A logged — Power cut across Floor 1F!', 4.0);
    }
  }

  private updateLoungeEncounter(dt: number): void {
    if (this.loungeGlitchBurst > 0) {
      this.loungeGlitchBurst = Math.max(0, this.loungeGlitchBurst - dt * 0.85);
      this.loungeGlitchCueCooldown = Math.max(0, this.loungeGlitchCueCooldown - dt);
      if (this.loungeGlitchBurst > 0.32 && this.loungeGlitchCueCooldown <= 0) {
        this.loungeGlitchCueCooldown = 0.26;
        this.audio.playSpatialCue('static_pop', { x: -3.26, y: 1.35, z: -14.85 }, 0.45);
      }
    }

    if (this.loungeEncounterPhase === 'awaiting_turn') {
      const zone = this.currentZone;
      if (!zone || zone.zoneId !== 'first_floor') {
        this.loungeEncounterPhase = 'idle';
        this.loungeSofaSpawned = false;
        return;
      }
      this.loungeBlackoutElapsed += dt;

      if (!this.loungeSofaSpawned) {
        const dxDoor = 0.8 - this.playerPos.x;
        const dzDoor = -10.5 - this.playerPos.z;
        const distDoor = Math.hypot(dxDoor, dzDoor) || 1;
        this.camera.getWorldDirection(_forwardVec);
        const hLen = Math.hypot(_forwardVec.x, _forwardVec.z) || 1;
        const dotDoor = (_forwardVec.x * dxDoor + _forwardVec.z * dzDoor) / (hLen * distDoor);
        if (dotDoor >= 0.45 && this.playerPos.z <= -10.2) {
          this.loungeSofaSpawned = true;
          this.loungeWakeOrigin.set(this.playerPos.x, this.playerPos.z);
          this.loungeBlackoutElapsed = 0;
          this.surgeonDirector.startLoungeSofaSequence(zone, this.scene, -3.26, -14.85, Math.PI / 2);
          this.hauntPhase = this.surgeonDirector.getHauntPhase();
          this.emitHud();
        }
        return;
      }

      const walkedDist = Math.hypot(
        this.playerPos.x - this.loungeWakeOrigin.x,
        this.playerPos.z - this.loungeWakeOrigin.y
      );

      if (
        this.loungeBlackoutElapsed >= 0.25 &&
        (walkedDist >= 1.5 || this.playerPos.z > -10.2)
      ) {
        this.loungeEncounterPhase = 'standing_up';
        this.loungeGlitchBurst = Math.max(this.loungeGlitchBurst, 0.72);
        this.manualCutTear = Math.max(this.manualCutTear, 0.32);
        this.audio.playUiSound('surgeon_alert');
        this.audio.playSpatialCue('static_pop', { x: -3.26, y: 1.35, z: -14.85 }, 0.85);
        this.surgeonDirector.triggerLoungeStandUp(this.playerPos);
        this.openMajorTip({
          stepLabel: 'HIDE',
          title: 'Stay Out of Sight',
          detail: PART1D_HIDE_NOTICE,
        });
      }
      return;
    }

    if (this.loungeEncounterPhase === 'standing_up') {
      if (this.surgeonDirector.getLoungeSequencePhase() === 'none') {
        this.loungeEncounterPhase = 'active_chase';
        this.saveCheckpoint();
        this.emitHud();
      }
      return;
    }

    if (this.loungeEncounterPhase === 'active_chase') {
      if (this.surgeonDirector.getHauntPhase() === 'dormant') {
        this.loungeEncounterPhase = 'idle';
        this.loungeSofaSpawned = false;
        this.surgeonHuntUnlocked = false;
        this.surgeonDirector.setHuntUnlocked(false);
        this.audio.updateAtmosphere(this.zoneId, 0.08, this.nightVisionOn);
        this.collectedDiaryIds.add(PART1D_NOTE_IDS.LOUNGE_SURGEON_JOURNAL);
        this.notebookUnread = true;
        this.sequence1Flags.add('part1d_surgeon_resolved');
        this.saveCheckpoint();
        this.showWhisper('Unlock the Utility Plant and restore the generators.', 5.4);
        this.emitHud();
      }
    }
  }

  // Part 1E Patient Wing unlock line is subtitle-only until a separate Blake recording is added.

  private updateGeneratorCrank(dt: number): void {
    const zone = this.currentZone;
    if (!zone || this.generatorOn || this.directorCheatsActive || !this.interactHoldActive) {
      if (this.crankHoldProgress > 0) {
        this.crankHoldProgress = 0;
        const genItem = zone?.interactables.find((i) => i.id === 'gen_main');
        if (genItem) {
          genItem.subLabel = `Hold Interact to Crank Starter (${this.generatorCranks}/3)`;
        }
      }
      return;
    }

    const genItem = this.hoveredInteractable;
    if (!genItem || genItem.kind !== 'generator') {
      this.crankHoldProgress = 0;
      return;
    }

    this.crankHoldProgress += dt / 0.95;
    const pct = Math.min(100, Math.round(this.crankHoldProgress * 100));
    genItem.subLabel = `Cranking Starter (${this.generatorCranks}/3 · ${pct}%)...`;

    if (this.crankHoldProgress < 1) {
      return;
    }

    this.crankHoldProgress = 0;
    this.interactHoldActive = false;
    this.generatorCranks += 1;
    this.lastCrankCompleteTime = this.elapsed;

    if (this.generatorCranks < 3) {
      this.audio.playUiSound('generator_crank');
      const spikeDb = this.generatorCranks === 1 ? 82 : 85;
      const haptic: number[] = this.generatorCranks === 1 ? [35, 20, 45] : [55, 25, 70];
      this.triggerNoiseSpike(spikeDb, genItem.mesh.position);
      this.triggerHaptic(haptic);
      genItem.subLabel = `Hold Interact to Crank Starter (${this.generatorCranks}/3)`;
      this.showWhisper(
        `Crank ${this.generatorCranks}/3 complete — hold Interact again.`,
        3.6
      );
      this.saveCheckpoint();
      this.emitHud();
      return;
    }

    // Crank 3: diesel generator catches and restores unstable interior power
    this.audio.playUiSound('generator_roar');
    this.triggerNoiseSpike(88, genItem.mesh.position);
    this.triggerHaptic([85, 35, 130]);
    this.generatorOn = true;
    this.firstFloorPowerCut = false;
    this.sequence1Flags.add('part1e_power_restored');
    this.activeLightSwitches.add('circuit_generator');
    this.activeLightSwitches.add('circuit_lobby');
    this.manuallyOffCircuits.delete('circuit_generator');
    this.manuallyOffCircuits.delete('circuit_lobby');

    for (const em of zone.blackoutEmissives) {
      em.mat.emissiveIntensity = em.litIntensity;
    }
    for (const sw of zone.lightSwitches) {
      if (sw.circuitId === 'circuit_lobby' || sw.circuitId === 'circuit_generator') {
        sw.isOn = true;
        sw.leverPivot.rotation.x = 0.55;
        sw.indicatorMat.color.setHex(0xf5ecd5);
        sw.interactable.subLabel = 'Turn Lights OFF';
      } else if (!sw.requiresBreakerId || this.solvedPuzzles.has(sw.requiresBreakerId)) {
        sw.indicatorMat.color.setHex(0x3b2220);
      }
    }
    for (const fl of zone.flickerLights) {
      if (
        !fl.permanentlyDead &&
        !fl.isExterior &&
        (fl.circuitId === 'circuit_generator' || fl.circuitId === 'circuit_lobby' || !fl.circuitId)
      ) {
        fl.active = true;
        fl.unstableFlicker = true;
        fl.cutoutTimer = 0;
        if (fl.flickerMode === 'fluorescent') {
          fl.restrikeTimer = 0.25 + Math.random() * 0.55;
        }
      }
    }

    this.collectedDiaryIds.add(PART1E_NOTE_IDS.POWER_GRID_JOURNAL);
    this.notebookUnread = true;
    this.surgeonHuntUnlocked = true;
    this.surgeonDirector.setHuntUnlocked(true);
    this.syncCurrentZoneState();
    this.openMajorTip({
      stepLabel: 'UNSTABLE GRID',
      title: PART1E_GRID_WARNING_TITLE,
      detail: PART1E_GRID_WARNING_BODY,
    });
    this.saveCheckpoint();
  }

  private updateUtilityExitTrigger(): void {
    if (this.zoneId !== 'first_floor') return;
    if (this.playerPos.x >= 20.0 && this.playerPos.z >= -4.8 && this.playerPos.z <= 2.4) {
      this.sequence1Flags.add('entered_utility_plant');
    }
    if (
      (this.generatorOn || this.directorCheatsActive) &&
      this.sequence1Flags.has('part1e_power_restored') &&
      !this.sequence1Flags.has('part1e_inpatient_unlocked') &&
      this.playerPos.x <= 19.3
    ) {
      this.sequence1Flags.add('part1e_inpatient_unlocked');
      this.unlockedDoors.add('door_inpatient_enter');
      const inpatientDoor = this.currentZone?.interactables.find(
        (i) => i.id === 'door_inpatient_enter'
      );
      if (inpatientDoor) {
        inpatientDoor.subLabel = 'Enter Patient Wing';
      }
      this.audio.playUiSound('mag_bolt_clunk');
      this.triggerHaptic([40, 25, 65]);
      this.showWhisper(PART1E_INPATIENT_VO, 11.0);
      this.saveCheckpoint();
      this.emitHud();
    }
  }

  private releaseElizabethVoiceLock(): void {
    const ev = this.ward1ElizabethEvent;
    if (!ev || ev.phase !== 'playing_voice') return;
    ev.phase = 'awaiting_look';
    ev.voiceFailSafeTimer = 0;
    this.emitHud();
  }

  private disposeWard1ElizabethEvent(preserveJournalOnExit: boolean): void {
    const ev = this.ward1ElizabethEvent;
    if (!ev) return;
    const wasPlayingVoice = ev.phase === 'playing_voice';
    if (preserveJournalOnExit && !this.collectedDiaryIds.has(PART1C_NOTE_IDS.WARD1_ELIZABETH_JOURNAL)) {
      this.collectedDiaryIds.add(PART1C_NOTE_IDS.WARD1_ELIZABETH_JOURNAL);
      this.notebookUnread = true;
    }
    ev.entity.parent?.remove(ev.entity);
    ev.entity.traverse((child) => {
      if (child instanceof THREE.Mesh && child.userData.isElizabethFallback) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) {
          child.material.dispose();
        }
      }
    });
    if (wasPlayingVoice) {
      // Only stop audio on hard reset/exit while locked; never fade during normal encounter
      this.audio.stopVoice('elizabeth_ward1', 0);
    }
    this.ward1ElizabethEvent = null;
  }

  private playElizabethWard1Voice(worldPos: { x: number; y: number; z: number }): void {
    this.audio.playVoice('elizabeth_ward1', {
      volume: 1.15,
      fadeInSec: 0,
      worldPos,
      onEnded: () => {
        this.releaseElizabethVoiceLock();
      },
      onError: () => {
        this.releaseElizabethVoiceLock();
      },
    });
  }

  private triggerWard1ElizabethSequence(): void {
    const zone = this.currentZone;
    if (!zone || zone.zoneId !== 'ward_01') return;
    this.sequence1Flags.add('ward1_elizabeth_triggered');

    this.loungeGlitchBurst = 1.0;
    this.manualCutTear = Math.max(this.manualCutTear, 0.48);
    this.audio.dropAmbientMomentarily(1.4, 1.45);

    const anchorYaw = this.yaw;
    const anchorPitch = this.pitch;

    this.camera.getWorldDirection(_forwardVec);
    let backX = -_forwardVec.x;
    let backZ = -_forwardVec.z;
    const backLen = Math.hypot(backX, backZ);
    if (backLen < 0.001) {
      backX = -1;
      backZ = 0;
    } else {
      backX /= backLen;
      backZ /= backLen;
    }

    let spawnX = THREE.MathUtils.clamp(this.playerPos.x + backX * 2.4, -10.0, 10.0);
    let spawnZ = THREE.MathUtils.clamp(this.playerPos.z + backZ * 2.4, -4.4, 4.4);
    const candidateDists = [2.4, 2.0, 2.9, 1.7, 3.3];
    const candidateAngles = [0, 0.35, -0.35, 0.7, -0.7];
    outer: for (const ang of candidateAngles) {
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const dirX = backX * cosA - backZ * sinA;
      const dirZ = backX * sinA + backZ * cosA;
      for (const dist of candidateDists) {
        const cx = THREE.MathUtils.clamp(this.playerPos.x + dirX * dist, -10.0, 10.0);
        const cz = THREE.MathUtils.clamp(this.playerPos.z + dirZ * dist, -4.4, 4.4);
        if (
          !this.isWorldPositionBlocked(
            cx,
            cz,
            zone.colliders,
            zone.swingingDoors,
            undefined,
            cx,
            cz,
            false
          )
        ) {
          spawnX = cx;
          spawnZ = cz;
          break outer;
        }
      }
    }

    const entity = new THREE.Group();
    entity.position.set(spawnX, 0, spawnZ);
    entity.rotation.y = Math.atan2(this.playerPos.x - spawnX, this.playerPos.z - spawnZ);

    const template = getLoadedModelSync(ELIZABETH_MODEL_URL);
    if (template) {
      const clone = instantiateModelClone(template, {
        castShadow: true,
        receiveShadow: true,
      });
      entity.add(clone);
    } else {
      const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.9 });
      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, 1.5, 10),
        fallbackMat
      );
      fallback.position.y = 0.75;
      fallback.castShadow = true;
      fallback.receiveShadow = true;
      fallback.userData.isElizabethFallback = true;
      entity.add(fallback);
      void loadModelTemplate(ELIZABETH_MODEL_URL, DEFAULT_ELIZABETH_OPTIONS).then((tpl) => {
        if (!tpl || !this.ward1ElizabethEvent || this.ward1ElizabethEvent.entity !== entity) return;
        entity.remove(fallback);
        fallback.geometry.dispose();
        fallbackMat.dispose();
        const clone = instantiateModelClone(tpl, {
          castShadow: true,
          receiveShadow: true,
        });
        entity.add(clone);
      });
    }

    zone.root.add(entity);
    const basePos = new THREE.Vector3(spawnX, 0, spawnZ);
    const spawnPos = basePos.clone();
    this.ward1ElizabethEvent = {
      phase: 'playing_voice',
      entity,
      basePos,
      pos: spawnPos,
      anchorYaw,
      anchorPitch,
      lookHoldTimer: 0,
      voiceSpoken: true,
      voiceFailSafeTimer: 29.5,
    };

    this.audio.playSpatialCue('static_pop', { x: spawnX, y: 1.35, z: spawnZ }, 0.85);
    this.audio.playSpatialCue('entity_breath', { x: spawnX, y: 1.3, z: spawnZ }, 0.78);
    this.playElizabethWard1Voice({ x: spawnX, y: 1.3, z: spawnZ });
    this.showWhisper(ELIZABETH_WARD1_VOICE_LINE, 30.0);
  }

  private updateWard1ElizabethEvent(dt: number): void {
    const ev = this.ward1ElizabethEvent;
    const zone = this.currentZone;
    if (!ev || !zone || zone.zoneId !== 'ward_01') return;

    if (ev.phase === 'playing_voice') {
      ev.voiceFailSafeTimer -= dt;
      if (ev.voiceFailSafeTimer <= 0) {
        this.releaseElizabethVoiceLock();
      }
      return;
    }

    this.camera.getWorldDirection(_forwardVec);
    const dx = ev.pos.x - this.playerPos.x;
    const dy = ev.pos.y + 1.15 - this.playerPos.y;
    const dz = ev.pos.z - this.playerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.001) return;

    const dot =
      (_forwardVec.x * dx + _forwardVec.y * dy + _forwardVec.z * dz) / dist;

    if (dot >= 0.9) {
      ev.phase = 'locking_gaze';
      ev.lookHoldTimer += dt;
      if (ev.lookHoldTimer >= 0.5) {
        this.loungeGlitchBurst = 1.0;
        this.manualCutTear = Math.max(this.manualCutTear, 0.55);
        this.audio.playSpatialCue(
          'static_pop',
          { x: ev.pos.x, y: 1.35, z: ev.pos.z },
          0.95
        );
        this.audio.playUiSound('static_pulse');
        this.triggerHaptic([60, 40, 120]);

        ev.entity.parent?.remove(ev.entity);
        ev.entity.traverse((child) => {
          if (child instanceof THREE.Mesh && child.userData.isElizabethFallback) {
            child.geometry.dispose();
            if (child.material instanceof THREE.Material) {
              child.material.dispose();
            }
          }
        });
        this.ward1ElizabethEvent = null;

        // Nudge a nearby wheelchair ~2 inches (0.05 m) if present
        let nearestWheelchair: THREE.Object3D | null = null;
        let nearestDist = Infinity;
        for (const wc of zone.displaceableProps) {
          const d = Math.hypot(wc.position.x - this.playerPos.x, wc.position.z - this.playerPos.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestWheelchair = wc;
          }
        }
        if (nearestWheelchair) {
          nearestWheelchair.position.x += 0.04;
          nearestWheelchair.position.z += 0.03;
          nearestWheelchair.rotation.y += 0.05;
          this.audio.playSpatialCue(
            'metal_scrape',
            {
              x: nearestWheelchair.position.x,
              y: 0.4,
              z: nearestWheelchair.position.z,
            },
            0.55
          );
        }

        this.collectedDiaryIds.add(PART1C_NOTE_IDS.WARD1_ELIZABETH_JOURNAL);
        this.notebookUnread = true;
        this.showWhisper('Elizabeth...?', 4.2);
        this.saveCheckpoint();
        this.emitHud();
      }
    } else if (ev.phase === 'locking_gaze') {
      ev.lookHoldTimer = Math.max(0, ev.lookHoldTimer - dt * 0.5);
      if (ev.lookHoldTimer <= 0) {
        ev.phase = 'awaiting_look';
      }
    }
  }

  private scheduleIdleAutosave(): void {
    if (this.playerHits > 0 && this.surgeonDirector.state === 'chase') {
      return;
    }
    const win = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(() => {
        if (!this.disposed && this.isPlaying) {
          this.saveCheckpoint();
        }
      }, { timeout: 2000 });
    } else {
      window.setTimeout(() => {
        if (!this.disposed && this.isPlaying) {
          this.saveCheckpoint();
        }
      }, 0);
    }
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;

      if (this.isDocumentHidden) {
        this.frameId = window.setTimeout(tick, 250);
        return;
      }

      const dt = Math.min(this.clock.getDelta(), 0.08);
      this.elapsed += dt;

      if (!this.isPlaying) {
        // Live Start Screen framing the Goddess Statue (0, 1.5, 11.8) & Wretchwood Banner (-2.35, 1.4, 12.25)
        const aspect = this.camera.aspect || 1;
        const isPortrait = aspect < 0.88;
        const targetFov = isPortrait
          ? THREE.MathUtils.clamp(70 / Math.max(0.76, aspect * 1.1), 70, 86)
          : 62;
        if (Math.abs(this.camera.fov - targetFov) > 0.1) {
          this.camera.fov = targetFov;
          this.camera.updateProjectionMatrix();
        }
        const camZ = isPortrait ? 17.25 : 16.15;
        const cx = -1.08 + Math.sin(this.elapsed * 0.22) * 0.22;
        const cy = isPortrait ? 1.72 : 1.62;
        const tx = -1.06;
        const ty = isPortrait ? 1.52 : 1.46;
        const tz = 11.95;

        this.camera.position.set(cx, cy, camZ);
        const dx = tx - cx;
        const dy = ty - cy;
        const dz = tz - camZ;
        const titleYaw = Math.atan2(-dx, -dz);
        const titlePitch = Math.atan2(dy, Math.hypot(dx, dz));
        this.camera.rotation.set(titlePitch, titleYaw, 0);

        this.camcorderTarget.position.set(tx, ty, tz);
        this.camcorderSpot.position.set(cx + 0.35, cy + 0.45, camZ - 0.55);
        this.camcorderSpillSpot.position.copy(this.camera.position);
        this.camcorderSpot.intensity = 9.8;
        this.camcorderSpillSpot.intensity = 3.2;
        this.camcorderFillLight.position.set(-1.05, 2.35, 14.35);
        this.camcorderFillLight.intensity = 1.75;
        this.heavyTorchSpot.position.set(1.65, 2.75, 13.75);
        this.heavyTorchSpot.intensity = 6.2;
        this.heavyTorchSpill.position.set(-2.45, 2.35, 14.1);
        this.heavyTorchSpill.intensity = 2.8;

        this.updateCrucifixRig(dt);
        this.updateWorldAnimations(dt);
        this.needsPausedRender = true;
      } else if (!this.isPaused && !this.tipPaused) {
        this.needsPausedRender = true;
        if (this.prologueActive) {
          this.prologueTimer += dt;
          const p = THREE.MathUtils.clamp(this.prologueTimer / 3.2, 0, 1);
          this.camera.position.set(0, GameEngine.STANDING_EYE_HEIGHT, 17.1);
          this.camera.rotation.set(THREE.MathUtils.lerp(-0.14, 0, p), 0, 0);
          this.camera.getWorldDirection(_forwardVec);
          _camRight.crossVectors(_forwardVec, _upVec).normalize();
          _camUp.crossVectors(_camRight, _forwardVec).normalize();
          this.setOffsetHandheldSpotPos(
            this.camcorderSpot,
            this.camera.position,
            _forwardVec,
            _camRight,
            _camUp
          );
          this.camcorderSpillSpot.position.copy(this.camera.position);
          this.camcorderTarget.position.copy(this.camera.position).addScaledVector(_forwardVec, 6);
          this.camcorderFillLight.position.copy(this.camera.position).addScaledVector(_forwardVec, 0.4);
          this.camcorderSpot.intensity = this.flashlightOn ? 7.8 : 0;
          this.camcorderSpillSpot.intensity = this.flashlightOn ? 2.4 : 0;
          this.camcorderFillLight.intensity = this.flashlightOn ? 1.05 : 0;
          this.heavyTorchSpot.intensity = 0;
          this.heavyTorchSpill.intensity = 0;
          this.updateWorldAnimations(dt);
          this.updateAudioBeds();
          const nextCaption = getPrologueSubtitleForTime(this.prologueTimer);
          if (nextCaption !== this.prologueCaption) {
            this.prologueCaption = nextCaption;
            this.emitHud();
          }
          if (!this.prologueDripTriggered && this.prologueTimer >= 4.2) {
            this.prologueDripTriggered = true;
            this.audio.playSpatialCue('drip', { x: 2.1, y: 2.1, z: 12.6 }, 0.65);
          }
          if (this.prologueTimer >= 42.5) {
            this.skipPrologue(false);
          }
        } else {
          this.elapsedTapeSeconds += dt;
          if (this.elevatorRide) {
            const ride = this.elevatorRide;
            ride.timer += dt;
            if (!ride.humPlayed && ride.timer >= 0.25) {
              ride.humPlayed = true;
              this.audio.playUiSound('elevator_hum');
            }
            if (!this.isRawVisualsActive() && ride.timer >= 0.22 && ride.timer < 1.78) {
              const env = Math.sin(
                THREE.MathUtils.clamp((ride.timer - 0.22) / 1.56, 0, 1) * Math.PI
              );
              ride.shakeY = Math.sin(ride.timer * 32) * 0.015 * env;
              ride.shakeRoll = Math.cos(ride.timer * 21) * 0.005 * env;
            } else {
              ride.shakeY = 0;
              ride.shakeRoll = 0;
            }
            if (!ride.switched && ride.timer >= 1.35) {
              ride.switched = true;
              this.loadZone(ride.targetZone, false);
              this.playerPos.set(ride.destPos[0], ride.destPos[1], ride.destPos[2]);
              this.yaw = ride.destYaw;
              this.pitch = 0;
              if (this.currentZone) {
                this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
              }
              this.camera.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
              this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
              this.manualCutTear = 0.26;
              this.audio.playUiSound('elevator_chime');
              const destDoor = this.currentZone?.slidingDoors.find((d) => d.id === ride.destDoorId);
              if (destDoor) {
                destDoor.isOpen = false;
                destDoor.currentSlide = 0;
                destDoor.targetSlide = 0;
                destDoor.collider.active = true;
              }
              if (ride.triggerChapter) {
                this.triggerChapterCard(ride.targetZone);
              }
              this.cutBanner = ride.bannerText;
              this.cutBannerTimer = 2.0;
              this.saveCheckpoint();
              this.emitHud();
            }
            if (ride.switched && !ride.doorOpened && ride.timer >= 1.62) {
              ride.doorOpened = true;
              const destDoor = this.currentZone?.slidingDoors.find((d) => d.id === ride.destDoorId);
              if (destDoor) {
                destDoor.isOpen = true;
                destDoor.targetSlide = destDoor.slideDist;
                destDoor.collider.active = false;
                destDoor.interactable.subLabel =
                  ride.destDoorId.includes('service_elevator')
                    ? 'Close Freight Gates'
                    : 'Close Elevator Doors';
              }
              this.audio.playUiSound('elevator_gate');
            }
            if (ride.timer >= ride.duration) {
              const whisper = ride.arrivalWhisper;
              this.elevatorRide = null;
              this.showWhisper(whisper);
            }
            this.updateBatteryAndOptics(dt);
            this.updateWorldAnimations(dt);
            this.updateAudioBeds();
          } else if (this.zoneTransition) {
            const tr = this.zoneTransition;
            tr.timer += dt;
            if (tr.phase === 'out' && tr.timer >= tr.durationOut) {
              this.loadZone(tr.targetZone, !tr.targetPos);
              if (tr.targetPos) {
                this.playerPos.copy(tr.targetPos);
                this.yaw = tr.targetYaw ?? 0;
                this.pitch = 0;
                if (this.currentZone) {
                  this.surgeonDirector.resetToSafeDistance(this.currentZone, this.playerPos, this.settings.difficulty);
                }
              }
              this.camera.position.copy(this.playerPos);
              this.camera.rotation.set(this.pitch, this.yaw, this.rollBank);
              if (tr.cutBannerText) {
                this.cutBanner = tr.cutBannerText;
                this.cutBannerTimer = 2.0;
              }
              if (tr.triggerChapter) {
                this.triggerChapterCard(tr.targetZone);
              }
              if (tr.whisperText) {
                this.showWhisper(tr.whisperText);
              }
              this.manualCutTear = 0.2;
              this.saveCheckpoint();
              this.emitHud();
              tr.phase = 'in';
              tr.timer = 0;
            } else if (tr.phase === 'in' && tr.timer >= tr.durationIn) {
              this.zoneTransition = null;
              this.emitHud();
            }
            this.updateBatteryAndOptics(dt);
            this.updateWorldAnimations(dt);
            this.updateAudioBeds();
          } else {
            if (this.crucifixCooldown > 0) {
              this.crucifixCooldown = Math.max(0, this.crucifixCooldown - dt);
            }
            if (this.crucifixBanishedTimer > 0) {
              this.crucifixBanishedTimer = Math.max(0, this.crucifixBanishedTimer - dt);
            }
            this.updatePlayer(dt);
            this.updateBatteryAndOptics(dt);
            this.updateCrucifixRig(dt);
            this.updateWorldAnimations(dt);
            this.updateEnvironmentalHorror(dt);
            this.updateCombatRecovery(dt);
            this.updateLoungeEncounter(dt);
            this.updateGeneratorCrank(dt);
            this.updateUtilityExitTrigger();
            this.updateWard1ElizabethEvent(dt);
            this.updateCorridorLoop(dt);

            if (this.currentZone && this.playerHits < this.maxPlayerHits) {
              _surgeonLookDir.x = -Math.sin(this.yaw);
              _surgeonLookDir.z = -Math.cos(this.yaw);
              const lockerTarget = this.activeHideLocker
                ? {
                    id: this.activeHideLocker.id,
                    worldPos: {
                      x: this.activeHideLocker.worldPos.x,
                      z: this.activeHideLocker.worldPos.z,
                    },
                    standPos: {
                      x: this.activeHideLocker.exitPos.x,
                      z: this.activeHideLocker.exitPos.z,
                    },
                    lookPos: {
                      x: this.activeHideLocker.worldPos.x,
                      z: this.activeHideLocker.worldPos.z,
                    },
                  }
                : null;
              this.surgeonDirector.update({
                dt,
                elapsed: this.elapsed,
                zone: this.currentZone,
                playerPos: this.playerPos,
                playerLookDir: _surgeonLookDir,
                playerSprinting: this.playerSprinting,
                playerCrouching: this.isCrouching,
                playerHidden: Boolean(this.activeHideLocker) || this.isUnderCrawlCover(),
                playerUnderBed: !this.activeHideLocker && this.isUnderCrawlCover(),
                playerInvisible: this.directorCheatsActive && !this.directorSurgeonChase,
                hideCompromised: this.hideSpotCompromised,
                playerNoiseDb: this.noiseDb,
                loudNoisePos: this.loudNoisePos,
                activeLocker: lockerTarget,
                repeatedHideSpotCount: this.lastUsedHideSpotKey
                  ? (this.hideSpotUses.get(this.lastUsedHideSpotKey) ?? 0)
                  : 0,
                lastUsedHideSpotPos: this.lastUsedHideSpotPos,
                flashlightOn: this.flashlightOn,
                heavyTorchOn: this.heavyTorchOn,
                allowCeilingHunt: this.directorCheatsActive
                  ? this.directorSurgeonMode === 'ceiling'
                  : this.hasCrucifix,
                allowAnyZone: this.directorCheatsActive,
                isSoftwareGl: this.isSoftwareGl,
                allowGhostShadow: this.isRealisticShadowsActive(),
                pauseStalkTimer: this.inCorridorLoop,
                difficulty: this.settings.difficulty,
                onAttackHit: () => {
                  this.handleSurgeonAttackHit();
                },
                onNonLethalScare: () => {
                  this.handleSurgeonNonLethalScare();
                },
                onAlertSting: () => {
                  this.audio.playUiSound('surgeon_alert');
                },
                onDoorCheckCue: (enemyPos) => {
                  this.audio.playSpatialCue(
                    'surgeon_door_check',
                    { x: enemyPos.x, y: 1.4, z: enemyPos.z },
                    0.85
                  );
                },
                onOpenDoor: (door, enemyPos) => {
                  this.openDoorBySurgeon(door, enemyPos);
                },
                onForceOpenLocker: (lockerId, enemyPos) => {
                  this.forceOpenLockerBySurgeon(lockerId, enemyPos);
                },
                onCompromiseHideSpot: () => {
                  if (!this.hideSpotCompromised && (this.activeHideLocker || this.isUnderCrawlCover())) {
                    this.hideSpotCompromised = true;
                    this.showWhisper('Your light gave away your hiding spot!', 3.2);
                  }
                },
                onFootstep: (enemyPos, volume) => {
                  const surf = this.resolveFloorSurface(enemyPos.x, enemyPos.z);
                  this.audio.playSurgeonFootstep(
                    surf,
                    { x: enemyPos.x, y: 0, z: enemyPos.z },
                    volume * 1.15
                  );
                },
                onCeilingJumpDown: (enemyPos) => {
                  const surf = this.resolveFloorSurface(enemyPos.x, enemyPos.z);
                  this.audio.playSurgeonFootstep(
                    surf,
                    { x: enemyPos.x, y: 0, z: enemyPos.z },
                    1.38
                  );
                  this.audio.playSpatialCue(
                    'static_pop',
                    { x: enemyPos.x, y: 0.9, z: enemyPos.z },
                    0.65
                  );
                  if (Math.hypot(enemyPos.x - this.playerPos.x, enemyPos.z - this.playerPos.z) <= 10.5) {
                    this.manualCutTear = Math.max(this.manualCutTear, 0.16);
                  }
                },
                onHauntPhaseChange: (phase) => {
                  if (phase === 'warning') {
                    this.audio.dropAmbientMomentarily(1.2, 1.3);
                    this.audio.playUiSound('haunt_warning');
                    if (!this.hasCrucifix) {
                      this.showWhisper(
                        'Lights flicker rapidly — tap Flashlight OFF and hide! (20s)',
                        4.8
                      );
                    }
                  } else if (phase === 'vanishing') {
                    this.audio.playUiSound('haunt_vanish');
                  }
                  this.emitHud();
                },
                onHumPulse: (enemyPos, intensity) => {
                  this.audio.playSpatialCue(
                    'surgeon_hum',
                    { x: enemyPos.x, y: 1.4, z: enemyPos.z },
                    intensity
                  );
                },
                onPeekGlitch: (enemyPos, intensity) => {
                  this.audio.playSpatialCue(
                    'static_pop',
                    { x: enemyPos.x, y: 1.5, z: enemyPos.z },
                    0.45 + intensity * 0.5
                  );
                },
              });
              this.hauntPhase = this.surgeonDirector.getHauntPhase();
              this.hauntWarningText = this.surgeonDirector.getWarningText();
              this.surgeonProximity = this.surgeonDirector.getProximityTo(this.playerPos);
              this.surgeonPeekGlitch = this.surgeonDirector.getInspectGlitchIntensity();
              const onCeilingNow = this.surgeonDirector.isOnCeilingNow();
              if (onCeilingNow !== this.lastSurgeonOnCeiling) {
                this.lastSurgeonOnCeiling = onCeilingNow;
                this.emitHud();
              }
            } else {
              this.surgeonPeekGlitch = 0;
            }

            this.updateAudioBeds();

            this.raycastAccum += dt;
            if (this.raycastAccum >= 0.06) {
              this.raycastAccum = 0;
              this.updateInteractionRaycast();
            }
          }

          if (this.activeWhisperTimer > 0) {
            this.activeWhisperTimer -= dt;
            if (this.activeWhisperTimer <= 0) {
              this.activeWhisper = null;
              this.emitHud();
            }
          }
          if (this.cutBannerTimer > 0) {
            this.cutBannerTimer -= dt;
            if (this.cutBannerTimer <= 0) {
              this.cutBanner = null;
              this.emitHud();
            }
          }
          if (this.chapterCardTimer > 0) {
            this.chapterCardTimer -= dt;
            if (this.chapterCardTimer <= 0) {
              this.chapterCard = null;
              this.emitHud();
            }
          }
          if (this.onboardingStep >= 0) {
            this.onboardingStepTimer -= dt;
            if (this.onboardingStepTimer <= 0) {
              this.nextOnboardingTip();
            }
          }

          this.autosaveAccum += dt;
          if (this.autosaveAccum >= 15.0) {
            this.autosaveAccum = 0;
            this.scheduleIdleAutosave();
          }
        }
      }

      const shouldRender = !(this.isPlaying && this.isPaused) || this.needsPausedRender;

      if (shouldRender) {
        this.needsPausedRender = false;
        // Sony Betamovie Analog Shader Uniforms
        this.manualCutTear = Math.max(0, this.manualCutTear - dt * 0.45);
        const raw = this.isRawVisualsActive();
        let blackout = 0;
        if (this.zoneTransition) {
          const maxBlackout = raw ? 0.25 : this.settings.reducedFlash ? 0.55 : 1.0;
          if (this.zoneTransition.phase === 'out') {
            blackout =
              THREE.MathUtils.clamp(this.zoneTransition.timer / this.zoneTransition.durationOut, 0, 1) *
              maxBlackout;
          } else {
            blackout =
              (1 -
                THREE.MathUtils.clamp(
                  this.zoneTransition.timer / this.zoneTransition.durationIn,
                  0,
                  1
                )) *
              maxBlackout;
          }
        }
        const crashBlackout =
          this.camcorderCrashBlackout * (raw ? 0.35 : this.settings.reducedFlash ? 0.58 : 0.96);
        blackout = Math.max(blackout, crashBlackout);
        const warningTear = this.hauntPhase === 'warning' ? 0.08 : 0;
        const proximityTear = this.surgeonProximity * 0.14;
        const glitchScale = this.settings.reducedFlash ? 0.42 : 1.0;
        const loungeTear = this.loungeGlitchBurst * 0.85 * glitchScale;
        const loungeWarp = this.loungeGlitchBurst * 0.34 * glitchScale;
        this.vhsPipeline.uniforms.uTime.value = this.elapsed % 3600;
        this.vhsPipeline.uniforms.uNightVision.value = this.nightVisionOn ? 1 : 0;
        this.vhsPipeline.uniforms.uZoom.value = this.zoomLevel;
        this.vhsPipeline.uniforms.uTrackingTear.value = raw
          ? 0
          : 0.025 +
            this.manualCutTear +
            warningTear +
            proximityTear +
            this.surgeonPeekGlitch * 0.42 +
            loungeTear;
        this.vhsPipeline.uniforms.uSanityWarp.value = raw
          ? 0
          : this.surgeonPeekGlitch * 0.16 + loungeWarp;
        this.vhsPipeline.uniforms.uFlash.value = 0;
        this.vhsPipeline.uniforms.uBlackout.value = blackout;
        this.vhsPipeline.uniforms.uLockerSlits.value = this.lockerSlitsBlend;

        this.syncPlayerLightShadows();
        if (raw) {
          this.renderer.setRenderTarget(null);
          this.renderer.render(this.scene, this.camera);
        } else {
          this.vhsPipeline.render(this.renderer, this.scene, this.camera);
        }
        if (!this.initialFirstFrameDone) {
          this.initialFirstFrameDone = true;
          this.tryFinalizeInitialLoad();
        }
      }

      if (this.isPlaying && !this.isPaused) {
        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.16) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopPrologueVoice();
    this.audio.stopVoice('elizabeth_dont_look', 0.02);
    this.audio.stopVoice('lion_roar', 0.02);
    this.audio.stopSpatialRadio(0.02);
    this.disposeLoop4ExitEvent();
    this.disposeRoom8OldManEvent();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();
    this.exitPointerLock();
    this.surgeonDirector.dispose();
    this.disposeCustomRuntimeHitBoxes();
    if (this.currentZone) {
      this.currentZone.dispose();
    }
    if (this.envMapTex) {
      this.envMapTex.dispose();
    }
    this.textures.dispose();
    this.vhsPipeline.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
