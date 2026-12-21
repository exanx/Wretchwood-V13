import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DifficultyMode, ZoneId } from './types';
import { AabbCollider, BuiltZone, CeilingLintel, FlickerLight, SwingingDoor } from './worldBuilder';

export const SURGEON_MODEL_URL = '/assets/models/characters/SURGEON-ALL5-02.glb';

export const PHASE1_SURGEON_ZONES = new Set<ZoneId>([
  'first_floor',
  'inpatient_wing',
  'ward_01',
  'ward_02',
  'forensic_wing',
  'second_floor',
  'autopsy',
  'mental_ward',
]);

export function isSurgeonHuntZoneAllowed(zoneId: ZoneId): boolean {
  return PHASE1_SURGEON_ZONES.has(zoneId);
}

export type SurgeonHauntPhase = 'dormant' | 'warning' | 'appearing' | 'active' | 'vanishing';
export type SurgeonPose = 'walk' | 'idle' | 'floating' | 'stand_up' | 'scared' | 'crawl' | 'landing';
export type SurgeonLoungeSequencePhase = 'none' | 'awaiting_turn' | 'standing_up';
export type SurgeonAIState =
  | 'patrol'
  | 'spot_delay'
  | 'investigate'
  | 'chase'
  | 'inspect_locker'
  | 'opening_door'
  | 'door_pause'
  | 'attack_cooldown';

export interface SurgeonLoadedAsset {
  root: THREE.Group;
  modelPivot: THREE.Group;
  ghostLight: THREE.PointLight;
  walkClip: THREE.AnimationClip | null;
  idleClip: THREE.AnimationClip | null;
  floatingClip: THREE.AnimationClip | null;
  standUpClip: THREE.AnimationClip | null;
  scaredClip: THREE.AnimationClip | null;
  crawlClip: THREE.AnimationClip | null;
  landingClip: THREE.AnimationClip | null;
  standUpForwardOffset: number;
  materials: THREE.Material[];
  baseOpacities: number[];
}

export interface SurgeonActiveLockerContext {
  id: string;
  worldPos: { x: number; z: number };
  standPos: { x: number; z: number };
  lookPos: { x: number; z: number };
}

export interface SurgeonTickContext {
  dt: number;
  elapsed: number;
  zone: BuiltZone;
  playerPos: THREE.Vector3;
  playerLookDir?: { x: number; z: number };
  playerSprinting: boolean;
  playerCrouching: boolean;
  playerHidden: boolean;
  playerUnderBed?: boolean;
  playerInvisible?: boolean;
  hideCompromised: boolean;
  playerNoiseDb?: number;
  loudNoisePos?: { x: number; z: number } | null;
  activeLocker?: SurgeonActiveLockerContext | null;
  repeatedHideSpotCount?: number;
  lastUsedHideSpotPos?: { x: number; z: number } | null;
  flashlightOn: boolean;
  heavyTorchOn: boolean;
  allowCeilingHunt?: boolean;
  allowAnyZone?: boolean;
  isSoftwareGl?: boolean;
  allowGhostShadow?: boolean;
  pauseStalkTimer?: boolean;
  difficulty: DifficultyMode;
  onAttackHit: (enemyPos: THREE.Vector3) => void;
  onNonLethalScare: (enemyPos: THREE.Vector3) => void;
  onAlertSting: (enemyPos: THREE.Vector3) => void;
  onDoorCheckCue: (enemyPos: THREE.Vector3) => void;
  onOpenDoor: (door: SwingingDoor, enemyPos: THREE.Vector3) => void;
  onForceOpenLocker?: (lockerId: string, enemyPos: THREE.Vector3) => void;
  onCompromiseHideSpot?: () => void;
  onFootstep: (enemyPos: THREE.Vector3, volume: number) => void;
  onCeilingJumpDown?: (enemyPos: THREE.Vector3) => void;
  onHauntPhaseChange?: (phase: SurgeonHauntPhase, countdownSec: number) => void;
  onHumPulse?: (enemyPos: THREE.Vector3, intensity: number) => void;
  onPeekGlitch?: (enemyPos: THREE.Vector3, intensity: number) => void;
}

const CELL_SIZE = 0.4;
const ENEMY_COLLISION_RADIUS = 0.34;
const CEILING_WALL_CENTER_RADIUS = 0.40;
const CEILING_SPINE_PROBE_RADIUS = 0.24;
const CEILING_SPINE_OFFSETS = [-0.52, -0.26, 0.26, 0.52] as const;
const NAV_WALL_INFLATE = 0.28;
const MAX_ASTAR_EXPANSIONS = 2400;
const PATH_RECALC_INTERVAL = 0.34;
export const SURGEON_WARNING_DURATION = 25.0;
export const SURGEON_DORMANT_MIN_SEC = 90.0;
export const SURGEON_DORMANT_MAX_SEC = 130.0;
const WARNING_DURATION = SURGEON_WARNING_DURATION;
const FADE_TRANSITION_DURATION = 2.2;
const JUMP_DOWN_DURATION = 1.85;

const CURATED_PATROL_ANCHORS: Partial<Record<ZoneId, Array<[number, number]>>> = {
  first_floor: [
    [-5.5, 13.5],
    [5.5, 13.5],
    [-8.0, 7.2],
    [0.0, 7.2],
    [8.0, 7.2],
    [-12.0, -0.5],
    [0.0, -0.5],
    [12.0, -0.5],
    [-4.0, -9.0],
    [4.5, -9.0],
    [-16.5, -4.6],
    [8.7, -4.8],
    [18.2, -0.5],
  ],
  inpatient_wing: [
    [-16.5, -9.5],
    [-29.5, -13.7],
    [-21.0, -13.7],
    [-12.0, -13.7],
    [-12.2, -18.5],
    [-12.2, -26.5],
    [-12.2, -35.5],
    [-29.9, -18.5],
    [-29.9, -29.5],
  ],
  ward_01: [
    [8.0, -2.7],
    [0.0, -3.5],
    [-8.0, -2.5],
    [0.0, 3.5],
    [6.5, 3.5],
  ],
  ward_02: [
    [-8.0, -4.7],
    [0.0, -3.5],
    [8.0, -2.5],
    [0.0, 3.5],
    [-6.5, 3.5],
  ],
  forensic_wing: [
    [0.0, -3.0],
    [0.0, -10.5],
    [0.0, -19.5],
    [0.0, -28.5],
    [0.0, -37.5],
    [0.0, -47.5],
  ],
  second_floor: [
    [7.4, 8.3],
    [0.0, 4.0],
    [-8.0, 4.0],
    [-12.0, -2.5],
    [0.0, -2.5],
    [10.0, -2.5],
    [-6.0, -9.5],
    [6.0, -9.5],
    [12.5, 4.5],
  ],
  autopsy: [
    [-7.5, 0.0],
    [-2.0, 0.0],
    [4.0, 0.0],
    [0.0, -5.0],
    [0.0, 5.0],
    [6.0, -4.5],
    [-5.0, 4.5],
  ],
  mental_ward: [
    [-14.0, 1.5],
    [-7.5, 1.5],
    [0.0, 1.5],
    [7.5, 1.5],
    [13.5, 1.5],
    [-7.0, -5.5],
    [0.0, -5.5],
    [7.0, -5.5],
    [-4.5, 7.0],
    [5.5, 7.0],
  ],
};

let surgeonAssetPromise: Promise<SurgeonLoadedAsset | null> | null = null;
let cachedSurgeonAsset: SurgeonLoadedAsset | null = null;

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function stripHorizontalRootMotion(
  clip: THREE.AnimationClip,
  zUpArmature = false
): THREE.AnimationClip {
  const cloned = clip.clone();
  for (const track of cloned.tracks) {
    const lower = track.name.toLowerCase();
    if (lower.endsWith('.position') && (lower.includes('hips') || lower.includes('root'))) {
      const vals = track.values;
      if (vals.length >= 3) {
        const baseX = vals[0];
        const baseForward = zUpArmature ? vals[1] : vals[2];
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = baseX;
          if (zUpArmature) {
            vals[i + 1] = baseForward;
          } else {
            vals[i + 2] = baseForward;
          }
        }
      }
    }
  }
  return cloned;
}

function convertToLitStandardMaterial(mat: THREE.Material): THREE.Material {
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.roughness = Math.max(0.55, Math.min(0.88, mat.roughness || 0.78));
    mat.metalness = Math.min(0.16, mat.metalness || 0.08);
    mat.envMapIntensity = 0.65;
    mat.emissive = new THREE.Color(0x287864);
    mat.emissiveIntensity = 0.22;
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = Math.min(2, mat.map.anisotropy || 2);
    }
    mat.needsUpdate = true;
    return mat;
  }

  const phong = mat as THREE.MeshPhongMaterial;
  const std = new THREE.MeshStandardMaterial({
    name: mat.name,
    color: phong.color ? phong.color.clone().multiplyScalar(0.86) : new THREE.Color(0xcccccc),
    map: phong.map ?? null,
    normalMap: phong.normalMap ?? null,
    bumpMap: phong.bumpMap ?? null,
    bumpScale: phong.bumpScale ?? 1,
    alphaMap: phong.alphaMap ?? null,
    transparent: phong.transparent,
    opacity: phong.opacity,
    alphaTest: phong.alphaTest,
    side: phong.side,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.65,
    emissive: new THREE.Color(0x287864),
    emissiveIntensity: 0.22,
  });
  if (std.map) {
    std.map.colorSpace = THREE.SRGBColorSpace;
    std.map.anisotropy = 2;
  }
  mat.dispose();
  return std;
}

export function loadSurgeonModelOnce(): Promise<SurgeonLoadedAsset | null> {
  if (cachedSurgeonAsset) return Promise.resolve(cachedSurgeonAsset);
  if (surgeonAssetPromise) return surgeonAssetPromise;

  surgeonAssetPromise = (async (): Promise<SurgeonLoadedAsset | null> => {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(SURGEON_MODEL_URL);
      const raw = gltf.scene;
      if (!raw) {
        return null;
      }

      const wrapper = new THREE.Group();
      wrapper.name = 'SurgeonEnemyRoot';
      const modelPivot = new THREE.Group();
      modelPivot.name = 'SurgeonModelPivot';
      wrapper.add(modelPivot);
      modelPivot.add(raw);

      raw.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(raw);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const targetHeight = 1.88;
      let modelScale = 1;
      if (rawSize.y > 0.001) {
        modelScale = targetHeight / rawSize.y;
        raw.scale.multiplyScalar(modelScale);
      }

      raw.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(raw);
      const center = scaledBox.getCenter(new THREE.Vector3());
      raw.position.x -= center.x;
      raw.position.z -= center.z;
      raw.position.y -= scaledBox.min.y;

      const matSet = new Set<THREE.Material>();
      modelPivot.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = true;
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((m) => {
              const converted = convertToLitStandardMaterial(m);
              matSet.add(converted);
              return converted;
            });
          } else if (obj.material) {
            const converted = convertToLitStandardMaterial(obj.material);
            matSet.add(converted);
            obj.material = converted;
          }
        }
      });

      const materials = Array.from(matSet);
      const baseOpacities = materials.map((m) => (typeof m.opacity === 'number' && m.opacity > 0 ? m.opacity : 1));

      // Blender glTF exports Mixamo Armature rotated +90 deg on X with 0.01 scale,
      // placing world forward (+Z) in local Y and vertical (+Y) in local -Z.
      const armature = raw.getObjectByName('Armature') ?? raw;
      const upProbe = new THREE.Vector3(0, 1, 0).applyQuaternion(armature.quaternion);
      const isZUpArmature = Math.abs(upProbe.z) > 0.7;
      const armatureScale = armature !== raw ? Math.abs(armature.scale.y) || 0.01 : 1;
      const trackToWorldScale = modelScale * armatureScale;

      const clips = gltf.animations ?? [];
      const findClip = (name: string): THREE.AnimationClip | null =>
        THREE.AnimationClip.findByName(clips, name) ??
        clips.find((c) => c.name.trim().toUpperCase() === name.toUpperCase()) ??
        null;

      const rawWalk = findClip('WALKING');
      const rawIdle = findClip('IDLE');
      const rawFloating = findClip('FLOATING');
      const rawStandUp = findClip('STANDUP');
      const rawScared = findClip('SCARED');
      const rawCrawl = findClip('CRAWL');
      const rawLanding = findClip('LANDING');

      const walkClip = rawWalk ? stripHorizontalRootMotion(rawWalk, isZUpArmature) : null;
      const idleClip = rawIdle ? stripHorizontalRootMotion(rawIdle, isZUpArmature) : null;
      const floatingClip = rawFloating ? stripHorizontalRootMotion(rawFloating, isZUpArmature) : null;
      const scaredClip = rawScared ? stripHorizontalRootMotion(rawScared, isZUpArmature) : null;
      const crawlClip = rawCrawl ? stripHorizontalRootMotion(rawCrawl, isZUpArmature) : null;
      const landingClip = rawLanding ? stripHorizontalRootMotion(rawLanding, isZUpArmature) : null;

      let standUpClip: THREE.AnimationClip | null = null;
      let standUpForwardOffset = 0.42;
      if (rawStandUp) {
        standUpClip = rawStandUp.clone();
        for (const track of standUpClip.tracks) {
          const lower = track.name.toLowerCase();
          if (lower.endsWith('.position') && lower.includes('hips') && track.values.length >= 6) {
            const v = track.values;
            const axisIdx = isZUpArmature ? 1 : 2;
            const startVal = v[axisIdx];
            const endVal = v[v.length - 3 + axisIdx];
            const deltaWorld = (endVal - startVal) * trackToWorldScale;
            if (Number.isFinite(deltaWorld) && deltaWorld > 0.15 && deltaWorld < 0.9) {
              standUpForwardOffset = deltaWorld;
            }
            break;
          }
        }
      }

      const ghostLight = new THREE.PointLight(0x74f7d4, 0, 6.4, 1.85);
      ghostLight.castShadow = false;
      ghostLight.position.set(0, 1.35, 0.04);
      ghostLight.shadow.mapSize.set(256, 256);
      ghostLight.shadow.camera.near = 0.22;
      ghostLight.shadow.camera.far = 6.6;
      ghostLight.shadow.bias = -0.0022;
      ghostLight.shadow.normalBias = 0.032;
      modelPivot.add(ghostLight);

      cachedSurgeonAsset = {
        root: wrapper,
        modelPivot,
        ghostLight,
        walkClip,
        idleClip,
        floatingClip,
        standUpClip,
        scaredClip,
        crawlClip,
        landingClip,
        standUpForwardOffset,
        materials,
        baseOpacities,
      };
      return cachedSurgeonAsset;
    } catch {
      return null;
    }
  })();

  return surgeonAssetPromise;
}

// ============================================================================
// Pre-baked 0.4m Zone NavGrid & Zero-Allocation A* Pathfinding
// ============================================================================

export class ZoneNavGrid {
  public readonly minX: number;
  public readonly minZ: number;
  public readonly cols: number;
  public readonly rows: number;
  /** 0 = interior walkable, 1 = static obstacle/wall, 2 = exterior void */
  public readonly cells: Uint8Array;
  public readonly patrolPoints: Array<{ x: number; z: number }>;

  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly parent: Int32Array;
  private readonly closedStamp: Uint32Array;
  private readonly openStamp: Uint32Array;
  private readonly heap: Int32Array;
  private stampId = 1;

  constructor(zone: BuiltZone) {
    const swingSet = new Set(zone.swingingDoors.map((d) => d.collider));
    let bx0 = Infinity;
    let bx1 = -Infinity;
    let bz0 = Infinity;
    let bz1 = -Infinity;
    for (const c of zone.colliders) {
      if (c.minX < bx0) bx0 = c.minX;
      if (c.maxX > bx1) bx1 = c.maxX;
      if (c.minZ < bz0) bz0 = c.minZ;
      if (c.maxZ > bz1) bz1 = c.maxZ;
    }
    if (!Number.isFinite(bx0)) {
      bx0 = zone.spawnPos.x - 10;
      bx1 = zone.spawnPos.x + 10;
      bz0 = zone.spawnPos.z - 10;
      bz1 = zone.spawnPos.z + 10;
    }
    const x0 = Math.min(bx0, zone.spawnPos.x - 2);
    const x1 = Math.max(bx1, zone.spawnPos.x + 2);
    const z0 = Math.min(bz0, zone.spawnPos.z - 2);
    const z1 = Math.max(bz1, zone.spawnPos.z + 2);
    this.minX = Math.floor(x0 - 1.5);
    this.minZ = Math.floor(z0 - 1.5);
    const maxX = Math.ceil(x1 + 1.5);
    const maxZ = Math.ceil(z1 + 1.5);

    this.cols = Math.max(8, Math.ceil((maxX - this.minX) / CELL_SIZE));
    this.rows = Math.max(8, Math.ceil((maxZ - this.minZ) / CELL_SIZE));
    const total = this.cols * this.rows;

    this.cells = new Uint8Array(total);
    this.cells.fill(2);

    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.parent = new Int32Array(total);
    this.closedStamp = new Uint32Array(total);
    this.openStamp = new Uint32Array(total);
    this.heap = new Int32Array(total);

    for (let r = 0; r < this.rows; r += 1) {
      const wz = this.minZ + (r + 0.5) * CELL_SIZE;
      for (let c = 0; c < this.cols; c += 1) {
        const wx = this.minX + (c + 0.5) * CELL_SIZE;
        if (wx < bx0 || wx > bx1 || wz < bz0 || wz > bz1) {
          this.cells[r * this.cols + c] = 2;
          continue;
        }
        this.cells[r * this.cols + c] = 3;
        for (const col of zone.colliders) {
          if (!col.active || swingSet.has(col)) continue;
          const pad = col.isWall ? NAV_WALL_INFLATE : ENEMY_COLLISION_RADIUS;
          if (
            wx >= col.minX - pad &&
            wx <= col.maxX + pad &&
            wz >= col.minZ - pad &&
            wz <= col.maxZ + pad
          ) {
            this.cells[r * this.cols + c] = 1;
            break;
          }
        }
      }
    }

    const floodComponent = (sx: number, sz: number): number[] => {
      const startIdx = this.findNearestCellWithStates(sx, sz, 3);
      if (startIdx < 0) return [];
      const visited = new Set<number>([startIdx]);
      const comp: number[] = [startIdx];
      let touchesEdge = false;
      for (let i = 0; i < comp.length; i += 1) {
        const cur = comp[i];
        const cr = Math.floor(cur / this.cols);
        const cc = cur - cr * this.cols;
        if (cr === 0 || cr === this.rows - 1 || cc === 0 || cc === this.cols - 1) {
          touchesEdge = true;
        }
        const neighbors = [
          cr > 0 ? cur - this.cols : -1,
          cr + 1 < this.rows ? cur + this.cols : -1,
          cc > 0 ? cur - 1 : -1,
          cc + 1 < this.cols ? cur + 1 : -1,
        ];
        for (const nb of neighbors) {
          if (nb >= 0 && this.cells[nb] === 3 && !visited.has(nb)) {
            visited.add(nb);
            comp.push(nb);
          }
        }
      }
      return touchesEdge ? [] : comp;
    };

    let bestComp = floodComponent(zone.spawnPos.x, zone.spawnPos.z);
    if (bestComp.length < 120) {
      for (const fl of zone.flickerLights) {
        if (fl.isExterior) continue;
        const comp = floodComponent(fl.position.x, fl.position.z);
        if (comp.length > bestComp.length) bestComp = comp;
      }
      for (const d of zone.swingingDoors) {
        const comp = floodComponent(d.worldPos.x, d.worldPos.z);
        if (comp.length > bestComp.length) bestComp = comp;
      }
    }
    for (const idx of bestComp) {
      this.cells[idx] = 0;
    }

    for (let i = 0; i < total; i += 1) {
      if (this.cells[i] === 3) this.cells[i] = 2;
    }

    const rawAnchors = CURATED_PATROL_ANCHORS[zone.zoneId] ?? [];
    const snapped: Array<{ x: number; z: number }> = [];
    for (const [ax, az] of rawAnchors) {
      const idx = this.findNearestCellWithStates(ax, az, 0);
      if (idx >= 0) {
        const pt = this.cellCenter(idx);
        if (
          !isEnemyPosBlocked(pt.x, pt.z, zone.colliders, []).blocked &&
          !snapped.some((p) => Math.hypot(p.x - pt.x, p.z - pt.z) < 2.2)
        ) {
          snapped.push(pt);
        }
      }
    }
    // Also append walkable interior room points beneath non-exterior light fixtures so the Surgeon searches inside rooms
    for (const fl of zone.flickerLights) {
      if (fl.isExterior) continue;
      const idx = this.findNearestCellWithStates(fl.position.x, fl.position.z, 0);
      if (idx < 0) continue;
      const pt = this.cellCenter(idx);
      if (isEnemyPosBlocked(pt.x, pt.z, zone.colliders, []).blocked) continue;
      if (!snapped.some((p) => Math.hypot(p.x - pt.x, p.z - pt.z) < 2.6)) {
        snapped.push(pt);
      }
      if (snapped.length >= 28) break;
    }
    if (snapped.length < 8) {
      for (let r = 2; r < this.rows - 2; r += 6) {
        for (let c = 2; c < this.cols - 2; c += 6) {
          const idx = r * this.cols + c;
          if (this.cells[idx] !== 0) continue;
          const hasMargin =
            this.cells[idx - 1] === 0 &&
            this.cells[idx + 1] === 0 &&
            this.cells[idx - this.cols] === 0 &&
            this.cells[idx + this.cols] === 0;
          if (!hasMargin) continue;
          const pt = this.cellCenter(idx);
          if (isEnemyPosBlocked(pt.x, pt.z, zone.colliders, []).blocked) continue;
          if (!snapped.some((p) => Math.hypot(p.x - pt.x, p.z - pt.z) < 3.8)) {
            snapped.push(pt);
          }
          if (snapped.length >= 20) break;
        }
        if (snapped.length >= 20) break;
      }
    }
    if (snapped.length === 0) {
      snapped.push({ x: zone.spawnPos.x, z: zone.spawnPos.z });
    }
    this.patrolPoints = snapped;
  }

