import type { DirectorSequenceId, LoopStage, ZoneId } from './types';

export const CORRIDOR_MIN_X = -13.8;
export const CORRIDOR_MAX_X = -10.6;
export const CORRIDOR_2_OFFSET_X = 36.4;
export const CORRIDOR_3_OFFSET_X = 72.8;
export const CORRIDOR_ENTRY_TRIGGER_Z = -16.65;
export const CORRIDOR_EXIT_TRIGGER_Z = -41.35;
export const BATHHOUSE_MIN_Z = -53.5;
export const BATHHOUSE_MAX_Z = -42.5;
export const BATHHOUSE_UNLOOP_TRIGGER_Z = -43.25;
export const CORRIDOR_LOOP_SHIFT_Z = 24.7;
export const CORRIDOR_LOOP_RESET_MAX_Z = -16.6;
export const CORRIDOR_ENTRANCE_DOOR_X = -12.2;
export const CORRIDOR_ENTRANCE_DOOR_Z = -15.5;
export const ROOM_12_CENTER_X = -8.3;
export const ROOM_12_CENTER_Z = -40.25;
export const ROOM_12_VIEWPORT_X = -10.6;
export const ROOM_12_VIEWPORT_Z = -40.25;
export const ROOM_12_DOORWAY_RESET = { x: -11.65, z: -40.25, yaw: 0 } as const;
export const PATIENT_WING_JUNCTION_RETURN = { x: -12.2, z: -13.35, yaw: Math.PI / 2 } as const;

export const SUITES_MAIN_DOOR_ID = 'swing_private_nursing_door';
export const CORRIDOR_LOOP_ENTRY_DOOR_ID = 'swing_corridor_loop_entry';
export const CORRIDOR_LOOP_FAR_DOOR_ID = 'swing_corridor_loop_far';
export const CORRIDOR_2_ENTRY_DOOR_ID = 'swing_c2_entry';
export const CORRIDOR_2_FAR_DOOR_ID = 'swing_c2_far';
export const CORRIDOR_3_ENTRY_DOOR_ID = 'swing_c3_entry';
export const CORRIDOR_3_FAR_DOOR_ID = 'swing_c3_far';

export const LOOP_REQUIRED_NOTES: Partial<Record<LoopStage, string>> = {
  1: 'note_p2_admission',
  2: 'note_p2_transfer',
  3: 'note_p2_alvaro',
};

export const CORRIDOR_AJAR_ANGLE_RAD = 0.28;

export const LOOP_MISSING_NOTE_HINTS: Partial<Record<LoopStage, string>> = {
  1: 'Check Rooms 1–4 before moving on.',
  2: 'Check Rooms 5–8 before moving on.',
  3: 'Check Rooms 9–11 before moving on.',
};

export function getCorridorIndexForStage(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): 1 | 2 | 3 {
  if (!inCorridorLoop || loopStage <= 1) return 1;
  if (loopStage === 2) return 2;
  return 3;
}

export function getCorridorOffsetX(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): number {
  const idx = getCorridorIndexForStage(inCorridorLoop, loopStage);
  if (idx === 2) return CORRIDOR_2_OFFSET_X;
  if (idx === 3) return CORRIDOR_3_OFFSET_X;
  return 0;
}

export function getCorridorCenterX(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): number {
  return CORRIDOR_ENTRANCE_DOOR_X + getCorridorOffsetX(inCorridorLoop, loopStage);
}

export function getCorridorEntryDoorId(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): string {
  const idx = getCorridorIndexForStage(inCorridorLoop, loopStage);
  if (idx === 2) return CORRIDOR_2_ENTRY_DOOR_ID;
  if (idx === 3) return CORRIDOR_3_ENTRY_DOOR_ID;
  return CORRIDOR_LOOP_ENTRY_DOOR_ID;
}

export function getCorridorFarDoorId(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): string {
  const idx = getCorridorIndexForStage(inCorridorLoop, loopStage);
  if (idx === 2) return CORRIDOR_2_FAR_DOOR_ID;
  if (idx === 3) return CORRIDOR_3_FAR_DOOR_ID;
  return CORRIDOR_LOOP_FAR_DOOR_ID;
}

export function isCorridorEntryDoorId(doorId: string): boolean {
  return (
    doorId === CORRIDOR_LOOP_ENTRY_DOOR_ID ||
    doorId === CORRIDOR_2_ENTRY_DOOR_ID ||
    doorId === CORRIDOR_3_ENTRY_DOOR_ID
  );
}