  public worldToCell(wx: number, wz: number): { c: number; r: number; idx: number } {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((wx - this.minX) / CELL_SIZE)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((wz - this.minZ) / CELL_SIZE)));
    return { c, r, idx: r * this.cols + c };
  }

  public cellCenter(idx: number): { x: number; z: number } {
    const r = Math.floor(idx / this.cols);
    const c = idx - r * this.cols;
    return {
      x: this.minX + (c + 0.5) * CELL_SIZE,
      z: this.minZ + (r + 0.5) * CELL_SIZE,
    };
  }

  private findNearestCellWithStates(wx: number, wz: number, targetState: number): number {
    const { c: c0, r: r0 } = this.worldToCell(wx, wz);
    const idx0 = r0 * this.cols + c0;
    if (this.cells[idx0] === targetState) return idx0;

    for (let rad = 1; rad <= 10; rad += 1) {
      for (let dr = -rad; dr <= rad; dr += 1) {
        for (let dc = -rad; dc <= rad; dc += 1) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) continue;
          const idx = r * this.cols + c;
          if (this.cells[idx] === targetState) return idx;
        }
      }
    }
    return -1;
  }

  private isDoorBlockingCell(
    wx: number,
    wz: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors: boolean
  ): boolean {
    const pad = 0.24;
    for (const d of doors) {
      if (d.isOpen || Math.abs(d.currentAngle) >= 0.45) continue;
      if (allowUnlockedClosedDoors && !d.locked && !d.permanentlyLocked) continue;
      const col = d.collider;
      if (
        wx >= col.minX - pad &&
        wx <= col.maxX + pad &&
        wz >= col.minZ - pad &&
        wz <= col.maxZ + pad
      ) {
        return true;
      }
    }
    if (!allowUnlockedClosedDoors) {
      for (const c of colliders) {
        if (!c.active || !c.isDoor) continue;
        if (
          wx >= c.minX - pad &&
          wx <= c.maxX + pad &&
          wz >= c.minZ - pad &&
          wz <= c.maxZ + pad
        ) {
          return true;
        }
      }
    }
    return false;
  }

  public isCellPassable(
    idx: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors = false
  ): boolean {
    if (this.cells[idx] !== 0) return false;
    const { x, z } = this.cellCenter(idx);
    return !this.isDoorBlockingCell(x, z, doors, colliders, allowUnlockedClosedDoors);
  }

  public resolveSafeOpenPos(
    wx: number,
    wz: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    maxRadiusCells = 7
  ): { x: number; z: number } {
    if (!isEnemyPosBlocked(wx, wz, colliders, doors).blocked) {
      const { idx } = this.worldToCell(wx, wz);
      if (this.cells[idx] === 0) {
        return { x: wx, z: wz };
      }
    }
    const { c: c0, r: r0 } = this.worldToCell(wx, wz);
    let bestPt: { x: number; z: number } | null = null;
    let bestDistSq = Infinity;
    for (let rad = 0; rad <= maxRadiusCells; rad += 1) {
      for (let dr = -rad; dr <= rad; dr += 1) {
        for (let dc = -rad; dc <= rad; dc += 1) {
          if (rad > 0 && Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) continue;
          const idx = r * this.cols + c;
          if (this.cells[idx] !== 0) continue;
          const pt = this.cellCenter(idx);
          if (isEnemyPosBlocked(pt.x, pt.z, colliders, doors).blocked) continue;
          const dSq = (pt.x - wx) * (pt.x - wx) + (pt.z - wz) * (pt.z - wz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPt = pt;
          }
        }
      }
      if (bestPt) return bestPt;
    }
    // Second pass allowing unlocked closed doors out of tight alcoves
    for (let rad = 0; rad <= maxRadiusCells; rad += 1) {
      for (let dr = -rad; dr <= rad; dr += 1) {
        for (let dc = -rad; dc <= rad; dc += 1) {
          if (rad > 0 && Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) continue;
          const idx = r * this.cols + c;
          if (this.cells[idx] !== 0) continue;
          const pt = this.cellCenter(idx);
          if (isEnemyPosBlocked(pt.x, pt.z, colliders, []).blocked) continue;
          const dSq = (pt.x - wx) * (pt.x - wx) + (pt.z - wz) * (pt.z - wz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPt = pt;
          }
        }
      }
      if (bestPt) return bestPt;
    }
    return { x: wx, z: wz };
  }

  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors = false
  ): Array<{ x: number; z: number }> | null {
    const startIdx = this.findNearestCellWithStates(startX, startZ, 0);
    const goalIdx = this.findNearestCellWithStates(goalX, goalZ, 0);
    if (startIdx < 0 || goalIdx < 0) return null;
    if (startIdx === goalIdx) return [{ x: goalX, z: goalZ }];

    this.stampId += 1;
    if (this.stampId >= 0xffffff00) {
      this.closedStamp.fill(0);
      this.openStamp.fill(0);
      this.stampId = 1;
    }
    const stamp = this.stampId;

    const goalR = Math.floor(goalIdx / this.cols);
    const goalC = goalIdx - goalR * this.cols;

    let heapSize = 0;
    const pushHeap = (node: number) => {
      let i = heapSize++;
      this.heap[i] = node;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.fScore[this.heap[p]] <= this.fScore[this.heap[i]]) break;
        const tmp = this.heap[p];
        this.heap[p] = this.heap[i];
        this.heap[i] = tmp;
        i = p;
      }
    };
    const popHeap = (): number => {
      const top = this.heap[0];
      const last = this.heap[--heapSize];
      if (heapSize > 0) {
        this.heap[0] = last;
        let i = 0;
        while (true) {
          const l = i * 2 + 1;
          const r = l + 1;
          let smallest = i;
          if (l < heapSize && this.fScore[this.heap[l]] < this.fScore[this.heap[smallest]]) {
            smallest = l;
          }
          if (r < heapSize && this.fScore[this.heap[r]] < this.fScore[this.heap[smallest]]) {
            smallest = r;
          }
          if (smallest === i) break;
          const tmp = this.heap[i];
          this.heap[i] = this.heap[smallest];
          this.heap[smallest] = tmp;
          i = smallest;
        }
      }
      return top;
    };

    const startR = Math.floor(startIdx / this.cols);
    const startC = startIdx - startR * this.cols;
    this.gScore[startIdx] = 0;
    this.fScore[startIdx] = Math.hypot(goalC - startC, goalR - startR);
    this.parent[startIdx] = -1;
    this.openStamp[startIdx] = stamp;
    pushHeap(startIdx);

    let expansions = 0;
    let found = false;
    let bestNode = startIdx;
    let bestHeur = this.fScore[startIdx];

    const dirs: Array<[number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    while (heapSize > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
      const cur = popHeap();
      if (this.closedStamp[cur] === stamp) continue;
      this.closedStamp[cur] = stamp;
      expansions += 1;

      if (cur === goalIdx) {
        found = true;
        bestNode = cur;
        break;
      }

      const cr = Math.floor(cur / this.cols);
      const cc = cur - cr * this.cols;
      const curH = Math.hypot(goalC - cc, goalR - cr);
      if (curH < bestHeur) {
        bestHeur = curH;
        bestNode = cur;
      }

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const nIdx = nr * this.cols + nc;
        if (this.closedStamp[nIdx] === stamp) continue;
        if (!this.isCellPassable(nIdx, doors, colliders, allowUnlockedClosedDoors)) continue;

        if (dc !== 0 && dr !== 0) {
          const adj1 = cr * this.cols + nc;
          const adj2 = nr * this.cols + cc;
          if (
            !this.isCellPassable(adj1, doors, colliders, allowUnlockedClosedDoors) ||
            !this.isCellPassable(adj2, doors, colliders, allowUnlockedClosedDoors)
          ) {
            continue;
          }
        }

        const tentativeG = this.gScore[cur] + cost;
        if (this.openStamp[nIdx] !== stamp || tentativeG < this.gScore[nIdx]) {
          this.parent[nIdx] = cur;
          this.gScore[nIdx] = tentativeG;
          this.fScore[nIdx] = tentativeG + Math.hypot(goalC - nc, goalR - nr) * 1.05;
          this.openStamp[nIdx] = stamp;
          pushHeap(nIdx);
        }
      }
    }

    if (!found && bestNode === startIdx) {
      return null;
    }
    if (!found && !allowUnlockedClosedDoors) {
      return null;
    }

    const rawPath: Array<{ x: number; z: number }> = [];
    let trace = found ? goalIdx : bestNode;
    while (trace >= 0 && trace !== startIdx) {
      rawPath.push(this.cellCenter(trace));
      trace = this.parent[trace];
    }
    rawPath.reverse();
    if (found && rawPath.length > 0) {
      rawPath[rawPath.length - 1] = { x: goalX, z: goalZ };
    }
    return this.smoothPath(startX, startZ, rawPath, doors, colliders, allowUnlockedClosedDoors);
  }

  private hasWalkClearSegment(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors: boolean
  ): boolean {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(2, Math.ceil(dist / (CELL_SIZE * 0.45)));
    const doorList = allowUnlockedClosedDoors ? [] : doors;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sz = z1 + (z2 - z1) * t;
      const { idx } = this.worldToCell(sx, sz);
      if (!this.isCellPassable(idx, doors, colliders, allowUnlockedClosedDoors)) return false;
      if (isEnemyPosBlocked(sx, sz, colliders, doorList).blocked) return false;
    }
    return true;
  }

  private smoothPath(
    startX: number,
    startZ: number,
    raw: Array<{ x: number; z: number }>,
    doors: SwingingDoor[],
    colliders: AabbCollider[],
    allowUnlockedClosedDoors: boolean
  ): Array<{ x: number; z: number }> {
    if (raw.length <= 2) return raw;
    const out: Array<{ x: number; z: number }> = [];
    let anchorX = startX;
    let anchorZ = startZ;
    let i = 0;
    while (i < raw.length) {
      let furthest = i;
      for (let j = raw.length - 1; j > i; j -= 1) {
        if (
          this.hasWalkClearSegment(
            anchorX,
            anchorZ,
            raw[j].x,
            raw[j].z,
            doors,
            colliders,
            allowUnlockedClosedDoors
          )
        ) {
          furthest = j;
          break;
        }
      }
      out.push(raw[furthest]);
      anchorX = raw[furthest].x;
      anchorZ = raw[furthest].z;
      i = furthest + 1;
    }
    return out;
  }
}

// ============================================================================
// 2D Geometry, Line-of-Sight & Light Stealth Evaluation
// ============================================================================

function segmentIntersectsAabb2D(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (!clip(-dx, x1 - minX)) return false;
  if (!clip(dx, maxX - x1)) return false;
  if (!clip(-dz, z1 - minZ)) return false;
  if (!clip(dz, maxZ - z1)) return false;
  return t0 <= t1;
}

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-8) return false;
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function segmentBlockedByDoorLeaf(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  door: SwingingDoor
): boolean {
  if (door.isOpen || Math.abs(door.currentAngle) >= 0.65) return false;
  const len = Math.max(0.1, door.leafWidth);
  const checkLeaf = (px: number, pz: number, theta: number): boolean => {
    const ex = px + Math.cos(theta) * len;
    const ez = pz - Math.sin(theta) * len;
    return segmentsIntersect2D(x1, z1, x2, z2, px, pz, ex, ez);
  };
  if (checkLeaf(door.pivot.position.x, door.pivot.position.z, door.baseRotY + door.currentAngle)) {
    return true;
  }
  if (door.secondPivot && door.secondBaseRotY !== undefined) {
    if (checkLeaf(door.secondPivot.position.x, door.secondPivot.position.z, door.secondBaseRotY - door.currentAngle)) {
      return true;
    }
  }
  return false;
}

export function findFirstClosedDoorAlongSegment(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  doors: SwingingDoor[]
): SwingingDoor | null {
  let closestDoor: SwingingDoor | null = null;
  let closestDist = Infinity;
  for (const d of doors) {
    if (d.isOpen || Math.abs(d.currentAngle) >= 0.55) continue;
    if (segmentBlockedByDoorLeaf(x1, z1, x2, z2, d)) {
      const dist = Math.hypot(d.worldPos.x - x1, d.worldPos.z - z1);
      if (dist < closestDist) {
        closestDist = dist;
        closestDoor = d;
      }
    }
  }
  return closestDoor;
}

export function hasEnemyLineOfSight(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  colliders: AabbCollider[],
  doors: SwingingDoor[]
): boolean {
  for (const c of colliders) {
    if (!c.active || (!c.isWall && !c.isDoor)) continue;
    if (segmentIntersectsAabb2D(x1, z1, x2, z2, c.minX, c.maxX, c.minZ, c.maxZ)) {
      return false;
    }
  }
  for (const d of doors) {
    if (segmentBlockedByDoorLeaf(x1, z1, x2, z2, d)) {
      return false;
    }
  }
  return true;
}

function isPlayerInLitRoomLight(
  px: number,
  pz: number,
  lights: FlickerLight[]
): boolean {
  for (const fl of lights) {
    if (!fl.active || fl.isExterior || fl.currentIntensity <= 1.35) continue;
    if (fl.roomBounds && fl.roomBounds.length > 0) {
      for (const b of fl.roomBounds) {
        if (px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ) {
          return true;
        }
      }
    } else {
      const dx = px - fl.position.x;
      const dz = pz - fl.position.z;
      const effRange = Math.min(7.5, fl.distance * 0.68);
      if (dx * dx + dz * dz <= effRange * effRange) {
        return true;
      }
    }
  }
  return false;
}

function closestPointOnSegment2D(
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

function findBlockingDoorForEnemy(
  x: number,
  z: number,
  doors: SwingingDoor[]
): SwingingDoor | null {
  const minDist = ENEMY_COLLISION_RADIUS + 0.06;
  for (const d of doors) {
    if (d.isOpen && Math.abs(d.currentAngle) >= 0.75) continue;
    const len = Math.max(0.1, d.leafWidth);
    const check = (px: number, pz: number, theta: number): boolean => {
      const ex = px + Math.cos(theta) * len;
      const ez = pz - Math.sin(theta) * len;
      return closestPointOnSegment2D(x, z, px, pz, ex, ez).dist < minDist;
    };
    if (check(d.pivot.position.x, d.pivot.position.z, d.baseRotY + d.currentAngle)) return d;
    if (d.secondPivot && doorSecondReady(d)) {
      if (check(d.secondPivot.position.x, d.secondPivot.position.z, (d.secondBaseRotY ?? 0) - d.currentAngle)) {
        return d;
      }
    }
  }
  return null;
}

function doorSecondReady(d: SwingingDoor): boolean {
  return Boolean(d.secondPivot && d.secondBaseRotY !== undefined);
}

function isEnemyPosBlocked(
  x: number,
  z: number,
  colliders: AabbCollider[],
  doors: SwingingDoor[],
  ignoreCrawlable = false
): { blocked: boolean; door: SwingingDoor | null } {
  const r = ignoreCrawlable ? 0.24 : ENEMY_COLLISION_RADIUS;
  for (const c of colliders) {
    if (!c.active || c.isDoor) continue;
    if (ignoreCrawlable && c.crawlableUnder) continue;
    if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
      return { blocked: true, door: null };
    }
  }
  const hitDoor = findBlockingDoorForEnemy(x, z, doors);
  if (hitDoor) {
    return { blocked: true, door: hitDoor };
  }
  return { blocked: false, door: null };
}

function pointToAabbClosest2D(
  px: number,
  pz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): { dist: number; nx: number; nz: number } {
  const qx = px < minX ? minX : px > maxX ? maxX : px;
  const qz = pz < minZ ? minZ : pz > maxZ ? maxZ : pz;
  const dx = px - qx;
  const dz = pz - qz;
  const distSq = dx * dx + dz * dz;
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    return { dist, nx: dx / dist, nz: dz / dist };
  }
  const toLeft = Math.abs(px - minX);
  const toRight = Math.abs(maxX - px);
  const toTop = Math.abs(pz - minZ);
  const toBottom = Math.abs(maxZ - pz);
  const minPen = Math.min(toLeft, toRight, toTop, toBottom);
  if (minPen === toLeft) return { dist: -toLeft, nx: -1, nz: 0 };
  if (minPen === toRight) return { dist: -toRight, nx: 1, nz: 0 };
  if (minPen === toTop) return { dist: -toTop, nx: 0, nz: -1 };
  return { dist: -toBottom, nx: 0, nz: 1 };
}

function isLintelBlockingOverhead(lintel: CeilingLintel, colliders: AabbCollider[]): boolean {
  const cx = (lintel.minX + lintel.maxX) * 0.5;
  const cz = (lintel.minZ + lintel.maxZ) * 0.5;
  for (const c of colliders) {
    if (!c.active || c.isDoor) continue;
    if (cx >= c.minX - 0.05 && cx <= c.maxX + 0.05 && cz >= c.minZ - 0.05 && cz <= c.maxZ + 0.05) {
      return true;
    }
  }
  return false;
}

function getRoomCeilingHeightY(zone: BuiltZone, x: number, z: number): number {
  const zones = zone.ceilingZones;
  if (!zones || zones.length === 0) return 3.6;
  let matched = 3.6;
  let found = false;
  for (const cz of zones) {
    if (x >= cz.minX && x <= cz.maxX && z >= cz.minZ && z <= cz.maxZ) {
      matched = found ? Math.min(matched, cz.ceilingY) : cz.ceilingY;
      found = true;
    }
  }
  return matched;
}

interface CeilingWallOverlapResult {
  blocked: boolean;
  centerBlocked: boolean;
  maxDepth: number;
  pushX: number;
  pushZ: number;
}

function getCeilingWallOverlap(
  x: number,
  z: number,
  yaw: number,
  zone: BuiltZone,
  ceilingY: number
): CeilingWallOverlapResult {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  let centerBlocked = false;
  let maxDepth = 0;
  let pushX = 0;
  let pushZ = 0;

  const checkBox = (minX: number, maxX: number, minZ: number, maxZ: number, checkCenterOnly = false) => {
    const cInfo = pointToAabbClosest2D(x, z, minX, maxX, minZ, maxZ);
    const cDepth = CEILING_WALL_CENTER_RADIUS - cInfo.dist;
    if (cDepth > 0) {
      centerBlocked = true;
      if (cDepth > maxDepth) {
        maxDepth = cDepth;
        pushX = cInfo.nx * (cDepth + 0.015);
        pushZ = cInfo.nz * (cDepth + 0.015);
      }
    }
    if (checkCenterOnly) return;
    for (const off of CEILING_SPINE_OFFSETS) {
      const px = x + fx * off;
      const pz = z + fz * off;
      const pInfo = pointToAabbClosest2D(px, pz, minX, maxX, minZ, maxZ);
      let pDepth = CEILING_SPINE_PROBE_RADIUS - pInfo.dist;
      let pNx = pInfo.nx;
      let pNz = pInfo.nz;
      if (pInfo.dist <= 0 && cInfo.dist > 0) {
        // Spine probe penetrated a thin wall; always push back toward center's side
        pNx = cInfo.nx;
        pNz = cInfo.nz;
        const penX = pNx < 0 ? px - minX : pNx > 0 ? maxX - px : 0;
        const penZ = pNz < 0 ? pz - minZ : pNz > 0 ? maxZ - pz : 0;
        pDepth = Math.max(pDepth, Math.max(penX, penZ) + CEILING_SPINE_PROBE_RADIUS);
      }
      if (pDepth > maxDepth) {
        maxDepth = pDepth;
        pushX = pNx * (pDepth + 0.015);
        pushZ = pNz * (pDepth + 0.015);
      }
    }
  };

  for (const c of zone.colliders) {
    if (!c.active || c.isDoor || !c.isWall) continue;
    checkBox(c.minX, c.maxX, c.minZ, c.maxZ);
  }

  if (zone.doorLintels) {
    for (const lintel of zone.doorLintels) {
      if (ceilingY <= lintel.bottomY - 0.14) continue;
      if (!isLintelBlockingOverhead(lintel, zone.colliders)) continue;
      checkBox(lintel.minX, lintel.maxX, lintel.minZ, lintel.maxZ);
    }
  }

  return {
    blocked: maxDepth > 0.001,
    centerBlocked,
    maxDepth,
    pushX,
    pushZ,
  };
}

function computeCeilingHeightTarget(
  x: number,
  z: number,
  yaw: number,
  zone: BuiltZone
): { baseCeilingY: number; targetCeilingY: number; dipAmount: number } {
  const roomCeilY = getRoomCeilingHeightY(zone, x, z);
  const baseCeilingY = Math.max(2.3, roomCeilY - 0.04);
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);

  let targetCeilingY = baseCeilingY;

  const evalLintelBox = (minX: number, maxX: number, minZ: number, maxZ: number, bottomY: number) => {
    const d0 = pointToAabbClosest2D(x, z, minX, maxX, minZ, maxZ).dist;
    const dFront = pointToAabbClosest2D(x + fx * 0.72, z + fz * 0.72, minX, maxX, minZ, maxZ).dist;
    const dRear = pointToAabbClosest2D(x - fx * 0.54, z - fz * 0.54, minX, maxX, minZ, maxZ).dist;
    const minDist = Math.max(0, Math.min(d0, dFront, dRear));
    if (minDist >= 0.95) return;
    const w = 1 - smoothstep01((minDist - 0.25) / 0.7);
    const clearY = Math.max(2.02, bottomY - 0.14);
    if (clearY < baseCeilingY) {
      const lowered = THREE.MathUtils.lerp(baseCeilingY, clearY, w);
      if (lowered < targetCeilingY) {
        targetCeilingY = lowered;
      }
    }
  };

  if (zone.doorLintels && zone.doorLintels.length > 0) {
    for (const lintel of zone.doorLintels) {
      if (lintel.bottomY >= baseCeilingY + 0.05) continue;
      if (isLintelBlockingOverhead(lintel, zone.colliders)) continue;
      evalLintelBox(lintel.minX, lintel.maxX, lintel.minZ, lintel.maxZ, lintel.bottomY);
    }
  } else {
    for (const d of zone.swingingDoors) {
      evalLintelBox(
        d.worldPos.x - 0.12,
        d.worldPos.x + 0.12,
        d.worldPos.z - 0.12,
        d.worldPos.z + 0.12,
        d.baseY + 2.62
      );
    }
  }

  const maxDrop = Math.max(0.01, baseCeilingY - 2.02);
  const dipAmount = Math.max(0, Math.min(1, (baseCeilingY - targetCeilingY) / maxDrop));
  return { baseCeilingY, targetCeilingY, dipAmount };
}

// ============================================================================
// Phase 1 Surgeon Director: Haunt Cycle, 6-Pose Crossfading, Ceiling Hunt, Lockers & Doors
// ============================================================================

export class SurgeonDirector {
  private asset: SurgeonLoadedAsset | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private walkAction: THREE.AnimationAction | null = null;
  private idleAction: THREE.AnimationAction | null = null;
  private floatingAction: THREE.AnimationAction | null = null;
  private standUpAction: THREE.AnimationAction | null = null;
  private scaredAction: THREE.AnimationAction | null = null;
  private crawlAction: THREE.AnimationAction | null = null;
  private landingAction: THREE.AnimationAction | null = null;
  private currentPose: SurgeonPose | null = null;
  private attachedRoot: THREE.Object3D | null = null;

  private activeZoneId: ZoneId | null = null;
  private navCache = new Map<ZoneId, ZoneNavGrid>();
  private navGrid: ZoneNavGrid | null = null;
  private lastDifficulty: DifficultyMode = 'normal';

  public hauntPhase: SurgeonHauntPhase = 'dormant';
  public state: SurgeonAIState = 'patrol';
  public readonly position = new THREE.Vector3(0, 0, 0);
  public yaw = 0;

  private huntUnlocked = false;
  private loungeSequence: SurgeonLoungeSequencePhase = 'none';
  private loungeStandUpTime = 0.25;
  private loungeSeatPos = new THREE.Vector3(-3.26, 0, -14.85);
  private loungeSeatYaw = Math.PI / 2;

  private phaseTimer = 140;
  private banishDormantOverride = 0;
  private vanishReason: 'expired' | 'crucifix' = 'expired';
  private scaredVanishDuration = 2.3;
  private isFirstLoungeHunt = false;
  private allowCeilingHunt = false;
  private hasCeilingJumpedDown = false;
  private directorZoneOverride = false;
  private directorCeilingGraceTimer = 0;
  private jumpDownTimer = 0;
  private jumpDownImpactFired = false;
  private jumpDownStartY = 3.56;
  private ceilingBlend = 0;
  private doorwayDip = 0;
  private currentCeilingHeightY = 3.56;
  private currentZone: BuiltZone | null = null;
  private chaseExtensionUsed = 0;
  private modelOpacity = 0;
  private hoverY = 0;
  private lastWarningSec = -1;
  private humCooldown = 0;

  private waypoints: Array<{ x: number; z: number }> = [];
  private waypointIdx = 0;
  private pathTimer = 0;
  private patrolPauseTimer = 0;
  private spotDelayTimer = 0;
  private doorPauseTimer = 0;
  private attackCooldownTimer = 0;
  private investigateTimer = 0;
  private sightMemoryTimer = 0;
  private stepDistAccum = 0;
  private mixerAccum = 0;
  private alertCooldown = 0;
  private stuckTimer = 0;
  private stuckRecoverCooldown = 0;
  private blockedTargets = new Map<string, number>();
  private pendingDoor: SwingingDoor | null = null;
  private postDoorState: 'patrol' | 'investigate' | 'chase' | 'inspect_locker' = 'patrol';
  private lastMovedCheckPos = new THREE.Vector2();
  private targetPos = new THREE.Vector2();
  private lastBlockedDoorPos: { x: number; z: number } | null = null;
  private currentlySpottedFlag = false;
  private lockerInspectCooldown = 0;
  private lockerInspectedInHaunt = false;
  private inspectSubPhase: 'approach' | 'stare' = 'approach';
  private inspectTimer = 0;
  private inspectLockerTarget: SurgeonActiveLockerContext | null = null;
  private peekGlitchIntensity = 0;
  private peekGlitchCueCooldown = 0;
  private lastShadowAllowed = true;
  private lastAppliedMeshShadow: boolean | null = null;
  private lastHasPlayerLos = false;
  private lastDistToPlayer = Infinity;
  private lastElapsed = 0;
  private loungeResolvePhase: 'none' | 'approach' | 'pause' | 'turn_walk_away' = 'none';
  private loungeResolveTimer = 0;
  private loungeResolveSpot = { x: 0, z: 0 };
  private loungeResolveLook = { x: 0, z: 0 };
  private loungeResolveWalked = 0;
  private loungeResolveAwayTarget = { x: 0, z: 0 };
  private loungeResolveIsBed = false;
  private floorCrawlHunt = false;
  private unseenSearchPhase: 'none' | 'searching' | 'approach_vanish' | 'pause_vanish' = 'none';
  private unseenSearchTimer = 0;
  private unseenSearchPause = 0;
  private unseenSearchCueTimer = 7.5;
  private unseenSearchHumTimer = 1.6;
  private unseenSearchFirstLegDone = false;
  private unseenSearchStuckTimer = 0;
  private unseenSearchApproachTimer = 0;
  private unseenVanishSpot = { x: 0, z: 0 };
  private unseenVanishLook = { x: 0, z: 0 };
  private forcedLockerOpenTimer = 0;
  private forcedLockerOpenId: string | null = null;
  private static readonly UNSEEN_SEARCH_DURATION = 60.0;

  public isLoaded(): boolean {
    return this.asset !== null;
  }

  public setHuntUnlocked(unlocked: boolean): void {
    this.huntUnlocked = unlocked;
  }

  public isHuntUnlocked(): boolean {
    return this.huntUnlocked;
  }

  public getLoungeSequencePhase(): SurgeonLoungeSequencePhase {
    return this.loungeSequence;
  }

  public getHauntPhase(): SurgeonHauntPhase {
    return this.hauntPhase;
  }

  public getPhaseRemaining(): number {
    return Math.max(0, this.phaseTimer);
  }

  public getInspectGlitchIntensity(): number {
    if (
      this.hauntPhase === 'active' &&
      this.state === 'inspect_locker' &&
      this.inspectSubPhase === 'stare'
    ) {
      return this.peekGlitchIntensity;
    }
    return 0;
  }

  public getWarningText(): string | null {
    if (this.hauntPhase !== 'warning') return null;
    const secs = Math.max(1, Math.ceil(this.phaseTimer));
    return this.allowCeilingHunt
      ? `SURGEON APPROACHING ABOVE — READY CRUCIFIX OR HIDE (${secs}s)`
      : `LIGHTS FLICKER · HE IS COMING — HIDE NOW (${secs}s)`;
  }

  public isActiveInScene(): boolean {
    return (
      Boolean(this.activeZoneId) &&
      (this.hauntPhase === 'appearing' || this.hauntPhase === 'active' || this.hauntPhase === 'vanishing')
    );
  }

  public isOnCeilingNow(): boolean {
    return (
      this.isActiveInScene() &&
      this.allowCeilingHunt &&
      !this.hasCeilingJumpedDown &&
      this.jumpDownTimer <= 0 &&
      this.hauntPhase !== 'vanishing' &&
      this.loungeSequence === 'none'
    );
  }

  public isPlayerCurrentlySpotted(): boolean {
    return (
      this.hauntPhase === 'active' &&
      (this.currentlySpottedFlag || this.state === 'chase' || this.state === 'spot_delay')
    );
  }

  public getProximityTo(pos: THREE.Vector3): number {
    if (!this.isActiveInScene()) return 0;
    const d = Math.hypot(pos.x - this.position.x, pos.z - this.position.z);
    if (d >= 18.0) return 0;
    const raw = Math.max(0, Math.min(1, (18.0 - d) / (18.0 - 2.4)));
    return raw * Math.max(0.25, this.modelOpacity);
  }

  private targetBlacklistKey(x: number, z: number): string {
    return `${Math.round(x * 2) / 2},${Math.round(z * 2) / 2}`;
  }

  private blacklistTarget(x: number, z: number, durationSec = 18.0): void {
    this.blockedTargets.set(this.targetBlacklistKey(x, z), this.lastElapsed + durationSec);
  }

  private isTargetBlacklisted(x: number, z: number): boolean {
    const key = this.targetBlacklistKey(x, z);
    const exp = this.blockedTargets.get(key);
    if (exp === undefined) return false;
    if (this.lastElapsed >= exp) {
      this.blockedTargets.delete(key);
      return false;
    }
    return true;
  }

  private recoverFromStuck(zone: BuiltZone, failedTarget?: { x: number; z: number }): void {
    if (failedTarget) {
      this.blacklistTarget(failedTarget.x, failedTarget.z, 18.0);
    }
    if (!this.navGrid || this.stuckRecoverCooldown > 0) return;
    this.stuckRecoverCooldown = 0.65;
    const safe = this.navGrid.resolveSafeOpenPos(
      this.position.x,
      this.position.z,
      zone.swingingDoors,
      zone.colliders,
      6
    );
    const distNudge = Math.hypot(safe.x - this.position.x, safe.z - this.position.z);
    if (distNudge > 0.04 && distNudge <= 2.6) {
      // Gently slide toward the nearest verified open cell so the Surgeon never freezes in corners or alcoves
      this.position.x = THREE.MathUtils.lerp(this.position.x, safe.x, 0.85);
      this.position.z = THREE.MathUtils.lerp(this.position.z, safe.z, 0.85);
      this.lastMovedCheckPos.set(this.position.x, this.position.z);
    }
  }

  public getFullDormantCooldown(difficulty: DifficultyMode): number {
    return this.rollDormantDuration(difficulty);
  }

  private rollDormantDuration(difficulty: DifficultyMode): number {
    if (difficulty === 'hard') {
      return SURGEON_DORMANT_MIN_SEC + Math.random() * 25;
    }
    if (difficulty === 'easy') {
      return 105 + Math.random() * 25;
    }
    return SURGEON_DORMANT_MIN_SEC + Math.random() * (SURGEON_DORMANT_MAX_SEC - SURGEON_DORMANT_MIN_SEC);
  }

  private rollActiveDuration(difficulty: DifficultyMode): number {
    return difficulty === 'easy' ? 45 : 60;
  }