export function isCorridorFarDoorId(doorId: string): boolean {
  return (
    doorId === CORRIDOR_LOOP_FAR_DOOR_ID ||
    doorId === CORRIDOR_2_FAR_DOOR_ID ||
    doorId === CORRIDOR_3_FAR_DOOR_ID
  );
}

export function getRoom12DoorwayReset(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): { x: number; z: number; yaw: number } {
  return {
    x: ROOM_12_DOORWAY_RESET.x + getCorridorOffsetX(inCorridorLoop, loopStage),
    z: ROOM_12_DOORWAY_RESET.z,
    yaw: ROOM_12_DOORWAY_RESET.yaw,
  };
}

export function parsePatientRoomDoorInfo(
  doorId: string
): { corridor: 1 | 2 | 3; roomNumber: number } | null {
  const match = /^swing_(?:(c2|c3)_)?pr(\d+)$/.exec(doorId);
  if (!match) return null;
  const num = Number.parseInt(match[2], 10);
  if (!Number.isFinite(num) || num < 1 || num > 12) return null;
  const corridor: 1 | 2 | 3 = match[1] === 'c2' ? 2 : match[1] === 'c3' ? 3 : 1;
  return { corridor, roomNumber: num };
}

export function parsePatientRoomDoorNumber(doorId: string): number | null {
  return parsePatientRoomDoorInfo(doorId)?.roomNumber ?? null;
}

export function isPatientRoomOpenForLoopStage(
  roomNumber: number,
  loopStage: LoopStage
): boolean {
  if (!Number.isInteger(roomNumber) || roomNumber < 1 || roomNumber > 12) {
    return false;
  }
  switch (loopStage) {
    case 1:
      return roomNumber >= 1 && roomNumber <= 4;
    case 2:
      return roomNumber >= 5 && roomNumber <= 8;
    case 3:
      return roomNumber >= 9 && roomNumber <= 11;
    case 4:
      return roomNumber === 12;
    case 0:
    default:
      return false;
  }
}

export function canAdvanceLoopStage(
  loopStage: LoopStage,
  collectedDiaryIds?: ReadonlySet<string>
): boolean {
  if (loopStage >= 4) return false;
  const reqNote = LOOP_REQUIRED_NOTES[loopStage];
  if (!reqNote || !collectedDiaryIds) return true;
  return collectedDiaryIds.has(reqNote);
}

export function advanceCorridorLoopStage(
  loopStage: LoopStage,
  collectedDiaryIds?: ReadonlySet<string>
): LoopStage {
  if (loopStage <= 0) return 1;
  if (loopStage >= 4) return 4;
  if (!canAdvanceLoopStage(loopStage, collectedDiaryIds)) {
    return loopStage;
  }
  if (loopStage === 1) return 2;
  if (loopStage === 2) return 3;
  return 4;
}

export function isWithinCorridorX(x: number, offsetX = 0): boolean {
  return x >= CORRIDOR_MIN_X + offsetX && x <= CORRIDOR_MAX_X + offsetX;
}

export function isWithinActiveCorridorX(
  x: number,
  inCorridorLoop: boolean,
  loopStage: LoopStage
): boolean {
  return isWithinCorridorX(x, getCorridorOffsetX(inCorridorLoop, loopStage));
}

export function canUnlockSuitesDoor(
  hasSuitesKey: boolean,
  inventoryKeys: ReadonlySet<string>,
  directorsPass: boolean,
  suitesKeyItemId = 'item_suites_key'
): boolean {
  return directorsPass || hasSuitesKey || inventoryKeys.has(suitesKeyItemId);
}

export function computeLookDotToward(
  playerX: number,
  playerZ: number,
  playerYawRad: number,
  targetX: number,
  targetZ: number
): number {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return -1;
  const fwdX = -Math.sin(playerYawRad);
  const fwdZ = -Math.cos(playerYawRad);
  return fwdX * (dx / len) + fwdZ * (dz / len);
}

export function shouldTriggerDontLookBackPunish(
  zoneId: string,
  inCorridorLoop: boolean,
  hasSuitesKey: boolean,
  armed: boolean,
  playerX: number,
  playerZ: number,
  playerYawRad: number,
  offsetX = 0,
  lookDotThreshold = 0.72
): boolean {
  if (zoneId !== 'inpatient_wing' || !inCorridorLoop || !hasSuitesKey || !armed) {
    return false;
  }
  if (!isWithinCorridorX(playerX, offsetX)) return false;
  const dotRoom12 = computeLookDotToward(
    playerX,
    playerZ,
    playerYawRad,
    ROOM_12_CENTER_X + offsetX,
    ROOM_12_CENTER_Z
  );
  if (dotRoom12 >= lookDotThreshold) return true;
  // Also punish turning straight south (+Z) to look back down the corridor
  const fwdZ = -Math.cos(playerYawRad);
  if (playerZ <= -39.5 && fwdZ >= 0.78) return true;
  return false;
}