  private setupMixerActions(loaded: SurgeonLoadedAsset): void {
    if (this.mixer) return;
    this.mixer = new THREE.AnimationMixer(loaded.root);
    if (loaded.walkClip) {
      this.walkAction = this.mixer.clipAction(loaded.walkClip);
      this.walkAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (loaded.idleClip) {
      this.idleAction = this.mixer.clipAction(loaded.idleClip);
      this.idleAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (loaded.floatingClip) {
      this.floatingAction = this.mixer.clipAction(loaded.floatingClip);
      this.floatingAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (loaded.standUpClip) {
      this.standUpAction = this.mixer.clipAction(loaded.standUpClip);
      this.standUpAction.setLoop(THREE.LoopOnce, 1);
      this.standUpAction.clampWhenFinished = true;
    }
    if (loaded.scaredClip) {
      this.scaredAction = this.mixer.clipAction(loaded.scaredClip);
      this.scaredAction.setLoop(THREE.LoopOnce, 1);
      this.scaredAction.clampWhenFinished = true;
    }
    if (loaded.crawlClip) {
      this.crawlAction = this.mixer.clipAction(loaded.crawlClip);
      this.crawlAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (loaded.landingClip) {
      this.landingAction = this.mixer.clipAction(loaded.landingClip);
      this.landingAction.setLoop(THREE.LoopOnce, 1);
      this.landingAction.clampWhenFinished = true;
    }
    this.currentPose = null;
    if (this.loungeSequence !== 'none') {
      this.applyLoungePoseAction();
    } else if (this.hauntPhase === 'active') {
      const startCrawl = this.allowCeilingHunt && !this.hasCeilingJumpedDown;
      this.setPose(startCrawl ? 'crawl' : 'walk', 0.01);
    } else {
      this.setPose('floating', 0.01);
    }
  }

  private applyLoungePoseAction(): void {
    if (!this.mixer) return;
    const action = this.standUpAction ?? this.idleAction ?? this.walkAction;
    if (!action) return;
    this.walkAction?.stop();
    this.idleAction?.stop();
    this.floatingAction?.stop();
    this.scaredAction?.stop();
    this.crawlAction?.stop();
    this.landingAction?.stop();
    action.enabled = true;
    action.reset();
    action.setEffectiveWeight(1);
    action.setEffectiveTimeScale(this.loungeSequence === 'standing_up' ? 1.15 : 1.0);
    action.time = this.loungeStandUpTime;
    action.paused = this.loungeSequence === 'awaiting_turn';
    action.play();
    this.currentPose = 'stand_up';
    this.mixer.update(0);
  }

  private getActionForPose(pose: SurgeonPose): THREE.AnimationAction | null {
    if (pose === 'stand_up') return this.standUpAction ?? this.idleAction ?? this.walkAction;
    if (pose === 'scared') return this.scaredAction ?? this.floatingAction ?? this.idleAction ?? this.walkAction;
    if (pose === 'crawl') return this.crawlAction ?? this.walkAction ?? this.idleAction;
    if (pose === 'landing') return this.landingAction ?? this.idleAction ?? this.walkAction;
    if (pose === 'idle') return this.idleAction ?? this.walkAction;
    if (pose === 'floating') return this.floatingAction ?? this.idleAction ?? this.walkAction;
    return this.walkAction ?? this.idleAction;
  }

  private setPose(nextPose: SurgeonPose, fadeDur = 0.28): void {
    if (!this.mixer) return;
    const nextAction = this.getActionForPose(nextPose);
    if (!nextAction) return;

    if (
      this.currentPose === nextPose &&
      (nextAction.isRunning() || nextPose === 'landing' || nextPose === 'scared')
    ) {
      return;
    }

    const prevAction = this.currentPose ? this.getActionForPose(this.currentPose) : null;
    nextAction.enabled = true;
    nextAction.paused = false;
    nextAction.reset();
    if (nextPose === 'landing' && this.landingAction && nextAction === this.landingAction) {
      const clipDur = this.asset?.landingClip?.duration ?? 2.033;
      nextAction.setEffectiveTimeScale(clipDur / JUMP_DOWN_DURATION);
    } else {
      nextAction.setEffectiveTimeScale(1);
    }
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, Math.max(0.05, fadeDur), true);
    }
    this.currentPose = nextPose;
  }

  private updateGhostGlow(): void {
    if (!this.asset) return;
    const isSeatedWait = this.loungeSequence === 'awaiting_turn';
    const isFloating = this.hauntPhase === 'appearing' || this.hauntPhase === 'vanishing';
    const isTense =
      this.state === 'chase' ||
      this.state === 'spot_delay' ||
      this.state === 'inspect_locker' ||
      this.loungeSequence === 'standing_up' ||
      this.jumpDownTimer > 0;
    const activeAlpha = this.isActiveInScene() ? this.modelOpacity : 0;
    const glitch = this.getInspectGlitchIntensity();

    const pulse = isSeatedWait
      ? 1.0
      : isTense
        ? 0.86 + Math.sin(this.lastElapsed * 7.2) * 0.14
        : isFloating
          ? 0.88 + Math.sin(this.lastElapsed * 5.2) * 0.12
          : 0.90 + Math.sin(this.lastElapsed * 2.8) * 0.10;

    // On software WebGL without shadow maps, suppress wall-bleed when separated from player by walls
    const occlusionScale = !this.lastShadowAllowed && !this.lastHasPlayerLos ? 0.08 : 1.0;
    const glitchStrobe =
      glitch > 0.01 ? 0.6 + glitch * 1.15 * (0.5 + 0.5 * Math.sin(this.lastElapsed * 44.0)) : 1.0;

    const baseLight = isSeatedWait ? 0.28 : isFloating ? 3.5 : isTense ? 3.2 : 2.55;
    // Avoid 6-pass PointLight cubemap shadow rendering; Surgeon mesh casts shadows from flashlight & ceiling lights
    this.asset.ghostLight.castShadow = false;
    this.asset.ghostLight.intensity = baseLight * activeAlpha * pulse * occlusionScale * glitchStrobe;
    this.asset.ghostLight.color.setHex(
      glitch > 0.52 ? 0xbafff4 : isFloating ? 0x8cfbe4 : isTense ? 0x62f2c6 : 0x74f7d4
    );

    const emissiveStrength =
      ((isSeatedWait ? 0.07 : isFloating ? 0.42 : isTense ? 0.34 : 0.22) + glitch * 0.48) *
      activeAlpha *
      pulse;
    const glitchOpacityScale =
      glitch > 0.52 ? 0.55 + 0.42 * Math.abs(Math.cos(Math.floor(this.lastElapsed * 32) * 17.0)) : 1.0;
    for (let i = 0; i < this.asset.materials.length; i += 1) {
      const mat = this.asset.materials[i];
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.emissiveIntensity = emissiveStrength;
      }
      if (this.hauntPhase === 'active') {
        const base = this.asset.baseOpacities[i] ?? 1;
        mat.opacity = base * this.modelOpacity * glitchOpacityScale;
        const needsTransparent = mat.opacity < 0.995;
        if (mat.transparent !== needsTransparent) {
          mat.transparent = needsTransparent;
          mat.depthWrite = !needsTransparent;
          mat.needsUpdate = true;
        }
      }
    }
  }

  private applyModelOpacity(alpha: number): void {
    if (!this.asset) return;
    const clamped = Math.max(0, Math.min(1, alpha));
    this.modelOpacity = clamped;
    const isTranslucent = clamped < 0.995;
    for (let i = 0; i < this.asset.materials.length; i += 1) {
      const mat = this.asset.materials[i];
      const base = this.asset.baseOpacities[i] ?? 1;
      mat.opacity = base * clamped;
      if (mat.transparent !== isTranslucent) {
        mat.transparent = isTranslucent;
        mat.depthWrite = !isTranslucent;
        mat.needsUpdate = true;
      }
    }
    this.updateGhostGlow();
  }

  private isZoneAllowed(zoneId: ZoneId, allowAnyZone = false): boolean {
    return PHASE1_SURGEON_ZONES.has(zoneId) || allowAnyZone || this.directorZoneOverride;
  }

  private ensureZoneGrid(zone: BuiltZone): ZoneNavGrid {
    let grid = this.navCache.get(zone.zoneId);
    if (!grid) {
      grid = new ZoneNavGrid(zone);
      this.navCache.set(zone.zoneId, grid);
    }
    this.navGrid = grid;
    return grid;
  }

  public preload(): Promise<void> {
    return loadSurgeonModelOnce().then((loaded) => {
      if (!loaded) return;
      this.asset = loaded;
      this.setupMixerActions(loaded);
      this.applyModelOpacity(this.modelOpacity);
      if (
        this.activeZoneId &&
        this.attachedRoot &&
        this.isActiveInScene()
      ) {
        if (loaded.root.parent !== this.attachedRoot) {
          this.attachedRoot.add(loaded.root);
        }
        loaded.root.visible = true;
        loaded.root.position.set(this.position.x, this.position.y + this.hoverY, this.position.z);
        loaded.root.rotation.y = this.yaw;
        this.syncModelAndAnimation(0, 0, this.lastDistToPlayer);
      } else {
        loaded.root.visible = false;
      }
    });
  }

  public onZoneLoaded(
    zone: BuiltZone,
    scene: THREE.Scene,
    playerPos: THREE.Vector3,
    difficulty: DifficultyMode = this.lastDifficulty
  ): void {
    this.lastDifficulty = difficulty;
    this.directorZoneOverride = false;
    if (!PHASE1_SURGEON_ZONES.has(zone.zoneId)) {
      this.activeZoneId = null;
      this.navGrid = null;
      this.currentlySpottedFlag = false;
      this.detachFromScene();
      return;
    }

    this.preload();
    this.activeZoneId = zone.zoneId;
    this.attachedRoot = scene;
    this.ensureZoneGrid(zone);

    // Entering or transitioning zones keeps the player in safe dormant exploration first
    this.enterDormant(difficulty, Math.max(95, this.rollDormantDuration(difficulty) * 0.85), playerPos, zone);
  }

  private enterDormant(
    difficulty: DifficultyMode,
    durationSec?: number,
    playerPos?: THREE.Vector3,
    zone?: BuiltZone
  ): void {
    this.hauntPhase = 'dormant';
    this.state = 'patrol';
    this.loungeSequence = 'none';
    this.banishDormantOverride = 0;
    this.vanishReason = 'expired';
    this.isFirstLoungeHunt = false;
    this.hasCeilingJumpedDown = false;
    this.directorCeilingGraceTimer = 0;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    this.ceilingBlend = 0;
    this.doorwayDip = 0;
    this.currentCeilingHeightY = 3.56;
    this.currentZone = zone ?? null;
    this.phaseTimer = durationSec ?? this.rollDormantDuration(difficulty);
    this.chaseExtensionUsed = 0;
    this.hoverY = 0;
    this.lastWarningSec = -1;
    this.humCooldown = 0;
    this.waypoints = [];
    this.waypointIdx = 0;
    this.pathTimer = 0;
    this.patrolPauseTimer = 0;
    this.spotDelayTimer = 0;
    this.doorPauseTimer = 0;
    this.attackCooldownTimer = 0;
    this.investigateTimer = 0;
    this.sightMemoryTimer = 0;
    this.stuckTimer = 0;
    this.stuckRecoverCooldown = 0;
    this.blockedTargets.clear();
    this.pendingDoor = null;
    this.lastBlockedDoorPos = null;
    this.currentlySpottedFlag = false;
    this.lockerInspectCooldown = 0;
    this.lockerInspectedInHaunt = false;
    this.inspectSubPhase = 'approach';
    this.inspectTimer = 0;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.loungeResolvePhase = 'none';
    this.loungeResolveTimer = 0;
    this.loungeResolveWalked = 0;
    this.loungeResolveIsBed = false;
    this.applyModelOpacity(0);

    if (zone && playerPos && this.navGrid) {
      this.placeAtSafePatrolSpot(zone, playerPos, 18.0);
    }

    if (this.asset) {
      this.asset.modelPivot.position.set(0, 0, 0);
      this.asset.modelPivot.rotation.set(0, 0, 0);
      this.asset.ghostLight.position.set(0, 1.35, 0.04);
      this.asset.root.visible = false;
      if (this.asset.root.parent) {
        this.asset.root.parent.remove(this.asset.root);
      }
    }
    if (zone && !PHASE1_SURGEON_ZONES.has(zone.zoneId)) {
      this.directorZoneOverride = false;
    }
  }

  public detachFromScene(): void {
    this.attachedRoot = null;
    this.directorZoneOverride = false;
    this.directorCeilingGraceTimer = 0;
    this.currentlySpottedFlag = false;
    this.loungeSequence = 'none';
    this.isFirstLoungeHunt = false;
    this.hasCeilingJumpedDown = false;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    this.ceilingBlend = 0;
    this.doorwayDip = 0;
    this.currentCeilingHeightY = 3.56;
    this.currentZone = null;
    this.vanishReason = 'expired';
    if (this.asset) {
      this.asset.modelPivot.position.set(0, 0, 0);
      this.asset.modelPivot.rotation.set(0, 0, 0);
      this.asset.ghostLight.position.set(0, 1.35, 0.04);
      this.asset.ghostLight.intensity = 0;
      this.asset.root.visible = false;
      if (this.asset.root.parent) {
        this.asset.root.parent.remove(this.asset.root);
      }
    }
  }

  public resetToSafeDistance(
    zone: BuiltZone,
    playerPos: THREE.Vector3,
    difficulty: DifficultyMode = this.lastDifficulty
  ): void {
    this.lastDifficulty = difficulty;
    this.directorZoneOverride = false;
    if (!PHASE1_SURGEON_ZONES.has(zone.zoneId)) {
      this.activeZoneId = null;
      this.navGrid = null;
      this.detachFromScene();
      return;
    }
    if (!this.navGrid) return;
    this.enterDormant(difficulty, this.rollDormantDuration(difficulty), playerPos, zone);
  }

  public suppressForCorridorLoop(
    zone: BuiltZone,
    playerPos: THREE.Vector3,
    difficulty: DifficultyMode = this.lastDifficulty
  ): void {
    this.lastDifficulty = difficulty;
    if (this.hauntPhase === 'dormant' && !this.isActiveInScene()) return;
    if (!this.navGrid) {
      this.ensureZoneGrid(zone);
    }
    this.enterDormant(difficulty, this.rollDormantDuration(difficulty), playerPos, zone);
  }

  public startLoungeSofaSequence(
    zone: BuiltZone,
    scene: THREE.Scene,
    seatX = -3.26,
    seatZ = -14.85,
    seatYaw = Math.PI / 2
  ): void {
    // Idempotent guard: avoid double-spawning/flickering when preloaded behind a pausing tip
    if (
      this.activeZoneId === zone.zoneId &&
      this.loungeSequence === 'awaiting_turn' &&
      this.hauntPhase === 'active'
    ) {
      if (this.asset && this.asset.root.parent !== scene) {
        scene.add(this.asset.root);
      }
      if (this.asset) {
        this.asset.root.visible = true;
      }
      return;
    }

    this.activeZoneId = zone.zoneId;
    this.attachedRoot = scene;
    let grid = this.navCache.get(zone.zoneId);
    if (!grid) {
      grid = new ZoneNavGrid(zone);
      this.navCache.set(zone.zoneId, grid);
    }
    this.navGrid = grid;

    this.loungeSequence = 'awaiting_turn';
    this.loungeStandUpTime = 0.25;
    this.loungeSeatPos.set(seatX, 0, seatZ);
    this.loungeSeatYaw = seatYaw;

    this.hauntPhase = 'active';
    this.state = 'patrol';
    this.phaseTimer = 999;
    this.chaseExtensionUsed = 0;
    this.banishDormantOverride = 0;
    this.vanishReason = 'expired';
    this.isFirstLoungeHunt = true;
    this.hasCeilingJumpedDown = false;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    this.ceilingBlend = 0;
    this.doorwayDip = 0;
    this.currentCeilingHeightY = 3.56;
    this.currentZone = zone;
    this.currentlySpottedFlag = false;
    this.waypoints = [];
    this.waypointIdx = 0;
    this.pendingDoor = null;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.loungeResolvePhase = 'none';
    this.loungeResolveTimer = 0;
    this.loungeResolveWalked = 0;
    this.loungeResolveIsBed = false;
    this.floorCrawlHunt = false;
    this.unseenSearchPhase = 'none';
    this.unseenSearchTimer = 0;
    this.forcedLockerOpenTimer = 0;
    this.forcedLockerOpenId = null;

    this.position.set(seatX, 0, seatZ);
    this.yaw = seatYaw;
    this.hoverY = -0.1;

    this.applyModelOpacity(1.0);
    if (this.asset) {
      this.asset.modelPivot.position.set(0, 0, 0);
      this.asset.modelPivot.rotation.set(0, 0, 0);
      this.asset.ghostLight.position.set(0, 1.35, 0.04);
      if (this.asset.root.parent !== scene) {
        scene.add(this.asset.root);
      }
      this.asset.root.visible = true;
      this.asset.root.position.set(this.position.x, this.hoverY, this.position.z);
      this.asset.root.rotation.y = this.yaw;
      this.applyLoungePoseAction();
      this.updateGhostGlow();
    }
  }

  public triggerLoungeStandUp(playerPos: THREE.Vector3): void {
    if (this.loungeSequence !== 'awaiting_turn') return;
    this.loungeSequence = 'standing_up';
    this.loungeStandUpTime = 0.65;
    this.currentlySpottedFlag = true;
    this.targetPos.set(playerPos.x, playerPos.z);
    if (this.standUpAction) {
      this.standUpAction.enabled = true;
      this.standUpAction.paused = false;
      this.standUpAction.time = 0.65;
      this.standUpAction.setEffectiveTimeScale(1.15);
      this.standUpAction.setEffectiveWeight(1);
      this.standUpAction.play();
      this.currentPose = 'stand_up';
    }
    this.updateGhostGlow();
  }

  private findDirectorSummonSpot(
    zone: BuiltZone,
    grid: ZoneNavGrid,
    playerPos: THREE.Vector3,
    lookDir: { x: number; z: number },
    mode: 'floor' | 'ceiling' = 'floor'
  ): { x: number; z: number } {
    const lLen = Math.hypot(lookDir.x, lookDir.z) || 1;
    const fx = lookDir.x / lLen;
    const fz = lookDir.z / lLen;
    const perpX = -fz;
    const perpZ = fx;

    const isSpotClear = (cx: number, cz: number, requireLos: boolean): boolean => {
      const cell = grid.worldToCell(cx, cz);
      if (grid.cells[cell.idx] !== 0) return false;
      if (isEnemyPosBlocked(cx, cz, zone.colliders, zone.swingingDoors).blocked) return false;
      if (mode === 'ceiling') {
        const spawnYaw = Math.atan2(playerPos.x - cx, playerPos.z - cz);
        const ceilY = computeCeilingHeightTarget(cx, cz, spawnYaw, zone).targetCeilingY;
        if (getCeilingWallOverlap(cx, cz, spawnYaw, zone, ceilY).blocked) return false;
      }
      if (
        requireLos &&
        !hasEnemyLineOfSight(cx, cz, playerPos.x, playerPos.z, zone.colliders, zone.swingingDoors)
      ) {
        return false;
      }
      return true;
    };

    const forwardDists = [6.5, 5.2, 8.0, 4.2, 9.6, 3.2];
    const laterals = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2];
    for (const d of forwardDists) {
      for (const lat of laterals) {
        const cx = playerPos.x + fx * d + perpX * lat;
        const cz = playerPos.z + fz * d + perpZ * lat;
        if (isSpotClear(cx, cz, true)) {
          return { x: cx, z: cz };
        }
      }
    }

    const radialDists = [5.5, 4.2, 7.4, 9.2, 3.0];
    for (const d of radialDists) {
      for (let i = 0; i < 16; i += 1) {
        const ang = (i / 16) * Math.PI * 2;
        const cx = playerPos.x + Math.cos(ang) * d;
        const cz = playerPos.z + Math.sin(ang) * d;
        if (isSpotClear(cx, cz, true)) {
          return { x: cx, z: cz };
        }
      }
    }

    for (const d of [5.5, 4.0, 7.5, 10.0, 2.6]) {
      for (let i = 0; i < 16; i += 1) {
        const ang = (i / 16) * Math.PI * 2;
        const cx = playerPos.x + Math.cos(ang) * d;
        const cz = playerPos.z + Math.sin(ang) * d;
        if (isSpotClear(cx, cz, false)) {
          return { x: cx, z: cz };
        }
      }
    }

    let fallback = grid.patrolPoints[0] ?? { x: zone.spawnPos.x, z: zone.spawnPos.z };
    let bestScore = -Infinity;
    for (const pt of grid.patrolPoints) {
      if (isEnemyPosBlocked(pt.x, pt.z, zone.colliders, zone.swingingDoors).blocked) continue;
      if (mode === 'ceiling') {
        const spawnYaw = Math.atan2(playerPos.x - pt.x, playerPos.z - pt.z);
        const ceilY = computeCeilingHeightTarget(pt.x, pt.z, spawnYaw, zone).targetCeilingY;
        if (getCeilingWallOverlap(pt.x, pt.z, spawnYaw, zone, ceilY).centerBlocked) continue;
      }
      const dist = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
      const score = dist >= 4.0 ? -Math.abs(dist - 8.0) : dist - 40;
      if (score > bestScore) {
        bestScore = score;
        fallback = pt;
      }
    }
    return fallback;
  }

  public summonNearPlayer(
    zone: BuiltZone,
    scene: THREE.Scene,
    playerPos: THREE.Vector3,
    lookDir: { x: number; z: number },
    mode: 'floor' | 'ceiling',
    difficulty: DifficultyMode = this.lastDifficulty
  ): void {
    this.lastDifficulty = difficulty;
    this.directorZoneOverride = true;
    this.activeZoneId = zone.zoneId;
    this.currentZone = zone;
    this.attachedRoot = scene;
    const grid = this.ensureZoneGrid(zone);
    this.preload();

    const spot = this.findDirectorSummonSpot(zone, grid, playerPos, lookDir, mode);
    const distToPlayer = Math.hypot(playerPos.x - spot.x, playerPos.z - spot.z);

    this.loungeSequence = 'none';
    this.isFirstLoungeHunt = false;
    this.banishDormantOverride = 0;
    this.vanishReason = 'expired';
    this.allowCeilingHunt = mode === 'ceiling';
    this.hasCeilingJumpedDown = mode === 'floor';
    this.directorCeilingGraceTimer = mode === 'ceiling' ? 0.9 : 0;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    this.ceilingBlend = mode === 'ceiling' ? 1 : 0;
    this.doorwayDip = 0;
    this.hoverY = 0;

    this.hauntPhase = 'active';
    this.phaseTimer = 180;
    this.chaseExtensionUsed = 0;
    this.state = 'patrol';
    this.waypoints = [];
    this.waypointIdx = 0;
    this.pathTimer = 0;
    this.patrolPauseTimer = 0.25;
    this.spotDelayTimer = 0;
    this.doorPauseTimer = 0;
    this.attackCooldownTimer = 0;
    this.investigateTimer = 0;
    this.sightMemoryTimer = 0;
    this.stuckTimer = 0;
    this.pendingDoor = null;
    this.lastBlockedDoorPos = null;
    this.currentlySpottedFlag = false;
    this.lockerInspectCooldown = 4.0;
    this.lockerInspectedInHaunt = false;
    this.inspectSubPhase = 'approach';
    this.inspectTimer = 0;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;

    this.position.set(spot.x, 0, spot.z);
    this.yaw = Math.atan2(playerPos.x - spot.x, playerPos.z - spot.z);
    if (mode === 'ceiling') {
      this.updateCeilingPlacement(zone, 0, true);
    } else {
      this.currentCeilingHeightY = computeCeilingHeightTarget(spot.x, spot.z, this.yaw, zone).targetCeilingY;
    }
    this.lastMovedCheckPos.set(this.position.x, this.position.z);
    this.targetPos.set(this.position.x, this.position.z);
    this.lastDistToPlayer = distToPlayer;

    this.applyModelOpacity(1.0);
    this.setPose(mode === 'ceiling' ? 'crawl' : 'walk', 0.16);
    if (this.asset) {
      if (this.asset.root.parent !== scene) {
        scene.add(this.asset.root);
      }
      this.asset.root.visible = true;
      this.syncModelAndAnimation(0, 0, distToPlayer);
    }
    this.pickNextPatrolTarget(zone);
  }

  public applyDirectorModeChange(mode: 'floor' | 'ceiling'): void {
    const wantsCeiling = mode === 'ceiling';
    if (this.loungeSequence !== 'none') {
      this.loungeSequence = 'none';
      this.isFirstLoungeHunt = false;
      this.hauntPhase = 'active';
      this.phaseTimer = 180;
      this.hoverY = 0;
      this.state = 'patrol';
    }
    this.allowCeilingHunt = wantsCeiling;
    this.hasCeilingJumpedDown = !wantsCeiling;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    if (wantsCeiling) {
      this.directorCeilingGraceTimer = 0.9;
      if (this.state === 'spot_delay' || this.state === 'inspect_locker') {
        this.state = 'patrol';
        this.inspectLockerTarget = null;
      }
      if (this.currentZone) {
        this.updateCeilingPlacement(this.currentZone, 0, true);
      }
      if (this.isActiveInScene() && this.hauntPhase !== 'vanishing') {
        this.setPose('crawl', 0.22);
      }
    } else {
      this.directorCeilingGraceTimer = 0;
      if (this.isActiveInScene() && this.hauntPhase !== 'vanishing') {
        this.setPose('walk', 0.22);
      }
    }
  }

  public triggerDirectorJumpDown(playerPos: THREE.Vector3): boolean {
    if (
      !this.isActiveInScene() ||
      this.hauntPhase !== 'active' ||
      !this.allowCeilingHunt ||
      this.hasCeilingJumpedDown ||
      this.jumpDownTimer > 0
    ) {
      return false;
    }
    this.directorCeilingGraceTimer = 0;
    this.triggerCeilingJumpDown(playerPos);
    return true;
  }

  public banishByDirector(zone: BuiltZone, playerPos: THREE.Vector3): boolean {
    if (this.hauntPhase === 'warning') {
      this.enterDormant(this.lastDifficulty, 120, playerPos, zone);
      return true;
    }
    if (!this.isActiveInScene() || this.hauntPhase === 'vanishing') {
      return false;
    }
    this.loungeSequence = 'none';
    this.banishDormantOverride = 120;
    this.vanishReason = 'crucifix';
    this.isFirstLoungeHunt = false;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    const scaredDur = Math.max(2.15, (this.asset?.scaredClip?.duration ?? 2.3) - 0.05);
    this.scaredVanishDuration = scaredDur;
    this.hauntPhase = 'vanishing';
    this.phaseTimer = scaredDur;
    this.currentlySpottedFlag = false;
    this.waypoints = [];
    this.pendingDoor = null;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.setPose('scared', 0.14);
    return true;
  }

  public banishByCrucifix(
    zone: BuiltZone,
    playerPos: THREE.Vector3,
    lookDir: { x: number; z: number },
    minDormantSec = 68,
    allowAnyZone = false
  ): 'banished_active' | 'suppressed_warning' | 'no_target' {
    if (!this.navGrid || !this.isZoneAllowed(zone.zoneId, allowAnyZone)) {
      return 'no_target';
    }
    const banishDur = minDormantSec > 0 ? minDormantSec : this.rollDormantDuration(this.lastDifficulty);
    if (this.hauntPhase === 'warning') {
      this.enterDormant(this.lastDifficulty, banishDur, playerPos, zone);
      return 'suppressed_warning';
    }
    if (this.hauntPhase !== 'appearing' && this.hauntPhase !== 'active') {
      return 'no_target';
    }
    const dx = this.position.x - playerPos.x;
    const dz = this.position.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    const lLen = Math.hypot(lookDir.x, lookDir.z) || 1;
    const dot = dist > 0.001 ? (dx * (lookDir.x / lLen) + dz * (lookDir.z / lLen)) / dist : 1;
    const inSight =
      this.hauntPhase === 'appearing'
        ? dist <= 24.0
        : dist <= 4.5 ||
          (dist <= 16.5 &&
            dot >= 0.3 &&
            hasEnemyLineOfSight(
              this.position.x,
              this.position.z,
              playerPos.x,
              playerPos.z,
              zone.colliders,
              zone.swingingDoors
            ));
    if (!inSight) {
      return 'no_target';
    }

    this.banishDormantOverride = minDormantSec > 0 ? minDormantSec : this.rollDormantDuration(this.lastDifficulty);
    this.vanishReason = 'crucifix';
    this.isFirstLoungeHunt = false;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    const scaredDur = Math.max(2.15, (this.asset?.scaredClip?.duration ?? 2.3) - 0.05);
    this.scaredVanishDuration = scaredDur;
    this.hauntPhase = 'vanishing';
    this.phaseTimer = scaredDur;
    this.currentlySpottedFlag = false;
    this.waypoints = [];
    this.pendingDoor = null;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.setPose('scared', 0.14);
    return 'banished_active';
  }

  private beginAppearing(zone: BuiltZone, playerPos: THREE.Vector3, elapsed: number): void {
    this.placeAtSafePatrolSpot(zone, playerPos, 18.0);
    this.isFirstLoungeHunt = false;
    this.hasCeilingJumpedDown = false;
    this.jumpDownTimer = 0;
    this.jumpDownImpactFired = false;
    this.hauntPhase = 'appearing';
    this.phaseTimer = FADE_TRANSITION_DURATION;
    this.chaseExtensionUsed = 0;
    this.state = 'patrol';
    this.waypoints = [];
    this.waypointIdx = 0;
    this.patrolPauseTimer = 0.25;
    this.doorPauseTimer = 0;
    this.spotDelayTimer = 0;
    this.pendingDoor = null;
    this.currentlySpottedFlag = false;
    this.lockerInspectCooldown = 4.0;
    this.lockerInspectedInHaunt = false;
    this.inspectSubPhase = 'approach';
    this.inspectTimer = 0;
    this.inspectLockerTarget = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.ceilingBlend = this.allowCeilingHunt ? 1 : 0;
    this.hoverY = this.allowCeilingHunt ? 0 : 0.42 + Math.sin(elapsed * 2.4) * 0.08;
    if (this.allowCeilingHunt) {
      this.updateCeilingPlacement(zone, 0, true);
    }
    this.applyModelOpacity(0);
    this.setPose(this.allowCeilingHunt ? 'crawl' : 'floating', 0.15);

    if (this.asset && this.attachedRoot) {
      if (this.asset.root.parent !== this.attachedRoot) {
        this.attachedRoot.add(this.asset.root);
      }
      this.asset.root.visible = true;
      this.asset.root.position.set(this.position.x, this.position.y + this.hoverY, this.position.z);
      this.asset.root.rotation.y = this.yaw;
    }
  }

  private tryStageVisibleVanishSpot(ctx: SurgeonTickContext): void {
    if (!this.navGrid || !ctx.playerLookDir || ctx.activeLocker) return;
    const lx = ctx.playerLookDir.x;
    const lz = ctx.playerLookDir.z;
    const lLen = Math.hypot(lx, lz);
    if (lLen < 0.001) return;
    const fx = lx / lLen;
    const fz = lz / lLen;

    // If already cleanly visible ahead of player within mid-range, fade right where we stand
    const dxCur = this.position.x - ctx.playerPos.x;
    const dzCur = this.position.z - ctx.playerPos.z;
    const curDist = Math.hypot(dxCur, dzCur);
    if (curDist >= 3.0 && curDist <= 11.5) {
      const dot = (dxCur * fx + dzCur * fz) / curDist;
      if (
        dot >= 0.45 &&
        hasEnemyLineOfSight(
          this.position.x,
          this.position.z,
          ctx.playerPos.x,
          ctx.playerPos.z,
          ctx.zone.colliders,
          ctx.zone.swingingDoors
        )
      ) {
        return;
      }
    }

    // Occasionally materialize in front of the player's corridor sightline before dissolving
    if (Math.random() > 0.62) return;

    const perpX = -fz;
    const perpZ = fx;
    const distances = [6.6, 5.4, 8.0, 4.4];
    const laterals = [0, 0.45, -0.45, 0.9, -0.9];

    for (const d of distances) {
      for (const lat of laterals) {
        const cx = ctx.playerPos.x + fx * d + perpX * lat;
        const cz = ctx.playerPos.z + fz * d + perpZ * lat;
        const cell = this.navGrid.worldToCell(cx, cz);
        if (this.navGrid.cells[cell.idx] !== 0) continue;
        if (isEnemyPosBlocked(cx, cz, ctx.zone.colliders, ctx.zone.swingingDoors).blocked) continue;
        if (
          !hasEnemyLineOfSight(
            cx,
            cz,
            ctx.playerPos.x,
            ctx.playerPos.z,
            ctx.zone.colliders,
            ctx.zone.swingingDoors
          )
        ) {
          continue;
        }
        this.position.set(cx, 0, cz);
        this.yaw = Math.atan2(ctx.playerPos.x - cx, ctx.playerPos.z - cz);
        this.hoverY = 0.08;
        this.applyModelOpacity(1);
        if (this.asset) {
          this.asset.root.position.set(cx, this.hoverY, cz);
          this.asset.root.rotation.y = this.yaw;
        }
        return;
      }
    }
  }

  private beginVanishing(ctx: SurgeonTickContext, preserveCurrentSpot = false): void {
    if (this.hauntPhase === 'vanishing' || this.hauntPhase === 'dormant') return;
    if (!preserveCurrentSpot) {
      this.tryStageVisibleVanishSpot(ctx);
    }
    this.vanishReason = 'expired';
    this.hauntPhase = 'vanishing';
    this.phaseTimer = FADE_TRANSITION_DURATION + 0.35;
    this.currentlySpottedFlag = false;
    this.waypoints = [];
    this.pendingDoor = null;
    this.inspectLockerTarget = null;
    this.loungeResolvePhase = 'none';
    this.floorCrawlHunt = false;
    this.unseenSearchPhase = 'none';
    this.unseenSearchTimer = 0;
    this.forcedLockerOpenTimer = 0;
    this.forcedLockerOpenId = null;
    this.peekGlitchIntensity = 0;
    this.peekGlitchCueCooldown = 0;
    this.setPose('floating', 0.25);
    ctx.onHauntPhaseChange?.('vanishing', this.phaseTimer);
  }

  private placeAtSafePatrolSpot(zone: BuiltZone, playerPos: THREE.Vector3, minDist: number): void {
    if (!this.navGrid) return;
    const pts = this.navGrid.patrolPoints;
    let best = pts[0];
    let bestScore = -Infinity;
    for (const pt of pts) {
      const dist = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
      const blocked = isEnemyPosBlocked(pt.x, pt.z, zone.colliders, zone.swingingDoors).blocked;
      if (blocked) continue;
      const score = dist >= minDist ? dist : dist - 100;
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    }
    this.position.set(best.x, 0, best.z);
    this.lastMovedCheckPos.set(best.x, best.z);
    this.targetPos.set(best.x, best.z);
    this.yaw = Math.atan2(playerPos.x - best.x, playerPos.z - best.z);
  }

  private pickNextPatrolTarget(zone: BuiltZone, awayFrom?: { x: number; z: number }): void {
    if (!this.navGrid) return;
    const pts = this.navGrid.patrolPoints;
    if (pts.length === 0) return;

    const candidates = pts.filter((p) => {
      const d = Math.hypot(p.x - this.position.x, p.z - this.position.z);
      if (d < 4.5) return false;
      if (this.isTargetBlacklisted(p.x, p.z)) return false;
      if (awayFrom && Math.hypot(p.x - awayFrom.x, p.z - awayFrom.z) < 5.5) {
        return false;
      }
      if (
        this.lastBlockedDoorPos &&
        Math.hypot(p.x - this.lastBlockedDoorPos.x, p.z - this.lastBlockedDoorPos.z) < 5.5
      ) {
        return false;
      }
      return true;
    });
    const loungePool =
      this.isFirstLoungeHunt && candidates.length > 0
        ? candidates.filter((p) => Math.hypot(p.x - this.position.x, p.z - this.position.z) <= 16.0)
        : [];
    const pool = loungePool.length > 0 ? loungePool : candidates.length > 0 ? candidates : pts;
    const tries = Math.min(4, pool.length);
    for (let attempt = 0; attempt < tries; attempt += 1) {
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      const openPath = this.navGrid.findPath(
        this.position.x,
        this.position.z,
        chosen.x,
        chosen.z,
        zone.swingingDoors,
        zone.colliders,
        false
      );
      if (openPath && openPath.length > 0) {
        this.targetPos.set(chosen.x, chosen.z);
        this.waypoints = openPath;
        this.waypointIdx = 0;
        return;
      }
      const doorPath = this.navGrid.findPath(
        this.position.x,
        this.position.z,
        chosen.x,
        chosen.z,
        zone.swingingDoors,
        zone.colliders,
        true
      );
      if (doorPath && doorPath.length > 0) {
        this.targetPos.set(chosen.x, chosen.z);
        this.waypoints = doorPath;
        this.waypointIdx = 0;
        return;
      }
      this.blacklistTarget(chosen.x, chosen.z, 18.0);
    }
    this.waypoints = [];
    this.waypointIdx = 0;
  }

  private resolveCeilingWallClearance(zone: BuiltZone): void {
    for (let iter = 0; iter < 2; iter += 1) {
      const ov = getCeilingWallOverlap(
        this.position.x,
        this.position.z,
        this.yaw,
        zone,
        this.currentCeilingHeightY
      );
      if (!ov.blocked) break;
      const nx = this.position.x + ov.pushX;
      const nz = this.position.z + ov.pushZ;
      if (isEnemyPosBlocked(nx, nz, zone.colliders, zone.swingingDoors).blocked) break;
      const afterOv = getCeilingWallOverlap(nx, nz, this.yaw, zone, this.currentCeilingHeightY);
      if (afterOv.maxDepth < ov.maxDepth - 0.001) {
        this.position.x = nx;
        this.position.z = nz;
      } else {
        break;
      }
    }
  }

  private updateCeilingPlacement(zone: BuiltZone, dt: number, snap = false): void {
    const info = computeCeilingHeightTarget(this.position.x, this.position.z, this.yaw, zone);
    if (snap || dt <= 0) {
      this.doorwayDip = info.dipAmount;
      this.currentCeilingHeightY = info.targetCeilingY;
    } else {
      this.doorwayDip = THREE.MathUtils.damp(this.doorwayDip, info.dipAmount, 16, dt);
      this.currentCeilingHeightY = THREE.MathUtils.damp(
        this.currentCeilingHeightY,
        info.targetCeilingY,
        16,
        dt
      );
    }
    if ((this.allowCeilingHunt && !this.hasCeilingJumpedDown) || this.ceilingBlend > 0.25) {
      this.resolveCeilingWallClearance(zone);
    }
  }

  private triggerCeilingJumpDown(playerPos: THREE.Vector3): void {
    if (this.hasCeilingJumpedDown || this.jumpDownTimer > 0) return;
    if (this.currentZone) {
      this.updateCeilingPlacement(this.currentZone, 0, true);
    }
    this.hasCeilingJumpedDown = true;
    this.jumpDownTimer = JUMP_DOWN_DURATION;
    this.jumpDownImpactFired = false;
    this.jumpDownStartY = Math.max(2.2, this.currentCeilingHeightY);
    this.facePoint(playerPos.x, playerPos.z, 1, 16);
    this.setPose('landing', 0.1);
  }