export function getCorridorLoopLightScale(
  inCorridorLoop: boolean,
  loopStage: LoopStage
): number {
  if (!inCorridorLoop) return 1.0;
  switch (loopStage) {
    case 1:
      return 1.0;
    case 2:
      return 0.76;
    case 3:
      return 0.56;
    case 4:
      return 0.42;
    case 0:
    default:
      return 1.0;
  }
}

export function getCorridorLoopMissingNoteHint(loopStage: LoopStage): string {
  return LOOP_MISSING_NOTE_HINTS[loopStage] ?? 'Something in these rooms still needs checking.';
}

export function getCorridorDoorAjarAngle(
  roomNumber: number,
  inCorridorLoop: boolean,
  loopStage: LoopStage,
  swingDir: 1 | -1
): number {
  if (!inCorridorLoop) return 0;
  return isPatientRoomOpenForLoopStage(roomNumber, loopStage)
    ? CORRIDOR_AJAR_ANGLE_RAD * swingDir
    : 0;
}

export function shouldSilenceAmbientOnInpatientLoad(
  zoneId: string,
  inCorridorLoop: boolean,
  hasSuitesKey: boolean
): boolean {
  return zoneId === 'inpatient_wing' && inCorridorLoop && hasSuitesKey;
}

export type FarCorridorDoorAction =
  | 'start_loop'
  | 'advance_loop'
  | 'blocked_missing_note'
  | 'blocked_need_room12_key'
  | 'exit_corridor_temp'
  | 'open_bathroom';

export function resolveFarCorridorDoorAction(
  inCorridorLoop: boolean,
  loopStage: LoopStage,
  hasSuitesKey: boolean,
  collectedDiaryIds: ReadonlySet<string>,
  loop4FarDoorExitedOnce = false
): FarCorridorDoorAction {
  if (hasSuitesKey) {
    if (inCorridorLoop && loopStage === 4 && !loop4FarDoorExitedOnce) {
      return 'exit_corridor_temp';
    }
    return 'open_bathroom';
  }
  if (!inCorridorLoop || loopStage === 0) {
    return 'start_loop';
  }
  if (loopStage === 4) {
    return 'blocked_need_room12_key';
  }
  return canAdvanceLoopStage(loopStage, collectedDiaryIds)
    ? 'advance_loop'
    : 'blocked_missing_note';
}

export function shouldUnloopInsideBathhouse(
  zoneId: string,
  inCorridorLoop: boolean,
  loopStage: LoopStage,
  hasSuitesKey: boolean,
  playerX: number,
  playerZ: number
): boolean {
  if (zoneId !== 'inpatient_wing' || !inCorridorLoop || loopStage !== 4 || !hasSuitesKey) {
    return false;
  }
  return (
    playerX >= -18.4 + CORRIDOR_3_OFFSET_X &&
    playerX <= -6.0 + CORRIDOR_3_OFFSET_X &&
    playerZ >= BATHHOUSE_MIN_Z &&
    playerZ <= BATHHOUSE_UNLOOP_TRIGGER_Z
  );
}

export function shouldTriggerLoop2ElizabethWindow(
  zoneId: string,
  inCorridorLoop: boolean,
  loopStage: LoopStage,
  alreadyTriggered: boolean,
  playerX: number,
  playerZ: number,
  playerYawRad: number
): boolean {
  if (zoneId !== 'inpatient_wing' || !inCorridorLoop || loopStage !== 2 || alreadyTriggered) {
    return false;
  }
  const offsetX = CORRIDOR_2_OFFSET_X;
  if (!isWithinCorridorX(playerX, offsetX) || playerZ > -36.5) {
    return false;
  }
  const dotRoom12 = computeLookDotToward(
    playerX,
    playerZ,
    playerYawRad,
    ROOM_12_VIEWPORT_X + offsetX,
    ROOM_12_VIEWPORT_Z
  );
  if (dotRoom12 >= 0.45) return true;
  const fwdZ = -Math.cos(playerYawRad);
  return playerZ <= -38.2 && fwdZ <= -0.35;
}

export interface ExteriorWindowPeekSpec {
  loop: 2 | 3;
  roomNumber: 6 | 9;
  windowX: number;
  windowZ: number;
  surgeonX: number;
  surgeonZ: number;
  surgeonYaw: number;
}