  public update(ctx: SurgeonTickContext): void {
    const { zone, dt, elapsed, playerPos } = ctx;
    this.currentZone = zone;
    this.lastElapsed = elapsed;
    this.lastDifficulty = ctx.difficulty;
    this.directorCeilingGraceTimer = Math.max(0, this.directorCeilingGraceTimer - dt);
    this.stuckRecoverCooldown = Math.max(0, this.stuckRecoverCooldown - dt);
    this.allowCeilingHunt = Boolean(ctx.allowCeilingHunt) && !this.isFirstLoungeHunt;
    this.lastShadowAllowed = ctx.allowGhostShadow ?? !ctx.isSoftwareGl;
    if (this.asset && this.lastAppliedMeshShadow !== this.lastShadowAllowed) {
      this.lastAppliedMeshShadow = this.lastShadowAllowed;
      const enableMeshShadow = this.lastShadowAllowed;
      this.asset.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
          obj.castShadow = enableMeshShadow;
          obj.receiveShadow = enableMeshShadow;
        }
      });
    }
    if (!this.navGrid || !this.isZoneAllowed(zone.zoneId, Boolean(ctx.allowAnyZone))) {
      this.currentlySpottedFlag = false;
      this.peekGlitchIntensity = 0;
      return;
    }

    // 0. Scripted 1F Doctors Lounge seated-to-standing encounter
    if (this.loungeSequence === 'awaiting_turn') {
      const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.lastDistToPlayer = dist;
      this.lastHasPlayerLos = true;
      this.currentlySpottedFlag = false;
      this.position.copy(this.loungeSeatPos);
      this.yaw = this.loungeSeatYaw;
      this.hoverY = -0.1;
      if (this.standUpAction) {
        this.standUpAction.time = 0.25;
        this.standUpAction.paused = true;
      }
      if (this.asset && this.attachedRoot) {
        if (this.asset.root.parent !== this.attachedRoot) {
          this.attachedRoot.add(this.asset.root);
        }
        this.asset.root.visible = true;
      }
      this.syncModelAndAnimation(0, 0, dist);
      return;
    }

    if (this.loungeSequence === 'standing_up') {
      const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.lastDistToPlayer = dist;
      this.lastHasPlayerLos = true;
      this.currentlySpottedFlag = true;
      const standSpeed = 1.1;
      this.loungeStandUpTime += dt * standSpeed;
      const riseT = smoothstep01((this.loungeStandUpTime - 0.8) / 1.38);
      this.hoverY = THREE.MathUtils.lerp(-0.1, 0, riseT);

      // Step cleanly off the sofa into the open 1.0m walkway (x = -2.64) between West sofa and coffee table
      const stepT = smoothstep01((this.loungeStandUpTime - 1.35) / 0.95);
      const standExitX = this.loungeSeatPos.x + Math.sin(this.loungeSeatYaw) * 0.62;
      const standExitZ = this.loungeSeatPos.z + Math.cos(this.loungeSeatYaw) * 0.62;
      this.position.x = THREE.MathUtils.lerp(this.loungeSeatPos.x, standExitX, stepT);
      this.position.z = THREE.MathUtils.lerp(this.loungeSeatPos.z, standExitZ, stepT);

      if (this.loungeStandUpTime >= 2.28 && this.currentPose !== 'idle') {
        this.setPose('idle', 0.24);
      }
      if (this.loungeStandUpTime >= 1.95) {
        this.facePoint(playerPos.x, playerPos.z, dt, this.loungeStandUpTime >= 2.28 ? 4.8 : 2.2);
      }
      if (this.asset && this.attachedRoot) {
        if (this.asset.root.parent !== this.attachedRoot) {
          this.attachedRoot.add(this.asset.root);
        }
        this.asset.root.visible = true;
      }
      this.syncModelAndAnimation(dt, 0, dist);

      const dxToPlayer = playerPos.x - this.position.x;
      const dzToPlayer = playerPos.z - this.position.z;
      const desiredYaw = Math.atan2(dxToPlayer, dzToPlayer);
      let yawErr = desiredYaw - this.yaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;
      const turnedToPlayer = this.loungeStandUpTime >= 2.48 && Math.abs(yawErr) <= 0.24;

      if (this.loungeStandUpTime >= 2.95 || turnedToPlayer) {
        this.position.set(standExitX, 0, standExitZ);
        this.hoverY = 0;
        this.loungeSequence = 'none';
        this.huntUnlocked = true;
        this.isFirstLoungeHunt = true;
        this.hasCeilingJumpedDown = false;
        this.jumpDownTimer = 0;
        this.hauntPhase = 'active';
        this.phaseTimer = 60.0;
        this.chaseExtensionUsed = 0;
        this.state = 'chase';
        this.sightMemoryTimer = 10.0;
        this.currentlySpottedFlag = true;
        this.targetPos.set(playerPos.x, playerPos.z);
        this.pathTimer = PATH_RECALC_INTERVAL;
        const openRoute = this.navGrid.findPath(
          this.position.x,
          this.position.z,
          playerPos.x,
          playerPos.z,
          zone.swingingDoors,
          zone.colliders,
          false
        );
        const doorRoute =
          openRoute && openRoute.length > 0
            ? openRoute
            : this.navGrid.findPath(
                this.position.x,
                this.position.z,
                playerPos.x,
                playerPos.z,
                zone.swingingDoors,
                zone.colliders,
                true
              );
        this.waypoints = doorRoute && doorRoute.length > 0 ? doorRoute : [];
        this.waypointIdx = 0;
        this.lockerInspectCooldown = 1.5;
        this.lockerInspectedInHaunt = false;
        this.applyModelOpacity(1.0);
        this.setPose('walk', 0.22);
        this.syncModelAndAnimation(0, 1.95, dist);
        ctx.onHauntPhaseChange?.('active', this.phaseTimer);
      }
      return;
    }

    // 1. Pre-arrival & materialization / vanishing lifecycle
    if (this.hauntPhase === 'dormant') {
      this.currentlySpottedFlag = false;
      this.ceilingBlend = 0;
      if (!this.huntUnlocked || ctx.pauseStalkTimer) {
        return;
      }
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.hauntPhase = 'warning';
        this.phaseTimer = WARNING_DURATION;
        this.lastWarningSec = Math.ceil(this.phaseTimer);
        ctx.onHauntPhaseChange?.('warning', this.phaseTimer);
      }
      return;
    }

    if (this.hauntPhase === 'warning') {
      this.currentlySpottedFlag = false;
      this.ceilingBlend = 0;
      if (ctx.pauseStalkTimer) {
        return;
      }
      this.phaseTimer -= dt;
      const curSec = Math.max(0, Math.ceil(this.phaseTimer));
      if (curSec !== this.lastWarningSec) {
        this.lastWarningSec = curSec;
        ctx.onHauntPhaseChange?.('warning', this.phaseTimer);
      }
      if (this.phaseTimer <= 0) {
        this.beginAppearing(zone, playerPos, elapsed);
        ctx.onHauntPhaseChange?.('appearing', this.phaseTimer);
      }
      return;
    }

    if (this.hauntPhase === 'appearing') {
      this.currentlySpottedFlag = false;
      this.phaseTimer -= dt;
      const t = smoothstep01(1 - this.phaseTimer / FADE_TRANSITION_DURATION);
      this.applyModelOpacity(t);
      if (this.allowCeilingHunt) {
        this.ceilingBlend = 1;
        this.hoverY = 0;
        this.setPose('crawl', 0.2);
      } else {
        this.ceilingBlend = 0;
        this.hoverY = (1 - t) * 0.42 + Math.sin(elapsed * 2.4) * 0.08 * (1 - t * 0.6);
        this.setPose('floating', 0.2);
      }
      this.facePoint(playerPos.x, playerPos.z, dt, 2.8);
      if (this.allowCeilingHunt) {
        this.updateCeilingPlacement(zone, dt);
      }
      const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.syncModelAndAnimation(dt, 0, dist);

      if (this.phaseTimer <= 0) {
        this.hauntPhase = 'active';
        this.phaseTimer = this.rollActiveDuration(ctx.difficulty);
        this.hoverY = 0;
        this.applyModelOpacity(1);
        this.state = 'patrol';
        this.setPose(this.allowCeilingHunt ? 'crawl' : 'walk', 0.3);
        this.pickNextPatrolTarget(zone);
        ctx.onHauntPhaseChange?.('active', this.phaseTimer);
      }
      return;
    }

    if (this.hauntPhase === 'vanishing') {
      this.currentlySpottedFlag = false;
      this.phaseTimer -= dt;
      this.ceilingBlend = Math.max(0, this.ceilingBlend - dt * 4.5);

      if (this.vanishReason === 'crucifix') {
        const totalFade = Math.max(0.8, this.scaredVanishDuration);
        const rawT = 1 - this.phaseTimer / totalFade;
        const fadeT = smoothstep01((rawT - 0.14) / 0.86);
        this.applyModelOpacity(1 - fadeT);
        this.hoverY = 0;
        this.facePoint(playerPos.x, playerPos.z, dt, 5.2);
        this.setPose('scared', 0.14);
      } else {
        const totalFade = FADE_TRANSITION_DURATION + 0.35;
        const t = smoothstep01(1 - this.phaseTimer / totalFade);
        this.applyModelOpacity(1 - t);
        this.hoverY = 0.08 + t * 0.82 + Math.sin(elapsed * 2.8) * 0.07;
        this.facePoint(playerPos.x, playerPos.z, dt, 4.2);
        this.setPose('floating', 0.25);
      }

      const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.syncModelAndAnimation(dt, 0, dist);

      if (this.phaseTimer <= 0) {
        const dormantDur =
          this.banishDormantOverride > 0
            ? this.banishDormantOverride
            : this.rollDormantDuration(ctx.difficulty);
        this.banishDormantOverride = 0;
        this.enterDormant(ctx.difficulty, dormantDur, playerPos, zone);
        ctx.onHauntPhaseChange?.('dormant', this.phaseTimer);
      }
      return;
    }

    // 1B. Intelligent hiding resolution:
    // - If unseen with lights OFF inside a locker or under a bed: search nearby for 60s,
    //   then move right in front of the player, pause briefly, float up & fade out.
    // - If seen entering a locker: walk up, yank the door open, and catch the player.
    // - If seen crawling under a bed: drop into floor-crawl mode and hunt under the bed.
    if (this.hauntPhase === 'active' && !ctx.playerInvisible) {
      const hasPersonalLightNow = ctx.flashlightOn || ctx.heavyTorchOn;
      const distToPlayerNow = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.lastDistToPlayer = distToPlayerNow;

      // Track whether the Surgeon is actively crawling on the floor under a bed
      if (ctx.playerHidden && ctx.hideCompromised && ctx.playerUnderBed && !ctx.activeLocker) {
        this.floorCrawlHunt = true;
      } else if (!ctx.playerHidden || !ctx.playerUnderBed) {
        this.floorCrawlHunt = false;
      }

      // A) Compromised LOCKER: rush to locker, yank it open, catch player
      if (ctx.playerHidden && ctx.hideCompromised && ctx.activeLocker) {
        this.unseenSearchPhase = 'none';
        this.loungeResolvePhase = 'none';
        this.floorCrawlHunt = false;
        this.currentlySpottedFlag = true;
        this.state = 'chase';
        const stand = ctx.activeLocker.standPos;
        const distStand = Math.hypot(stand.x - this.position.x, stand.z - this.position.z);

        if (this.forcedLockerOpenId === ctx.activeLocker.id && this.forcedLockerOpenTimer > 0) {
          this.forcedLockerOpenTimer -= dt;
          this.facePoint(ctx.activeLocker.lookPos.x, ctx.activeLocker.lookPos.z, dt, 12.0);
          this.setPose('idle', 0.16);
          this.syncModelAndAnimation(dt, 0, distToPlayerNow);
          if (this.forcedLockerOpenTimer <= 0) {
            this.forcedLockerOpenId = null;
            if (ctx.difficulty === 'easy') {
              ctx.onNonLethalScare(this.position);
              this.beginVanishing(ctx, true);
              return;
            }
            this.state = 'attack_cooldown';
            this.attackCooldownTimer = 2.1;
            ctx.onAttackHit(this.position);
          }
          return;
        }

        if (distStand <= 0.88) {
          this.waypoints = [];
          this.forcedLockerOpenId = ctx.activeLocker.id;
          this.forcedLockerOpenTimer = 0.42;
          this.facePoint(ctx.activeLocker.lookPos.x, ctx.activeLocker.lookPos.z, dt, 14.0);
          ctx.onForceOpenLocker?.(ctx.activeLocker.id, this.position);
          ctx.onAlertSting(this.position);
          this.setPose('idle', 0.14);
          this.syncModelAndAnimation(dt, 0, distToPlayerNow);
          return;
        }

        if (this.pathTimer <= 0 || this.waypoints.length === 0) {
          this.pathTimer = PATH_RECALC_INTERVAL;
          const route =
            this.navGrid.findPath(
              this.position.x,
              this.position.z,
              stand.x,
              stand.z,
              zone.swingingDoors,
              zone.colliders,
              false
            ) ??
            this.navGrid.findPath(
              this.position.x,
              this.position.z,
              stand.x,
              stand.z,
              zone.swingingDoors,
              zone.colliders,
              true
            );
          this.waypoints = route && route.length > 0 ? route : [{ x: stand.x, z: stand.z }];
          this.waypointIdx = 0;
        }

        if (this.humCooldown <= 0 && distToPlayerNow <= 18.0) {
          this.humCooldown = 1.65;
          ctx.onHumPulse?.(this.position, Math.max(0.28, Math.min(1, (18.0 - distToPlayerNow) / 14.0)));
        }
        this.humCooldown = Math.max(0, this.humCooldown - dt);

        let movedSpeed = 0;
        if (this.waypointIdx < this.waypoints.length) {
          const wp = this.waypoints[this.waypointIdx];
          const wx = wp.x - this.position.x;
          const wz = wp.z - this.position.z;
          const distWp = Math.hypot(wx, wz);
          if (distWp < 0.34) {
            this.waypointIdx += 1;
          } else {
            const dirX = wx / distWp;
            const dirZ = wz / distWp;
            this.faceDirection(dirX, dirZ, dt, 10.5);
            const step = Math.min(distWp, (this.isFirstLoungeHunt ? 2.45 : 3.25) * dt);
            const nx = this.position.x + dirX * step;
            const nz = this.position.z + dirZ * step;
            const blk = isEnemyPosBlocked(nx, nz, zone.colliders, zone.swingingDoors);
            if (!blk.blocked) {
              this.position.x = nx;
              this.position.z = nz;
              movedSpeed = step / Math.max(0.0001, dt);
            } else if (blk.door && !blk.door.isOpen && !blk.door.locked && !blk.door.permanentlyLocked) {
              ctx.onOpenDoor(blk.door, this.position);
            } else {
              // Gentle axis slide + immediate repath so compromised locker rush never stalls silently
              const sx = isEnemyPosBlocked(this.position.x + dirX * step, this.position.z, zone.colliders, zone.swingingDoors);
              const sz = isEnemyPosBlocked(this.position.x, this.position.z + dirZ * step, zone.colliders, zone.swingingDoors);
              if (!sx.blocked) {
                this.position.x += dirX * step;
                movedSpeed = step / Math.max(0.0001, dt);
              } else if (!sz.blocked) {
                this.position.z += dirZ * step;
                movedSpeed = step / Math.max(0.0001, dt);
              } else {
                this.pathTimer = 0;
              }
            }
          }
        }
        if (movedSpeed > 0.2) {
          this.setPose('walk', 0.2);
          this.stepDistAccum += movedSpeed * dt;
          if (this.stepDistAccum >= 0.78) {
            this.stepDistAccum = 0;
            ctx.onFootstep(this.position, 0.94);
          }
        }
        this.syncModelAndAnimation(dt, movedSpeed, distToPlayerNow);
        return;
      }

      // B) Compromised UNDER BED: crawl on the floor straight toward the player & catch
      if (this.floorCrawlHunt && ctx.playerHidden && ctx.hideCompromised && ctx.playerUnderBed) {
        this.unseenSearchPhase = 'none';
        this.loungeResolvePhase = 'none';
        this.currentlySpottedFlag = true;
        this.state = 'chase';
        const dxBed = playerPos.x - this.position.x;
        const dzBed = playerPos.z - this.position.z;
        const distBed = Math.hypot(dxBed, dzBed);
        if (distBed <= 1.38) {
          this.facePoint(playerPos.x, playerPos.z, dt, 14.0);
          if (ctx.difficulty === 'easy') {
            ctx.onNonLethalScare(this.position);
            this.floorCrawlHunt = false;
            this.beginVanishing(ctx, true);
            return;
          }
          this.state = 'attack_cooldown';
          this.attackCooldownTimer = 2.1;
          ctx.onAttackHit(this.position);
          this.setPose('crawl', 0.16);
          this.syncModelAndAnimation(dt, 0, distBed);
          return;
        }
        const dirX = dxBed / (distBed || 1);
        const dirZ = dzBed / (distBed || 1);
        this.faceDirection(dirX, dirZ, dt, 9.5);
        const step = Math.min(distBed, (this.isFirstLoungeHunt ? 1.85 : 2.35) * dt);
        const nx = this.position.x + dirX * step;
        const nz = this.position.z + dirZ * step;
        const blk = isEnemyPosBlocked(nx, nz, zone.colliders, zone.swingingDoors, true);
        let movedSpeed = 0;
        if (!blk.blocked) {
          this.position.x = nx;
          this.position.z = nz;
          movedSpeed = step / Math.max(0.0001, dt);
        } else if (blk.door && !blk.door.isOpen && !blk.door.locked && !blk.door.permanentlyLocked) {
          ctx.onOpenDoor(blk.door, this.position);
        } else {
          // Try gentle axis slide under tight bed corners
          const sx = isEnemyPosBlocked(this.position.x + dirX * step, this.position.z, zone.colliders, zone.swingingDoors, true);
          const sz = isEnemyPosBlocked(this.position.x, this.position.z + dirZ * step, zone.colliders, zone.swingingDoors, true);
          if (!sx.blocked) {
            this.position.x += dirX * step;
            movedSpeed = step / Math.max(0.0001, dt);
          } else if (!sz.blocked) {
            this.position.z += dirZ * step;
            movedSpeed = step / Math.max(0.0001, dt);
          }
        }
        this.setPose('crawl', 0.22);
        this.stepDistAccum += movedSpeed * dt;
        if (this.stepDistAccum >= 0.85 && movedSpeed > 0.15) {
          this.stepDistAccum = 0;
          ctx.onFootstep(this.position, 0.56);
        }
        this.syncModelAndAnimation(dt, movedSpeed, distBed);
        return;
      }

      // C) Unseen with lights OFF inside a locker or under a bed:
      // Search around for ~1 full minute (60s), then appear directly in front of the player, float up, and fade out!
      const isCleanlyHiddenDark = ctx.playerHidden && !ctx.hideCompromised && !hasPersonalLightNow;
      if (isCleanlyHiddenDark) {
        if (this.unseenSearchPhase === 'none') {
          this.unseenSearchPhase = 'searching';
          this.unseenSearchTimer = 0;
          this.unseenSearchPause = 0.25;
          this.unseenSearchCueTimer = 6.0;
          this.unseenSearchHumTimer = 1.4;
          this.unseenSearchFirstLegDone = false;
          this.unseenSearchStuckTimer = 0;
          this.unseenSearchApproachTimer = 0;
          this.loungeResolvePhase = 'none';
          this.waypoints = [];
          this.waypointIdx = 0;
        }
        // Hold active timer while conducting the 1-minute search
        this.phaseTimer = Math.max(this.phaseTimer, 8.0);
        this.currentlySpottedFlag = false;
        this.forcedLockerOpenId = null;
        this.forcedLockerOpenTimer = 0;

        if (this.unseenSearchPhase === 'searching') {
          this.unseenSearchTimer += dt;
          this.unseenSearchCueTimer -= dt;
          this.unseenSearchHumTimer -= dt;
          if (this.unseenSearchHumTimer <= 0) {
            this.unseenSearchHumTimer = 2.8;
            if (distToPlayerNow <= 18.0) {
              const humInt = Math.max(0.24, Math.min(1, (18.0 - distToPlayerNow) / 14.0));
              ctx.onHumPulse?.(this.position, humInt);
            }
          }
          if (this.unseenSearchCueTimer <= 0) {
            this.unseenSearchCueTimer = 6.8 + Math.random() * 3.4;
            if (distToPlayerNow <= 14.0) {
              ctx.onDoorCheckCue(this.position);
              ctx.onHumPulse?.(this.position, 0.9);
            }
          }

          if (this.unseenSearchTimer >= SurgeonDirector.UNSEEN_SEARCH_DURATION) {
            // Stage vanish point at a verified clear cell in front of the player's hiding spot
            if (ctx.activeLocker) {
              this.unseenVanishSpot = this.navGrid.resolveSafeOpenPos(
                ctx.activeLocker.standPos.x,
                ctx.activeLocker.standPos.z,
                zone.swingingDoors,
                zone.colliders,
                6
              );
              this.unseenVanishLook = { ...ctx.activeLocker.lookPos };
            } else {
              const lx = ctx.playerLookDir?.x ?? 0;
              const lz = ctx.playerLookDir?.z ?? -1;
              const lLen = Math.hypot(lx, lz) || 1;
              const fx = lx / lLen;
              const fz = lz / lLen;
              let vx = playerPos.x + fx * 2.15;
              let vz = playerPos.z + fz * 2.15;
              if (
                isEnemyPosBlocked(vx, vz, zone.colliders, zone.swingingDoors).blocked ||
                !hasEnemyLineOfSight(vx, vz, playerPos.x, playerPos.z, zone.colliders, zone.swingingDoors)
              ) {
                for (const d of [1.85, 2.55, 1.5, 3.0]) {
                  const tx = playerPos.x + fx * d;
                  const tz = playerPos.z + fz * d;
                  if (!isEnemyPosBlocked(tx, tz, zone.colliders, zone.swingingDoors).blocked) {
                    vx = tx;
                    vz = tz;
                    break;
                  }
                }
              }
              this.unseenVanishSpot = this.navGrid.resolveSafeOpenPos(
                vx,
                vz,
                zone.swingingDoors,
                zone.colliders,
                6
              );
              this.unseenVanishLook = { x: playerPos.x, z: playerPos.z };
            }
            const vRoute =
              this.navGrid.findPath(
                this.position.x,
                this.position.z,
                this.unseenVanishSpot.x,
                this.unseenVanishSpot.z,
                zone.swingingDoors,
                zone.colliders,
                false
              ) ??
              this.navGrid.findPath(
                this.position.x,
                this.position.z,
                this.unseenVanishSpot.x,
                this.unseenVanishSpot.z,
                zone.swingingDoors,
                zone.colliders,
                true
              );
            this.hasCeilingJumpedDown = true;
            this.ceilingBlend = Math.min(this.ceilingBlend, 0.25);
            this.waypoints = vRoute && vRoute.length > 0 ? vRoute : [{ ...this.unseenVanishSpot }];
            this.waypointIdx = 0;
            this.unseenSearchStuckTimer = 0;
            this.unseenSearchApproachTimer = 7.0;
            this.unseenSearchPhase = 'approach_vanish';
            this.setPose('walk', 0.24);
            this.syncModelAndAnimation(dt, 0, distToPlayerNow);
            return;
          }

          if (this.unseenSearchPause > 0) {
            this.unseenSearchPause -= dt;
            const scanYaw = Math.sin(elapsed * 1.15) * 0.7;
            this.yaw += scanYaw * dt * 0.9;
            this.setPose('idle', 0.24);
            this.syncModelAndAnimation(dt, 0, distToPlayerNow);
            return;
          }

          // Post-crucifix unseen search: crawl on ceiling while sweeping halls, drop to floor when searching close to rooms/lockers
          if (this.allowCeilingHunt && !this.hasCeilingJumpedDown && distToPlayerNow <= 10.5) {
            this.triggerCeilingJumpDown(playerPos);
          }

          if (this.waypoints.length === 0 || this.waypointIdx >= this.waypoints.length) {
            let pickedTarget: { x: number; z: number } | null = null;
            if (!this.unseenSearchFirstLegDone) {
              this.unseenSearchFirstLegDone = true;
              if (ctx.activeLocker) {
                pickedTarget = this.navGrid.resolveSafeOpenPos(
                  ctx.activeLocker.standPos.x,
                  ctx.activeLocker.standPos.z,
                  zone.swingingDoors,
                  zone.colliders,
                  6
                );
              } else if (ctx.loudNoisePos) {
                pickedTarget = this.navGrid.resolveSafeOpenPos(
                  ctx.loudNoisePos.x,
                  ctx.loudNoisePos.z,
                  zone.swingingDoors,
                  zone.colliders,
                  6
                );
              }
            }
            if (!pickedTarget) {
              const tightPts = this.navGrid.patrolPoints.filter((p) => {
                if (this.isTargetBlacklisted(p.x, p.z)) return false;
                const dPlayer = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
                const dSelf = Math.hypot(p.x - this.position.x, p.z - this.position.z);
                return dPlayer >= 1.2 && dPlayer <= 10.5 && dSelf >= 0.9;
              });
              const widerPts =
                tightPts.length > 0
                  ? tightPts
                  : this.navGrid.patrolPoints.filter((p) => {
                      if (this.isTargetBlacklisted(p.x, p.z)) return false;
                      const dPlayer = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
                      const dSelf = Math.hypot(p.x - this.position.x, p.z - this.position.z);
                      return dPlayer >= 1.0 && dPlayer <= 16.5 && dSelf >= 0.7;
                    });
              const pool = widerPts.length > 0 ? widerPts : this.navGrid.patrolPoints;
              const maxTries = Math.min(4, pool.length);
              for (let attempt = 0; attempt < maxTries; attempt += 1) {
                const candidate = pool[Math.floor(Math.random() * pool.length)];
                const route =
                  this.navGrid.findPath(
                    this.position.x,
                    this.position.z,
                    candidate.x,
                    candidate.z,
                    zone.swingingDoors,
                    zone.colliders,
                    false
                  ) ??
                  this.navGrid.findPath(
                    this.position.x,
                    this.position.z,
                    candidate.x,
                    candidate.z,
                    zone.swingingDoors,
                    zone.colliders,
                    true
                  );
                if (route && route.length > 0) {
                  pickedTarget = candidate;
                  this.waypoints = route;
                  this.waypointIdx = 0;
                  this.unseenSearchStuckTimer = 0;
                  break;
                }
                this.blacklistTarget(candidate.x, candidate.z, 18.0);
              }
            } else {
              const route =
                this.navGrid.findPath(
                  this.position.x,
                  this.position.z,
                  pickedTarget.x,
                  pickedTarget.z,
                  zone.swingingDoors,
                  zone.colliders,
                  false
                ) ??
                this.navGrid.findPath(
                  this.position.x,
                  this.position.z,
                  pickedTarget.x,
                  pickedTarget.z,
                  zone.swingingDoors,
                  zone.colliders,
                  true
                );
              if (route && route.length > 0) {
                this.waypoints = route;
                this.waypointIdx = 0;
                this.unseenSearchStuckTimer = 0;
              } else {
                this.recoverFromStuck(zone, pickedTarget);
                this.waypoints = [];
              }
            }
          }

          let movedSpeed = 0;
          if (this.waypointIdx < this.waypoints.length) {
            const wp = this.waypoints[this.waypointIdx];
            const wx = wp.x - this.position.x;
            const wz = wp.z - this.position.z;
            const distWp = Math.hypot(wx, wz);
            if (distWp < 0.36) {
              this.waypointIdx += 1;
              this.unseenSearchStuckTimer = 0;
              if (this.waypointIdx >= this.waypoints.length) {
                this.unseenSearchPause = 0.85 + Math.random() * 0.75;
              }
            } else {
              const dirX = wx / distWp;
              const dirZ = wz / distWp;
              this.faceDirection(dirX, dirZ, dt, 7.8);
              const searchSpeed = this.allowCeilingHunt ? 2.08 : 1.88;
              const step = Math.min(distWp, searchSpeed * dt);
              const nx = this.position.x + dirX * step;
              const nz = this.position.z + dirZ * step;
              const blk = isEnemyPosBlocked(nx, nz, zone.colliders, zone.swingingDoors);
              if (!blk.blocked) {
                this.position.x = nx;
                this.position.z = nz;
                movedSpeed = step / Math.max(0.0001, dt);
                this.unseenSearchStuckTimer = 0;
              } else if (blk.door && !blk.door.isOpen && !blk.door.locked && !blk.door.permanentlyLocked) {
                ctx.onOpenDoor(blk.door, this.position);
                this.unseenSearchStuckTimer = 0;
              } else {
                // Slide cleanly past desks/corners/elevator alcove walls instead of freezing
                const sx = isEnemyPosBlocked(this.position.x + dirX * step, this.position.z, zone.colliders, zone.swingingDoors);
                const sz = isEnemyPosBlocked(this.position.x, this.position.z + dirZ * step, zone.colliders, zone.swingingDoors);
                if (!sx.blocked) {
                  this.position.x += dirX * step;
                  movedSpeed = step / Math.max(0.0001, dt);
                  this.unseenSearchStuckTimer = 0;
                } else if (!sz.blocked) {
                  this.position.z += dirZ * step;
                  movedSpeed = step / Math.max(0.0001, dt);
                  this.unseenSearchStuckTimer = 0;
                } else {
                  this.unseenSearchStuckTimer += dt;
                  if (this.unseenSearchStuckTimer >= 0.5) {
                    this.recoverFromStuck(zone, wp);
                    this.waypoints = [];
                    this.unseenSearchStuckTimer = 0;
                    this.unseenSearchPause = 0.2;
                  }
                }
              }
            }
          }
          if (movedSpeed > 0.2) {
            this.setPose(this.allowCeilingHunt && !this.hasCeilingJumpedDown ? 'crawl' : 'walk', 0.22);
            this.stepDistAccum += movedSpeed * dt;
            if (this.stepDistAccum >= 0.76) {
              this.stepDistAccum = 0;
              ctx.onFootstep(this.position, 0.86);
            }
          } else {
            this.setPose('idle', 0.24);
          }
          this.syncModelAndAnimation(dt, movedSpeed, distToPlayerNow);
          return;
        }

        if (this.unseenSearchPhase === 'approach_vanish') {
          this.unseenSearchApproachTimer -= dt;
          const distTarget = Math.hypot(
            this.unseenVanishSpot.x - this.position.x,
            this.unseenVanishSpot.z - this.position.z
          );
          if (distTarget <= 0.68 || this.unseenSearchApproachTimer <= 0) {
            // Ensure visible directly in front of player before floating & fading
            if (this.unseenSearchApproachTimer <= 0 && distTarget > 2.2) {
              if (!isEnemyPosBlocked(this.unseenVanishSpot.x, this.unseenVanishSpot.z, zone.colliders, zone.swingingDoors).blocked) {
                this.position.set(this.unseenVanishSpot.x, 0, this.unseenVanishSpot.z);
              }
            }
            this.waypoints = [];
            this.unseenSearchPhase = 'pause_vanish';
            this.unseenSearchPause = 1.15;
            this.setPose('idle', 0.22);
            ctx.onHumPulse?.(this.position, 0.95);
            this.syncModelAndAnimation(dt, 0, distToPlayerNow);
            return;
          }
          let movedSpeed = 0;
          if (this.waypointIdx < this.waypoints.length) {
            const wp = this.waypoints[this.waypointIdx];
            const wx = wp.x - this.position.x;
            const wz = wp.z - this.position.z;
            const distWp = Math.hypot(wx, wz);
            if (distWp < 0.34) {
              this.waypointIdx += 1;
            } else {
              const dirX = wx / distWp;
              const dirZ = wz / distWp;
              this.faceDirection(dirX, dirZ, dt, 8.5);
              const step = Math.min(distWp, 1.9 * dt);
              const nx = this.position.x + dirX * step;
              const nz = this.position.z + dirZ * step;
              const blk = isEnemyPosBlocked(nx, nz, zone.colliders, zone.swingingDoors);
              if (!blk.blocked) {
                this.position.x = nx;
                this.position.z = nz;
                movedSpeed = step / Math.max(0.0001, dt);
              } else if (blk.door && !blk.door.isOpen && !blk.door.locked && !blk.door.permanentlyLocked) {
                ctx.onOpenDoor(blk.door, this.position);
              } else {
                const sx = isEnemyPosBlocked(this.position.x + dirX * step, this.position.z, zone.colliders, zone.swingingDoors);
                const sz = isEnemyPosBlocked(this.position.x, this.position.z + dirZ * step, zone.colliders, zone.swingingDoors);
                if (!sx.blocked) {
                  this.position.x += dirX * step;
                  movedSpeed = step / Math.max(0.0001, dt);
                  this.unseenSearchStuckTimer = 0;
                } else if (!sz.blocked) {
                  this.position.z += dirZ * step;
                  movedSpeed = step / Math.max(0.0001, dt);
                  this.unseenSearchStuckTimer = 0;
                } else {
                  this.unseenSearchStuckTimer += dt;
                  if (this.unseenSearchStuckTimer >= 0.48) {
                    this.recoverFromStuck(zone, wp);
                    this.unseenSearchStuckTimer = 0;
                  }
                }
              }
            }
          }
          if (movedSpeed > 0.2) {
            this.setPose('walk', 0.22);
            this.stepDistAccum += movedSpeed * dt;
            if (this.stepDistAccum >= 0.78) {
              this.stepDistAccum = 0;
              ctx.onFootstep(this.position, 0.92);
            }
          }
          this.syncModelAndAnimation(dt, movedSpeed, distToPlayerNow);
          return;
        }

        if (this.unseenSearchPhase === 'pause_vanish') {
          this.unseenSearchPause -= dt;
          this.facePoint(this.unseenVanishLook.x, this.unseenVanishLook.z, dt, 8.5);
          this.setPose('idle', 0.22);
          this.syncModelAndAnimation(dt, 0, distToPlayerNow);
          if (this.unseenSearchPause <= 0) {
            this.unseenSearchPhase = 'none';
            this.unseenSearchTimer = 0;
            this.beginVanishing(ctx, true);
          }
          return;
        }
      } else if (this.unseenSearchPhase !== 'none') {
        // Player left cover, toggled Flashlight ON, or got compromised -> break unseen search!
        this.unseenSearchPhase = 'none';
        this.unseenSearchTimer = 0;
        if (hasPersonalLightNow || ctx.hideCompromised) {
          this.state = 'chase';
          this.sightMemoryTimer = 6.0;
          this.targetPos.set(playerPos.x, playerPos.z);
          this.pathTimer = 0;
        }
      }
    }

    // 2. Active haunt countdown (extends up to +12s while chasing, or finishes a cabinet check)
    const chasingNow = this.state === 'chase' || this.state === 'spot_delay';
    if (chasingNow && this.phaseTimer < 1.5 && this.chaseExtensionUsed < 12.0) {
      const grant = Math.min(4.0, 12.0 - this.chaseExtensionUsed);
      this.phaseTimer += grant;
      this.chaseExtensionUsed += grant;
    }
    this.phaseTimer -= dt;
    if (
      this.phaseTimer <= 0 &&
      this.state !== 'attack_cooldown' &&
      this.state !== 'inspect_locker' &&
      this.unseenSearchPhase === 'none'
    ) {
      this.beginVanishing(ctx);
      return;
    }

    this.pathTimer = Math.max(0, this.pathTimer - dt);
    this.alertCooldown = Math.max(0, this.alertCooldown - dt);
    this.humCooldown = Math.max(0, this.humCooldown - dt);
    this.lockerInspectCooldown = Math.max(0, this.lockerInspectCooldown - dt);

    const toPlayerX = playerPos.x - this.position.x;
    const toPlayerZ = playerPos.z - this.position.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    this.lastDistToPlayer = distToPlayer;

    if (this.humCooldown <= 0 && distToPlayer <= 16.5) {
      this.humCooldown = 1.45;
      const humInt = Math.max(0.18, Math.min(1, (16.5 - distToPlayer) / 14.0));
      ctx.onHumPulse?.(this.position, humInt);
    }

    // 3. Evaluate stealth, hiding spots, darkness & line of sight (nightVisionOn ignored)
    const hasPersonalLight = ctx.flashlightOn || ctx.heavyTorchOn;
    const inRoomLight = isPlayerInLitRoomLight(playerPos.x, playerPos.z, zone.flickerLights);
    const hasLos =
      distToPlayer <= 22.0 &&
      hasEnemyLineOfSight(
        this.position.x,
        this.position.z,
        playerPos.x,
        playerPos.z,
        zone.colliders,
        zone.swingingDoors
      );
    this.lastHasPlayerLos = hasLos;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const dirDot = distToPlayer > 0.001 ? (toPlayerX * fwdX + toPlayerZ * fwdZ) / distToPlayer : 1;
    const inVisionCone = dirDot >= 0.42;

    let spotted = false;
    let suspect = false;
    let noiseTargetPos: { x: number; z: number } | null = null;
    const noiseDb = ctx.playerNoiseDb ?? (ctx.playerSprinting ? 68 : 34);

    if (ctx.playerInvisible) {
      // Director Mode invisibility: Surgeon cannot detect or suspect the player
      spotted = false;
      suspect = false;
    } else if (ctx.playerHidden) {
      if (ctx.hideCompromised) {
        // Compromised hiding spot (flashlight left ON or breath released early): Surgeon tracks & spots player!
        if ((hasLos && distToPlayer <= 20.0) || distToPlayer <= 9.5) {
          spotted = true;
        } else if (distToPlayer <= 18.0) {
          suspect = true;
          noiseTargetPos = { x: playerPos.x, z: playerPos.z };
        }
      } else if (hasPersonalLight && ((hasLos && distToPlayer <= 14.0) || distToPlayer <= 5.0)) {
        // Leaving flashlight ON while hiding gives away position and compromises the locker/bed
        spotted = true;
        ctx.onCompromiseHideSpot?.();
      } else if (ctx.loudNoisePos && Math.hypot(ctx.loudNoisePos.x - this.position.x, ctx.loudNoisePos.z - this.position.z) <= 18.0) {
        suspect = true;
        noiseTargetPos = ctx.loudNoisePos;
      } else {
        // Hidden cleanly unseen and holding breath: Surgeon cannot detect player
        spotted = false;
        suspect = false;
      }
    } else if (hasLos) {
      const crouchFactor = ctx.playerCrouching ? 0.65 : 1.0;
      if (!hasPersonalLight && !inRoomLight) {
        const touchDist = ctx.playerCrouching ? 1.15 : 1.65;
        if (distToPlayer <= touchDist) {
          spotted = true;
        } else if ((ctx.playerSprinting && distToPlayer <= 4.4) || (noiseDb >= 54 && distToPlayer <= 8.5)) {
          suspect = true;
          noiseTargetPos = { x: playerPos.x, z: playerPos.z };
        }
      } else if (hasPersonalLight && !inRoomLight) {
        const coneRange = (ctx.heavyTorchOn ? 16.5 : 13.5) * crouchFactor;
        const closeLightRange = (ctx.heavyTorchOn ? 6.2 : 5.0) * crouchFactor;
        if ((inVisionCone && distToPlayer <= coneRange) || distToPlayer <= closeLightRange) {
          spotted = true;
        } else if (distToPlayer <= coneRange + 2.8) {
          suspect = true;
        }
      } else {
        const litRange = (ctx.heavyTorchOn ? 20.5 : 17.5) * crouchFactor;
        const closeLitRange = ctx.playerCrouching ? 2.4 : 3.6;
        if ((inVisionCone && distToPlayer <= litRange) || distToPlayer <= closeLitRange) {
          spotted = true;
        }
      }
    } else if (ctx.loudNoisePos) {
      const loudDist = Math.hypot(ctx.loudNoisePos.x - this.position.x, ctx.loudNoisePos.z - this.position.z);
      if (loudDist <= 22.0) {
        suspect = true;
        noiseTargetPos = ctx.loudNoisePos;
      }
    } else if (noiseDb >= 56 && distToPlayer <= 10.5) {
      suspect = true;
      noiseTargetPos = { x: playerPos.x, z: playerPos.z };
    }

    this.currentlySpottedFlag = spotted;

    if (this.jumpDownTimer > 0) {
      this.jumpDownTimer = Math.max(0, this.jumpDownTimer - dt);
      const p = 1 - this.jumpDownTimer / JUMP_DOWN_DURATION;
      const airRatio = 0.245;
      this.facePoint(playerPos.x, playerPos.z, dt, p < airRatio ? 10.0 : 5.0);
      if (p < airRatio) {
        const lungeStep = 1.65 * dt;
        const lx = this.position.x + Math.sin(this.yaw) * lungeStep;
        const lz = this.position.z + Math.cos(this.yaw) * lungeStep;
        if (
          !isEnemyPosBlocked(lx, lz, zone.colliders, zone.swingingDoors).blocked &&
          !getCeilingWallOverlap(lx, lz, this.yaw, zone, this.jumpDownStartY).centerBlocked
        ) {
          this.position.x = lx;
          this.position.z = lz;
        }
      } else if (!this.jumpDownImpactFired) {
        this.jumpDownImpactFired = true;
        ctx.onCeilingJumpDown?.(this.position);
      }
      this.setPose('landing', 0.1);
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      if (this.jumpDownTimer <= 0) {
        this.ceilingBlend = 0;
        if (!ctx.playerInvisible && (spotted || (hasLos && !ctx.playerHidden))) {
          this.state = 'chase';
          this.sightMemoryTimer = 4.2;
          this.targetPos.set(playerPos.x, playerPos.z);
          this.setPose('walk', 0.22);
        } else if (this.state === 'spot_delay' || this.state === 'chase') {
          this.state = ctx.playerHidden || ctx.playerInvisible ? 'patrol' : 'investigate';
          this.investigateTimer = 4.5;
          this.setPose('walk', 0.22);
        } else {
          this.state = 'patrol';
          this.setPose('walk', 0.22);
        }
        this.pathTimer = 0;
      }
      return;
    }

    // 4. State machine transitions
    if (this.state === 'attack_cooldown') {
      this.attackCooldownTimer -= dt;
      this.facePoint(playerPos.x, playerPos.z, dt, 8);
      this.setPose('idle', 0.18);
      if (this.attackCooldownTimer <= 0) {
        this.state = ctx.playerInvisible ? 'patrol' : spotted ? 'chase' : 'investigate';
        this.pathTimer = 0;
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (this.state === 'opening_door') {
      this.doorPauseTimer -= dt;
      this.setPose('idle', 0.2);
      if (this.pendingDoor) {
        this.facePoint(this.pendingDoor.worldPos.x, this.pendingDoor.worldPos.z, dt, 9.0);
      }
      if (this.doorPauseTimer <= 0) {
        const door = this.pendingDoor;
        this.pendingDoor = null;
        if (door && !door.isOpen && !door.locked && !door.permanentlyLocked) {
          ctx.onOpenDoor(door, this.position);
        }
        this.state = this.postDoorState;
        this.pathTimer = 0;
        this.waypoints = [];
        this.setPose('walk', 0.25);
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (this.state === 'door_pause') {
      this.doorPauseTimer -= dt;
      this.setPose('idle', 0.2);
      if (this.doorPauseTimer <= 0) {
        this.state = 'patrol';
        this.waypoints = [];
        this.pickNextPatrolTarget(zone);
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (this.state === 'spot_delay') {
      if (ctx.playerInvisible) {
        this.state = 'patrol';
        this.waypoints = [];
        this.pickNextPatrolTarget(zone);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      }
      this.spotDelayTimer -= dt;
      this.setPose('idle', 0.18);
      this.facePoint(playerPos.x, playerPos.z, dt, 9.0);
      if (spotted) {
        this.targetPos.set(playerPos.x, playerPos.z);
      }
      if (this.spotDelayTimer <= 0) {
        if (spotted || (hasLos && !ctx.playerHidden && distToPlayer <= 8.5)) {
          this.state = 'chase';
          this.sightMemoryTimer = 3.4;
          this.targetPos.set(playerPos.x, playerPos.z);
          this.pathTimer = 0;
        } else {
          this.state = 'investigate';
          this.investigateTimer = 4.2;
          this.pathTimer = 0;
        }
      }
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (ctx.playerInvisible && (this.state === 'chase' || this.state === 'investigate')) {
      this.state = 'patrol';
      this.waypoints = [];
      this.pickNextPatrolTarget(zone);
    }

    if (spotted) {
      if (
        this.allowCeilingHunt &&
        !this.hasCeilingJumpedDown &&
        this.ceilingBlend > 0.65 &&
        this.directorCeilingGraceTimer <= 0
      ) {
        if (this.alertCooldown <= 0) {
          this.alertCooldown = 6.5;
          ctx.onAlertSting(this.position);
        }
        this.targetPos.set(playerPos.x, playerPos.z);
        this.state = 'chase';
        this.sightMemoryTimer = 4.0;
        this.triggerCeilingJumpDown(playerPos);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      }
      if (ctx.hideCompromised && ctx.playerHidden) {
        // Compromised cover: keep full chase pressure immediately
        this.state = 'chase';
        this.sightMemoryTimer = 4.0;
        this.targetPos.set(playerPos.x, playerPos.z);
      } else if (this.state === 'patrol' || this.state === 'investigate' || this.state === 'inspect_locker') {
        if (this.alertCooldown <= 0) {
          this.alertCooldown = 6.5;
          ctx.onAlertSting(this.position);
        }
        this.state = 'spot_delay';
        this.spotDelayTimer = this.isFirstLoungeHunt ? 1.1 : 1.4;
        this.targetPos.set(playerPos.x, playerPos.z);
        this.inspectLockerTarget = null;
        this.setPose('idle', 0.18);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      } else {
        this.state = 'chase';
        this.sightMemoryTimer = 3.2;
        this.targetPos.set(playerPos.x, playerPos.z);
      }
    } else if (this.state === 'chase') {
      if (ctx.playerHidden && !ctx.hideCompromised) {
        // Player slipped cleanly into a locker or under a bed unseen
        this.state = 'investigate';
        this.investigateTimer = this.isFirstLoungeHunt ? 6.5 : 3.6;
        this.pathTimer = 0;
      } else {
        if (this.isFirstLoungeHunt && !ctx.playerInvisible && (hasLos || this.sightMemoryTimer > 3.5)) {
          this.targetPos.set(playerPos.x, playerPos.z);
          if (hasLos && distToPlayer <= 16.0) {
            this.sightMemoryTimer = Math.max(this.sightMemoryTimer, 6.0);
          }
        }
        this.sightMemoryTimer -= dt;
        if (this.sightMemoryTimer <= 0) {
          this.state = 'investigate';
          this.investigateTimer = this.isFirstLoungeHunt ? 6.5 : 4.2;
          this.pathTimer = 0;
        }
      }
    } else if (suspect && (this.state === 'patrol' || this.state === 'investigate')) {
      this.state = 'investigate';
      this.investigateTimer = Math.max(this.investigateTimer, 5.2);
      const tPos = noiseTargetPos ?? { x: playerPos.x, z: playerPos.z };
      this.targetPos.set(tPos.x, tPos.z);
      this.pathTimer = 0;
    }

    if (
      this.allowCeilingHunt &&
      !this.hasCeilingJumpedDown &&
      this.ceilingBlend > 0.65 &&
      this.directorCeilingGraceTimer <= 0 &&
      !ctx.playerInvisible &&
      !ctx.playerHidden &&
      hasLos &&
      distToPlayer <= 9.0
    ) {
      this.targetPos.set(playerPos.x, playerPos.z);
      this.state = 'chase';
      this.triggerCeilingJumpDown(playerPos);
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    if (
      this.allowCeilingHunt &&
      this.hasCeilingJumpedDown &&
      this.state === 'patrol' &&
      !ctx.playerHidden &&
      !hasLos &&
      distToPlayer > 14.0
    ) {
      this.hasCeilingJumpedDown = false;
    }

    // Adaptive hiding spot suspicion: repeated hiding spots draw 100% inspection checks
    const repeatedUses = ctx.repeatedHideSpotCount ?? 0;
    if (
      !ctx.playerInvisible &&
      ctx.playerHidden &&
      !ctx.hideCompromised &&
      !ctx.activeLocker &&
      repeatedUses >= 2 &&
      this.lockerInspectCooldown <= 0 &&
      this.state === 'patrol' &&
      distToPlayer <= 18.0
    ) {
      this.lockerInspectCooldown = 6.0;
      const targetSpot = ctx.lastUsedHideSpotPos ?? { x: playerPos.x, z: playerPos.z };
      this.state = 'investigate';
      this.investigateTimer = 5.5;
      this.targetPos.set(targetSpot.x, targetSpot.z);
      this.pathTimer = 0;
    }

    // Occasional tense cabinet check: walk near occupied locker, pause staring at slats, then pass
    if (
      !ctx.playerInvisible &&
      ctx.playerHidden &&
      !ctx.hideCompromised &&
      ctx.activeLocker &&
      !this.lockerInspectedInHaunt &&
      this.lockerInspectCooldown <= 0 &&
      (this.state === 'patrol' || this.state === 'investigate') &&
      distToPlayer <= (repeatedUses >= 2 ? 22.0 : 15.0)
    ) {
      this.lockerInspectCooldown = this.isFirstLoungeHunt ? 4.5 : repeatedUses >= 2 ? 4.0 : 7.0;
      const inspectChance = repeatedUses >= 2 ? 1.0 : this.isFirstLoungeHunt ? 0.88 : 0.68;
      if (Math.random() < inspectChance) {
        const stand = this.navGrid.resolveSafeOpenPos(
          ctx.activeLocker.standPos.x,
          ctx.activeLocker.standPos.z,
          zone.swingingDoors,
          zone.colliders,
          6
        );
        const route =
          this.navGrid.findPath(
            this.position.x,
            this.position.z,
            stand.x,
            stand.z,
            zone.swingingDoors,
            zone.colliders,
            false
          ) ??
          this.navGrid.findPath(
            this.position.x,
            this.position.z,
            stand.x,
            stand.z,
            zone.swingingDoors,
            zone.colliders,
            true
          );
        if (route && route.length > 0) {
          this.lockerInspectedInHaunt = true;
          this.hasCeilingJumpedDown = true;
          this.state = 'inspect_locker';
          this.inspectSubPhase = 'approach';
          this.inspectLockerTarget = { ...ctx.activeLocker, standPos: stand };
          this.targetPos.set(stand.x, stand.z);
          this.waypoints = route;
          this.waypointIdx = 0;
          this.pathTimer = PATH_RECALC_INTERVAL;
        }
      }
    }

    if (this.state === 'inspect_locker') {
      const targetLocker = this.inspectLockerTarget;
      if (!targetLocker || !ctx.playerHidden || !ctx.activeLocker || ctx.activeLocker.id !== targetLocker.id) {
        this.inspectLockerTarget = null;
        this.peekGlitchIntensity = 0;
        this.state = 'investigate';
        this.investigateTimer = 2.6;
        this.pathTimer = 0;
      } else if (this.inspectSubPhase === 'stare') {
        this.inspectTimer -= dt;
        this.peekGlitchCueCooldown = Math.max(0, this.peekGlitchCueCooldown - dt);
        const gate = Math.sin(elapsed * 6.4) + Math.sin(elapsed * 13.7) * 0.65;
        const spike = gate > 0.35 ? Math.min(1, (gate - 0.35) * 1.35) : 0;
        const shimmer = 0.16 + 0.14 * Math.abs(Math.sin(elapsed * 23.0));
        this.peekGlitchIntensity = Math.min(1, Math.max(shimmer, spike));
        if (spike > 0.62 && this.peekGlitchCueCooldown <= 0) {
          this.peekGlitchCueCooldown = 0.42 + Math.random() * 0.28;
          ctx.onPeekGlitch?.(this.position, spike);
        }
        this.setPose('idle', 0.22);
        this.facePoint(targetLocker.lookPos.x, targetLocker.lookPos.z, dt, 8.5);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        if (this.inspectTimer <= 0) {
          this.inspectLockerTarget = null;
          this.peekGlitchIntensity = 0;
          this.state = 'patrol';
          this.patrolPauseTimer = 0.15;
          this.waypoints = [];
          this.pickNextPatrolTarget(zone, targetLocker.standPos);
          this.setPose('walk', 0.28);
        }
        return;
      } else {
        this.peekGlitchIntensity = 0;
        const distToStand = Math.hypot(
          targetLocker.standPos.x - this.position.x,
          targetLocker.standPos.z - this.position.z
        );
        if (distToStand <= 0.52 || (this.waypoints.length > 0 && this.waypointIdx >= this.waypoints.length && distToStand <= 1.25)) {
          this.inspectSubPhase = 'stare';
          this.inspectTimer = 2.2 + Math.random() * 0.9;
          this.peekGlitchIntensity = 0.45;
          this.waypoints = [];
          this.setPose('idle', 0.22);
          ctx.onDoorCheckCue(this.position);
          ctx.onHumPulse?.(this.position, 0.95);
          this.syncModelAndAnimation(dt, 0, distToPlayer);
          return;
        }
      }
    } else {
      this.peekGlitchIntensity = 0;
    }

    // 5. Catch / Attack evaluation (Easy triggers rare non-lethal scare + instant vanish)
    const catchDist = ctx.playerHidden && ctx.hideCompromised ? 1.72 : 1.45;
    if (
      !ctx.playerInvisible &&
      distToPlayer <= catchDist &&
      hasLos &&
      (this.state === 'chase' || spotted) &&
      (!ctx.playerHidden || ctx.hideCompromised)
    ) {
      this.facePoint(playerPos.x, playerPos.z, dt, 16);
      if (ctx.difficulty === 'easy') {
        ctx.onNonLethalScare(this.position);
        this.beginVanishing(ctx);
        return;
      }
      this.state = 'attack_cooldown';
      this.attackCooldownTimer = 2.1;
      ctx.onAttackHit(this.position);
      this.setPose('idle', 0.15);
      this.syncModelAndAnimation(dt, 0, distToPlayer);
      return;
    }

    // 6. Path planning (throttled; prefers open doorways, routes through unlocked closed doors when needed)
    if (this.state === 'patrol') {
      if (this.patrolPauseTimer > 0) {
        this.patrolPauseTimer -= dt;
        const onCeilingNow = this.allowCeilingHunt && !this.hasCeilingJumpedDown;
        this.setPose(onCeilingNow ? 'crawl' : 'idle', 0.25);
        this.updateCeilingPlacement(zone, dt);
        this.syncModelAndAnimation(dt, 0, distToPlayer);
        return;
      }
      if (this.waypoints.length === 0 || this.waypointIdx >= this.waypoints.length) {
        this.pickNextPatrolTarget(zone);
        if (this.waypoints.length === 0) {
          this.patrolPauseTimer = 0.8;
          const onCeilingNow = this.allowCeilingHunt && !this.hasCeilingJumpedDown;
          this.setPose(onCeilingNow ? 'crawl' : 'idle', 0.25);
          this.updateCeilingPlacement(zone, dt);
          this.syncModelAndAnimation(dt, 0, distToPlayer);
          return;
        }
      }
    } else if (this.state === 'chase' || this.state === 'investigate' || this.state === 'inspect_locker') {
      if (this.state === 'investigate') {
        this.investigateTimer -= dt;
        if (this.investigateTimer <= 0) {
          this.state = 'patrol';
          this.waypoints = [];
          this.pickNextPatrolTarget(zone);
        }
      }
      if (this.pathTimer <= 0) {
        this.pathTimer = PATH_RECALC_INTERVAL;
        const openPath = this.navGrid.findPath(
          this.position.x,
          this.position.z,
          this.targetPos.x,
          this.targetPos.y,
          zone.swingingDoors,
          zone.colliders,
          false
        );
        if (openPath && openPath.length > 0) {
          this.waypoints = openPath;
          this.waypointIdx = 0;
        } else {
          const doorRoute = this.navGrid.findPath(
            this.position.x,
            this.position.z,
            this.targetPos.x,
            this.targetPos.y,
            zone.swingingDoors,
            zone.colliders,
            true
          );
          if (doorRoute && doorRoute.length > 0) {
            this.waypoints = doorRoute;
            this.waypointIdx = 0;
          } else {
            this.inspectLockerTarget = null;
            this.state = 'patrol';
            this.waypoints = [];
          }
        }
      }
    }

    // 7. Smooth movement along waypoints + door opening on closed unlocked doors
    const speedTable: Record<DifficultyMode, { patrol: number; inv: number; chase: number }> = {
      easy: { patrol: 1.45, inv: 1.95, chase: 2.75 },
      normal: { patrol: 1.65, inv: 2.25, chase: 3.35 },
      hard: { patrol: 1.85, inv: 2.5, chase: 3.72 },
    };
    const speeds = speedTable[ctx.difficulty] ?? speedTable.normal;
    const moveSpeed =
      this.isFirstLoungeHunt && this.state === 'chase'
        ? 1.95
        : this.state === 'chase'
          ? speeds.chase * (this.allowCeilingHunt ? 1.12 : 1.0)
          : this.state === 'investigate' || this.state === 'inspect_locker'
            ? speeds.inv * (this.allowCeilingHunt ? 1.1 : 1.0)
            : speeds.patrol * (this.allowCeilingHunt ? 1.1 : 1.0);

    const isCeilingMode =
      this.allowCeilingHunt &&
      !this.hasCeilingJumpedDown &&
      (this.state === 'patrol' || this.state === 'investigate' || this.state === 'chase');

    let actualSpeed = 0;
    if (this.waypointIdx < this.waypoints.length) {
      const wp = this.waypoints[this.waypointIdx];
      const wx = wp.x - this.position.x;
      const wz = wp.z - this.position.z;
      const distWp = Math.hypot(wx, wz);

      // Proactive door check directly along the path ahead
      const aheadCheck = findFirstClosedDoorAlongSegment(
        this.position.x,
        this.position.z,
        this.position.x + (distWp > 0.01 ? (wx / distWp) * Math.min(1.45, distWp) : 0),
        this.position.z + (distWp > 0.01 ? (wz / distWp) * Math.min(1.45, distWp) : 0),
        zone.swingingDoors
      );
      if (aheadCheck && (!aheadCheck.isOpen || Math.abs(aheadCheck.currentAngle) < 0.72)) {
        if (this.handleEncounteredDoor(aheadCheck, ctx, zone)) {
          this.updateCeilingPlacement(zone, dt);
          this.syncModelAndAnimation(dt, 0, distToPlayer);
          return;
        }
      }

      if (distWp < 0.34) {
        this.waypointIdx += 1;
        if (this.waypointIdx >= this.waypoints.length) {
          if (this.state === 'patrol') {
            this.patrolPauseTimer = 0.7 + Math.random() * 1.1;
          } else if (this.state === 'investigate') {
            this.state = 'patrol';
            this.patrolPauseTimer = 1.3;
          } else if (this.state === 'chase') {
            this.pathTimer = 0;
          }
        }
      } else {
        const dirX = wx / distWp;
        const dirZ = wz / distWp;
        this.faceDirection(dirX, dirZ, dt, 9.5);
        if (isCeilingMode) {
          this.resolveCeilingWallClearance(zone);
        }

        const checkMoveBlocked = (nx: number, nz: number): { blocked: boolean; door: SwingingDoor | null } => {
          const base = isEnemyPosBlocked(nx, nz, zone.colliders, zone.swingingDoors);
          if (base.blocked) return base;
          if (!isCeilingMode && this.ceilingBlend <= 0.35) return base;
          const nextOv = getCeilingWallOverlap(nx, nz, this.yaw, zone, this.currentCeilingHeightY);
          if (!nextOv.blocked) return base;
          const curOv = getCeilingWallOverlap(
            this.position.x,
            this.position.z,
            this.yaw,
            zone,
            this.currentCeilingHeightY
          );
          if (nextOv.centerBlocked) {
            if (curOv.centerBlocked && nextOv.maxDepth < curOv.maxDepth - 0.002) {
              return base;
            }
            return { blocked: true, door: null };
          }
          if (curOv.blocked && nextOv.maxDepth < curOv.maxDepth - 0.002) {
            return base;
          }
          return { blocked: true, door: null };
        };

        const step = Math.min(distWp, moveSpeed * dt);
        const nextX = this.position.x + dirX * step;
        const nextZ = this.position.z + dirZ * step;

        const directCheck = checkMoveBlocked(nextX, nextZ);
        if (!directCheck.blocked) {
          this.position.x = nextX;
          this.position.z = nextZ;
          actualSpeed = step / Math.max(0.0001, dt);
        } else if (directCheck.door) {
          if (this.handleEncounteredDoor(directCheck.door, ctx, zone)) {
            this.updateCeilingPlacement(zone, dt);
            this.syncModelAndAnimation(dt, 0, distToPlayer);
            return;
          }
        } else {
          const slideXMag = Math.sign(dirX) * Math.max(0.55, Math.abs(dirX)) * step;
          const slideZMag = Math.sign(dirZ) * Math.max(0.55, Math.abs(dirZ)) * step;
          const slideX = checkMoveBlocked(this.position.x + slideXMag, this.position.z);
          const slideZ = checkMoveBlocked(this.position.x, this.position.z + slideZMag);
          if (!slideX.blocked && Math.abs(dirX) > 0.02) {
            this.position.x += slideXMag;
            actualSpeed = Math.abs(slideXMag) / Math.max(0.0001, dt);
          } else if (!slideZ.blocked && Math.abs(dirZ) > 0.02) {
            this.position.z += slideZMag;
            actualSpeed = Math.abs(slideZMag) / Math.max(0.0001, dt);
          } else {
            // Probe gentle corner slip along perpendicular axis toward target before counting stuck
            const slipSignZ = dirZ >= 0 ? 1 : -1;
            const slipSignX = dirX >= 0 ? 1 : -1;
            const altZ = checkMoveBlocked(this.position.x, this.position.z + slipSignZ * step);
            const altX = checkMoveBlocked(this.position.x + slipSignX * step, this.position.z);
            if (!altZ.blocked && Math.abs(dirX) >= Math.abs(dirZ)) {
              this.position.z += slipSignZ * step;
              actualSpeed = moveSpeed * 0.75;
            } else if (!altX.blocked && Math.abs(dirZ) > Math.abs(dirX)) {
              this.position.x += slipSignX * step;
              actualSpeed = moveSpeed * 0.75;
            } else {
              this.stuckTimer += dt;
              if (this.stuckTimer > 0.5) {
                this.stuckTimer = 0;
                this.recoverFromStuck(zone, wp);
                this.waypoints = [];
                this.pathTimer = 0;
                if (this.state === 'patrol' || this.state === 'inspect_locker') {
                  this.state = 'patrol';
                  this.inspectLockerTarget = null;
                  this.pickNextPatrolTarget(zone);
                } else if (this.state !== 'chase') {
                  this.state = 'patrol';
                }
              }
            }
          }
        }
      }
    }

    if (isCeilingMode) {
      this.setPose('crawl', 0.22);
      if (actualSpeed > 0.2) {
        if (
          Math.hypot(
            this.position.x - this.lastMovedCheckPos.x,
            this.position.z - this.lastMovedCheckPos.y
          ) > 0.05
        ) {
          this.stuckTimer = 0;
          this.lastMovedCheckPos.set(this.position.x, this.position.z);
        }
        this.stepDistAccum += actualSpeed * dt;
        const stride = 0.86;
        if (this.stepDistAccum >= stride) {
          this.stepDistAccum = 0;
          if (distToPlayer < 30) {
            ctx.onFootstep(this.position, this.state === 'chase' ? 0.68 : 0.48);
          }
        }
      }
    } else if (actualSpeed > 0.2) {
      this.setPose('walk', 0.24);
      if (
        Math.hypot(
          this.position.x - this.lastMovedCheckPos.x,
          this.position.z - this.lastMovedCheckPos.y
        ) > 0.05
      ) {
        this.stuckTimer = 0;
        this.lastMovedCheckPos.set(this.position.x, this.position.z);
      }
      this.stepDistAccum += actualSpeed * dt;
      const stride = this.state === 'chase' ? 0.94 : 1.08;
      if (this.stepDistAccum >= stride) {
        this.stepDistAccum = 0;
        if (distToPlayer < 30) {
          ctx.onFootstep(this.position, this.state === 'chase' ? 0.65 : 0.48);
        }
      }
    } else {
      this.setPose('idle', 0.25);
    }

    // Update room-aware ceiling height & doorway lintel dip when ceiling-crawling
    this.updateCeilingPlacement(zone, dt);

    this.syncModelAndAnimation(dt, actualSpeed, distToPlayer);
  }

  private handleEncounteredDoor(
    door: SwingingDoor,
    ctx: SurgeonTickContext,
    zone: BuiltZone
  ): boolean {
    // If already triggered open and mid-swing, briefly wait without toggling it back shut
    if (door.isOpen) {
      this.postDoorState =
        this.state === 'chase'
          ? 'chase'
          : this.state === 'investigate'
            ? 'investigate'
            : this.state === 'inspect_locker'
              ? 'inspect_locker'
              : 'patrol';
      this.pendingDoor = null;
      this.state = 'opening_door';
      this.doorPauseTimer = 0.28;
      this.setPose('idle', 0.18);
      return true;
    }

    // Never force locked or permanently locked doors; pause and re-route
    if (door.locked || door.permanentlyLocked) {
      this.lastBlockedDoorPos = { x: door.worldPos.x, z: door.worldPos.z };
      if (this.state === 'chase' || this.state === 'investigate') {
        this.enterDoorPause(door, ctx);
        return true;
      }
      this.inspectLockerTarget = null;
      this.waypoints = [];
      this.pickNextPatrolTarget(zone);
      return true;
    }

    // Unlocked closed door: pause briefly in Idle, rattle latch, then swing open and walk through
    this.postDoorState =
      this.state === 'chase'
        ? 'chase'
        : this.state === 'investigate'
          ? 'investigate'
          : this.state === 'inspect_locker'
            ? 'inspect_locker'
            : 'patrol';
    this.pendingDoor = door;
    this.state = 'opening_door';
    this.doorPauseTimer = 1.05;
    this.waypoints = [];
    this.yaw = Math.atan2(door.worldPos.x - this.position.x, door.worldPos.z - this.position.z);
    this.setPose('idle', 0.2);
    ctx.onDoorCheckCue(this.position);
    return true;
  }

  private enterDoorPause(door: SwingingDoor, ctx: SurgeonTickContext): void {
    this.state = 'door_pause';
    this.doorPauseTimer = 1.8;
    this.waypoints = [];
    this.lastBlockedDoorPos = { x: door.worldPos.x, z: door.worldPos.z };
    this.yaw = Math.atan2(door.worldPos.x - this.position.x, door.worldPos.z - this.position.z);
    this.setPose('idle', 0.2);
    ctx.onDoorCheckCue(this.position);
  }

  private facePoint(tx: number, tz: number, dt: number, turnRate: number): void {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    if (dx * dx + dz * dz < 1e-5) return;
    this.faceDirection(dx, dz, dt, turnRate);
  }

  private faceDirection(dx: number, dz: number, dt: number, turnRate: number): void {
    const desired = Math.atan2(dx, dz);
    let diff = desired - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * turnRate);
  }

  private syncModelAndAnimation(dt: number, actualSpeed: number, distToPlayer: number): void {
    if (!this.asset) return;
    const root = this.asset.root;
    const pivot = this.asset.modelPivot;

    if (this.jumpDownTimer > 0) {
      const p = 1 - this.jumpDownTimer / JUMP_DOWN_DURATION;
      const airRatio = 0.245;
      if (p < airRatio) {
        const fallT = p / airRatio;
        const dropY = Math.max(0, this.jumpDownStartY * (1 - fallT * fallT));
        const rollAngle = Math.PI * (1 - smoothstep01(fallT * 1.18));
        pivot.position.set(0, dropY, 0);
        pivot.rotation.set(0, 0, rollAngle);
        this.asset.ghostLight.position.set(0, THREE.MathUtils.lerp(0.55, 1.15, smoothstep01(fallT)), 0.04);
        this.ceilingBlend = Math.max(0, Math.min(1, dropY / Math.max(2.2, this.jumpDownStartY)));
      } else {
        const standT = smoothstep01((p - airRatio) / (1 - airRatio));
        pivot.position.set(0, 0, 0);
        pivot.rotation.set(0, 0, 0);
        this.asset.ghostLight.position.set(0, THREE.MathUtils.lerp(0.92, 1.35, standT), 0.04);
        this.ceilingBlend = 0;
      }
    } else {
      const wantsCeiling =
        this.allowCeilingHunt &&
        !this.hasCeilingJumpedDown &&
        this.loungeSequence === 'none' &&
        (this.hauntPhase === 'appearing' ||
          (this.hauntPhase === 'active' &&
            (this.state === 'patrol' || this.state === 'investigate' || this.state === 'chase')));

      if (dt > 0) {
        this.ceilingBlend = THREE.MathUtils.damp(
          this.ceilingBlend,
          wantsCeiling ? 1 : 0,
          wantsCeiling ? 10.5 : 13.0,
          dt
        );
        if (!wantsCeiling && this.ceilingBlend < 0.002) {
          this.ceilingBlend = 0;
        }
        if (!wantsCeiling && this.doorwayDip > 0.001) {
          this.doorwayDip = THREE.MathUtils.damp(this.doorwayDip, 0, 14.0, dt);
        }
      } else if (!wantsCeiling) {
        this.ceilingBlend = 0;
      }

      const smoothCeiling = smoothstep01(this.ceilingBlend);
      const ceilingHeightY = this.currentCeilingHeightY;
      pivot.position.set(0, THREE.MathUtils.lerp(0, ceilingHeightY, smoothCeiling), 0);
      pivot.rotation.set(0, 0, THREE.MathUtils.lerp(0, Math.PI, smoothCeiling));
      const lightY = this.floorCrawlHunt
        ? 0.42
        : THREE.MathUtils.lerp(1.35, 0.55, smoothCeiling);
      this.asset.ghostLight.position.set(0, lightY, 0.04);
    }

    const glitch = this.getInspectGlitchIntensity();
    if (glitch > 0.01) {
      const stepT = Math.floor(this.lastElapsed * 32);
      const jx = glitch > 0.35 ? Math.sin(stepT * 19.3) * 0.075 * glitch : Math.sin(this.lastElapsed * 38.0) * 0.014;
      const jy = glitch > 0.35 ? Math.cos(stepT * 27.1) * 0.045 * glitch : 0;
      const jz = glitch > 0.35 ? Math.cos(stepT * 13.7) * 0.055 * glitch : 0;
      const jYaw = glitch > 0.35 ? Math.sin(stepT * 31.7) * 0.24 * glitch : Math.sin(this.lastElapsed * 29.0) * 0.05;
      root.position.set(this.position.x + jx, this.position.y + this.hoverY + jy, this.position.z + jz);
      root.rotation.y = this.yaw + jYaw;
    } else {
      root.position.set(this.position.x, this.position.y + this.hoverY, this.position.z);
      root.rotation.y = this.yaw;
    }
    this.updateGhostGlow();

    if (!this.mixer) return;

    const updateTimeScales = () => {
      if (this.walkAction) {
        this.walkAction.timeScale = actualSpeed > 0.15 ? Math.max(0.65, actualSpeed / 1.65) : 1.0;
      }
      if (this.crawlAction) {
        this.crawlAction.timeScale =
          actualSpeed > 0.15 ? Math.max(0.85, Math.min(2.6, actualSpeed / 1.35)) : 0.75;
      }
      if (this.landingAction) {
        const clipDur = this.asset?.landingClip?.duration ?? 2.033;
        this.landingAction.timeScale = clipDur / JUMP_DOWN_DURATION;
      }
      if (this.idleAction) {
        this.idleAction.timeScale = 1.0;
      }
      if (this.floatingAction) {
        this.floatingAction.timeScale = 1.0;
      }
      if (this.scaredAction) {
        this.scaredAction.timeScale = 1.0;
      }
    };

    if (distToPlayer > 24) {
      this.mixerAccum += dt;
      if (this.mixerAccum < 0.05) return;
      const stepDt = this.mixerAccum;
      this.mixerAccum = 0;
      updateTimeScales();
      this.mixer.update(stepDt);
    } else {
      const stepDt = dt + this.mixerAccum;
      this.mixerAccum = 0;
      updateTimeScales();
      this.mixer.update(stepDt);
    }
  }

  public dispose(): void {
    this.detachFromScene();
    this.navCache.clear();
  }
}