export function getExteriorWindowPeekSpec(
  zoneId: string,
  inCorridorLoop: boolean,
  loopStage: LoopStage,
  loop2Done: boolean,
  loop3Done: boolean,
  playerX: number,
  playerZ: number,
  playerYawRad: number
): ExteriorWindowPeekSpec | null {
  if (zoneId !== 'inpatient_wing' || !inCorridorLoop) return null;

  if (loopStage === 2 && !loop2Done) {
    const ox = CORRIDOR_2_OFFSET_X;
    const windowX = -6.0 + ox;
    const windowZ = -22.25;
    if (
      playerX >= -11.2 + ox &&
      playerX <= -6.15 + ox &&
      playerZ >= -24.4 &&
      playerZ <= -20.1 &&
      computeLookDotToward(playerX, playerZ, playerYawRad, windowX, windowZ) >= 0.24
    ) {
      return {
        loop: 2,
        roomNumber: 6,
        windowX,
        windowZ,
        surgeonX: -5.14 + ox,
        surgeonZ: windowZ,
        surgeonYaw: -Math.PI / 2,
      };
    }
  }

  if (loopStage === 3 && !loop3Done) {
    const ox = CORRIDOR_3_OFFSET_X;
    const windowX = -18.4 + ox;
    const windowZ = -35.75;
    if (
      playerX >= -18.25 + ox &&
      playerX <= -13.2 + ox &&
      playerZ >= -37.9 &&
      playerZ <= -33.6 &&
      computeLookDotToward(playerX, playerZ, playerYawRad, windowX, windowZ) >= 0.24
    ) {
      return {
        loop: 3,
        roomNumber: 9,
        windowX,
        windowZ,
        surgeonX: -19.26 + ox,
        surgeonZ: windowZ,
        surgeonYaw: Math.PI / 2,
      };
    }
  }

  return null;
}

export function shouldTriggerLoop3CeilingSurgeon(
  zoneId: string,
  inCorridorLoop: boolean,
  loopStage: LoopStage,
  alreadyTriggered: boolean,
  playerX: number,
  playerZ: number,
  playerYawRad: number
): boolean {
  if (zoneId !== 'inpatient_wing' || !inCorridorLoop || loopStage !== 3 || alreadyTriggered) {
    return false;
  }
  const offsetX = CORRIDOR_3_OFFSET_X;
  if (!isWithinCorridorX(playerX, offsetX)) {
    return false;
  }
  if (playerZ > -22.0 || playerZ < -37.5) {
    return false;
  }
  const fwdZ = -Math.cos(playerYawRad);
  return fwdZ <= -0.25;
}

export interface DirectorReplayProgressionState {
  targetZone: ZoneId;
  directorCheatsActive: false;
  firstFloorPowerCut: boolean;
  generatorOn: boolean;
  generatorCranks: number;
  surgeonHuntUnlocked: boolean;
  inCorridorLoop: boolean;
  loopStage: LoopStage;
  hasSuitesKey: boolean;
  sequence1Completed: boolean;
  unlockedDoors: string[];
  solvedPuzzles: string[];
  inventoryKeys: string[];
  collectedPickups: string[];
  extraDiaryIds: string[];
  sequence1Flags: string[];
  activeLightSwitches: string[];
}

export function buildDirectorReplayProgressionState(
  sequenceId: DirectorSequenceId
): DirectorReplayProgressionState {
  const baseLights = ['circuit_b1e_east', 'circuit_b1e_west', 'circuit_mortuary'];
  const part2BaseUnlocked = [
    'door_ward1_enter',
    'swing_doctors_lounge',
    'door_ward2_enter',
    'door_inpatient_enter',
  ];
  const part2BaseFlags = [
    'part1d_surgeon_resolved',
    'part1e_power_restored',
    'part1e_inpatient_unlocked',
  ];
  const part2BaseLights = [
    ...baseLights,
    'circuit_generator',
    'circuit_lobby',
    'circuit_patient_wing',
  ];

  switch (sequenceId) {
    case 'opening_prologue':
      return {
        targetZone: 'first_floor',
        directorCheatsActive: false,
        firstFloorPowerCut: true,
        generatorOn: false,
        generatorCranks: 0,
        surgeonHuntUnlocked: false,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: false,
        sequence1Completed: false,
        unlockedDoors: [],
        solvedPuzzles: [],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [],
        sequence1Flags: [],
        activeLightSwitches: [...baseLights],
      };

    case 'part1b_reception':
      return {
        targetZone: 'first_floor',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: false,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: false,
        sequence1Completed: false,
        unlockedDoors: [],
        solvedPuzzles: [],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [],
        sequence1Flags: [],
        activeLightSwitches: [...baseLights],
      };

    case 'part1c_ward1_elizabeth':
      return {
        targetZone: 'ward_01',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: false,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: false,
        sequence1Completed: false,
        unlockedDoors: ['door_ward1_enter'],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [],
        sequence1Flags: [],
        activeLightSwitches: [...baseLights],
      };

    case 'part1d_lounge_blackout':
      return {
        targetZone: 'first_floor',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: false,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: false,
        sequence1Completed: false,
        unlockedDoors: ['door_ward1_enter', 'swing_doctors_lounge'],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [],
        sequence1Flags: [],
        activeLightSwitches: [...baseLights],
      };

    case 'part1e_utility_generator':
      return {
        targetZone: 'first_floor',
        directorCheatsActive: false,
        firstFloorPowerCut: true,
        generatorOn: false,
        generatorCranks: 0,
        surgeonHuntUnlocked: true,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: false,
        sequence1Completed: false,
        unlockedDoors: ['door_ward1_enter', 'swing_doctors_lounge'],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [],
        sequence1Flags: ['part1d_surgeon_resolved'],
        activeLightSwitches: [...baseLights],
      };

    case 'part2a_inpatient_arrival':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: false,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };

    case 'part2b_loop_1':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: true,
        loopStage: 1,
        hasSuitesKey: false,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: ['note_p2_suites_lock'],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };

    case 'part2b_loop_2':
    case 'scare_elizabeth_room12':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: true,
        loopStage: 2,
        hasSuitesKey: false,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: ['note_p2_suites_lock', 'note_p2_admission'],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };

    case 'part2b_loop_3':
    case 'scare_ceiling_surgeon':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: true,
        loopStage: 3,
        hasSuitesKey: false,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: ['note_p2_suites_lock', 'note_p2_admission', 'note_p2_transfer'],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };

    case 'part2c_loop_4_room12':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: true,
        loopStage: 4,
        hasSuitesKey: false,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: [],
        collectedPickups: [],
        extraDiaryIds: [
          'note_p2_suites_lock',
          'note_p2_admission',
          'note_p2_transfer',
          'note_p2_alvaro',
        ],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };

    case 'part2c_dont_look_back':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: true,
        loopStage: 4,
        hasSuitesKey: true,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: ['item_suites_key'],
        collectedPickups: ['pickup_room12_suites_keycard'],
        extraDiaryIds: [
          'note_p2_suites_lock',
          'note_p2_admission',
          'note_p2_transfer',
          'note_p2_alvaro',
          'item_suites_key',
        ],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };

    case 'part2d_suite4_isolation':
      return {
        targetZone: 'inpatient_wing',
        directorCheatsActive: false,
        firstFloorPowerCut: false,
        generatorOn: true,
        generatorCranks: 3,
        surgeonHuntUnlocked: true,
        inCorridorLoop: false,
        loopStage: 0,
        hasSuitesKey: true,
        sequence1Completed: true,
        unlockedDoors: [...part2BaseUnlocked, SUITES_MAIN_DOOR_ID],
        solvedPuzzles: ['keypad_ward1'],
        inventoryKeys: ['item_suites_key'],
        collectedPickups: ['pickup_room12_suites_keycard'],
        extraDiaryIds: [
          'note_p2_suites_lock',
          'note_p2_admission',
          'note_p2_transfer',
          'note_p2_alvaro',
          'item_suites_key',
        ],
        sequence1Flags: [...part2BaseFlags],
        activeLightSwitches: [...part2BaseLights],
      };
  }
}

export function computeObjectiveBearingDeg(
  playerX: number,
  playerZ: number,
  playerYawRad: number,
  targetX: number,
  targetZ: number
): number | null {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const dist = Math.hypot(dx, dz);
  if (!Number.isFinite(dist) || dist < 0.01) {
    return null;
  }
  // Engine forward vector is (-sin(yaw), -cos(yaw)); right vector is (cos(yaw), -sin(yaw)).
  const dotForward = dx * -Math.sin(playerYawRad) + dz * -Math.cos(playerYawRad);
  const dotRight = dx * Math.cos(playerYawRad) + dz * -Math.sin(playerYawRad);
  const deg = Math.round((Math.atan2(dotRight, dotForward) * 180) / Math.PI);
  return Object.is(deg, -0) ? 0 : deg;
}

