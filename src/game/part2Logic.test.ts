import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceCorridorLoopStage,
  buildDirectorReplayProgressionState,
  canAdvanceLoopStage,
  canUnlockSuitesDoor,
  computeObjectiveBearingDeg,
  CORRIDOR_2_ENTRY_DOOR_ID,
  CORRIDOR_2_FAR_DOOR_ID,
  CORRIDOR_2_OFFSET_X,
  CORRIDOR_3_ENTRY_DOOR_ID,
  CORRIDOR_3_FAR_DOOR_ID,
  CORRIDOR_3_OFFSET_X,
  CORRIDOR_AJAR_ANGLE_RAD,
  CORRIDOR_LOOP_ENTRY_DOOR_ID,
  CORRIDOR_LOOP_FAR_DOOR_ID,
  getCorridorDoorAjarAngle,
  getCorridorEntryDoorId,
  getCorridorFarDoorId,
  getCorridorIndexForStage,
  getCorridorLoopLightScale,
  getCorridorLoopMissingNoteHint,
  getCorridorOffsetX,
  getExteriorWindowPeekSpec,
  isCorridorEntryDoorId,
  isCorridorFarDoorId,
  isPatientRoomOpenForLoopStage,
  isWithinActiveCorridorX,
  parsePatientRoomDoorInfo,
  parsePatientRoomDoorNumber,
  resolveFarCorridorDoorAction,
  shouldSilenceAmbientOnInpatientLoad,
  shouldTriggerDontLookBackPunish,
  shouldTriggerLoop2ElizabethWindow,
  shouldTriggerLoop3CeilingSurgeon,
  shouldUnloopInsideBathhouse,
} from './part2Logic';
import type { DirectorSequenceId } from './types';
import {
  buildSequence1Tasks,
  getSequence1ObjectiveWhisper,
  PART2A_IDS,
  PART2C_TEXT,
  PART2D_IDS,
  PART2D_TEXT,
} from './storyData';
import {
  isSurgeonHuntZoneAllowed,
  SURGEON_DORMANT_MAX_SEC,
  SURGEON_DORMANT_MIN_SEC,
  SURGEON_WARNING_DURATION,
} from './surgeonAI';

test('parsePatientRoomDoorInfo & parsePatientRoomDoorNumber parse Corridors 1, 2, and 3', () => {
  for (let n = 1; n <= 12; n++) {
    assert.deepEqual(parsePatientRoomDoorInfo(`swing_pr${n}`), { corridor: 1, roomNumber: n });
    assert.deepEqual(parsePatientRoomDoorInfo(`swing_c2_pr${n}`), { corridor: 2, roomNumber: n });
    assert.deepEqual(parsePatientRoomDoorInfo(`swing_c3_pr${n}`), { corridor: 3, roomNumber: n });
    assert.equal(parsePatientRoomDoorNumber(`swing_c2_pr${n}`), n);
    assert.equal(parsePatientRoomDoorNumber(`swing_c3_pr${n}`), n);
  }
  assert.equal(parsePatientRoomDoorNumber('swing_pr0'), null);
  assert.equal(parsePatientRoomDoorNumber('swing_c2_pr13'), null);
  assert.equal(parsePatientRoomDoorNumber('swing_private_nursing_door'), null);
});

test('3-corridor mapping routes Loop 1 -> C1, Loop 2 -> C2, Loops 3 & 4 -> C3', () => {
  assert.equal(getCorridorIndexForStage(false, 0), 1);
  assert.equal(getCorridorIndexForStage(true, 1), 1);
  assert.equal(getCorridorIndexForStage(true, 2), 2);
  assert.equal(getCorridorIndexForStage(true, 3), 3);
  assert.equal(getCorridorIndexForStage(true, 4), 3);

  assert.equal(getCorridorOffsetX(true, 1), 0);
  assert.equal(getCorridorOffsetX(true, 2), CORRIDOR_2_OFFSET_X);
  assert.equal(getCorridorOffsetX(true, 3), CORRIDOR_3_OFFSET_X);
  assert.equal(getCorridorOffsetX(true, 4), CORRIDOR_3_OFFSET_X);

  assert.equal(getCorridorEntryDoorId(true, 1), CORRIDOR_LOOP_ENTRY_DOOR_ID);
  assert.equal(getCorridorEntryDoorId(true, 2), CORRIDOR_2_ENTRY_DOOR_ID);
  assert.equal(getCorridorEntryDoorId(true, 3), CORRIDOR_3_ENTRY_DOOR_ID);

  assert.equal(getCorridorFarDoorId(true, 1), CORRIDOR_LOOP_FAR_DOOR_ID);
  assert.equal(getCorridorFarDoorId(true, 2), CORRIDOR_2_FAR_DOOR_ID);
  assert.equal(getCorridorFarDoorId(true, 4), CORRIDOR_3_FAR_DOOR_ID);

  assert.equal(isCorridorEntryDoorId(CORRIDOR_2_ENTRY_DOOR_ID), true);
  assert.equal(isCorridorFarDoorId(CORRIDOR_3_FAR_DOOR_ID), true);
  assert.equal(isCorridorFarDoorId('swing_pr4'), false);

  assert.equal(isWithinActiveCorridorX(-12.2, true, 1), true);
  assert.equal(isWithinActiveCorridorX(-12.2 + CORRIDOR_2_OFFSET_X, true, 2), true);
  assert.equal(isWithinActiveCorridorX(-12.2, true, 2), false);
  assert.equal(isWithinActiveCorridorX(-12.2 + CORRIDOR_3_OFFSET_X, true, 3), true);
});

test('loopStage room unlock gating matches exact Part 2A rules', () => {
  const openRoomsForStage = (stage: 0 | 1 | 2 | 3 | 4) =>
    Array.from({ length: 12 }, (_, idx) => idx + 1).filter((n) =>
      isPatientRoomOpenForLoopStage(n, stage)
    );

  assert.deepEqual(openRoomsForStage(0), []);
  assert.deepEqual(openRoomsForStage(1), [1, 2, 3, 4]);
  assert.deepEqual(openRoomsForStage(2), [5, 6, 7, 8]);
  assert.deepEqual(openRoomsForStage(3), [9, 10, 11]);
  assert.deepEqual(openRoomsForStage(4), [12]);
});

test('advanceCorridorLoopStage & far-end rusted door require notes per loop', () => {
  const empty = new Set<string>();
  const r1 = new Set<string>(['note_p2_admission']);
  const r2 = new Set<string>(['note_p2_admission', 'note_p2_transfer']);
  const r3 = new Set<string>(['note_p2_admission', 'note_p2_transfer', 'note_p2_alvaro']);

  assert.equal(canAdvanceLoopStage(1, empty), false);
  assert.equal(advanceCorridorLoopStage(1, r1), 2);
  assert.equal(advanceCorridorLoopStage(2, r2), 3);
  assert.equal(advanceCorridorLoopStage(3, r3), 4);

  assert.equal(resolveFarCorridorDoorAction(false, 0, false, empty), 'start_loop');
  assert.equal(resolveFarCorridorDoorAction(true, 1, false, empty), 'blocked_missing_note');
  assert.equal(resolveFarCorridorDoorAction(true, 1, false, r1), 'advance_loop');
  assert.equal(resolveFarCorridorDoorAction(true, 2, false, r1), 'blocked_missing_note');
  assert.equal(resolveFarCorridorDoorAction(true, 2, false, r2), 'advance_loop');
  assert.equal(resolveFarCorridorDoorAction(true, 3, false, r2), 'blocked_missing_note');
  assert.equal(resolveFarCorridorDoorAction(true, 3, false, r3), 'advance_loop');
  assert.equal(resolveFarCorridorDoorAction(true, 4, false, r3), 'blocked_need_room12_key');
  assert.equal(resolveFarCorridorDoorAction(true, 4, true, r3), 'exit_corridor_temp');
  assert.equal(resolveFarCorridorDoorAction(true, 4, true, r3, false), 'exit_corridor_temp');
  assert.equal(resolveFarCorridorDoorAction(true, 4, true, r3, true), 'open_bathroom');
  assert.equal(resolveFarCorridorDoorAction(false, 0, true, r3), 'open_bathroom');
  assert.equal(resolveFarCorridorDoorAction(false, 0, true, r3, true), 'open_bathroom');

  const c3x = -12.2 + CORRIDOR_3_OFFSET_X;
  assert.equal(shouldUnloopInsideBathhouse('inpatient_wing', true, 4, true, c3x, -42.0), false);
  assert.equal(shouldUnloopInsideBathhouse('inpatient_wing', true, 4, true, c3x, -43.35), true);
  assert.equal(shouldUnloopInsideBathhouse('inpatient_wing', true, 4, true, c3x, -52.5), true);
  assert.equal(shouldUnloopInsideBathhouse('inpatient_wing', true, 4, true, c3x, -54.0), false);
  assert.equal(shouldUnloopInsideBathhouse('inpatient_wing', true, 4, false, c3x, -43.35), false);
  assert.equal(shouldUnloopInsideBathhouse('inpatient_wing', false, 0, true, -12.2, -43.35), false);
});

test('canUnlockSuitesDoor gates Suites 1–4 behind item_suites_key or hasSuitesKey or Director Pass', () => {
  assert.equal(canUnlockSuitesDoor(false, new Set(), false), false);
  assert.equal(canUnlockSuitesDoor(true, new Set(), false), true);
  assert.equal(canUnlockSuitesDoor(false, new Set(['item_suites_key']), false), true);
  assert.equal(canUnlockSuitesDoor(false, new Set(), true), true);
});

test('Loop 2 Elizabeth Room 12 window apparition triggers only in Corridor 2 approaching Room 12', () => {
  const c2x = -12.2 + CORRIDOR_2_OFFSET_X;
  assert.equal(
    shouldTriggerLoop2ElizabethWindow('inpatient_wing', true, 2, false, c2x, -34.5, -0.3),
    false
  );
  assert.equal(
    shouldTriggerLoop2ElizabethWindow('inpatient_wing', true, 2, false, c2x, -37.2, -0.3),
    true
  );
  assert.equal(
    shouldTriggerLoop2ElizabethWindow('inpatient_wing', true, 2, true, c2x, -37.2, -0.3),
    false
  );
  assert.equal(
    shouldTriggerLoop2ElizabethWindow('inpatient_wing', true, 1, false, c2x, -37.2, -0.3),
    false
  );
  assert.equal(
    shouldTriggerLoop2ElizabethWindow('inpatient_wing', true, 2, false, c2x, -26.0, 0),
    false
  );
  assert.equal(
    shouldTriggerLoop2ElizabethWindow('inpatient_wing', true, 2, false, -12.2, -37.2, -0.3),
    false
  );
});

test('Loop 3 unlit ceiling Surgeon triggers midway down Corridor 3 facing north', () => {
  const c3x = -12.2 + CORRIDOR_3_OFFSET_X;
  assert.equal(
    shouldTriggerLoop3CeilingSurgeon('inpatient_wing', true, 3, false, c3x, -28.0, 0),
    true
  );
  assert.equal(
    shouldTriggerLoop3CeilingSurgeon('inpatient_wing', true, 3, false, c3x, -28.0, Math.PI),
    false
  );
  assert.equal(
    shouldTriggerLoop3CeilingSurgeon('inpatient_wing', true, 3, true, c3x, -28.0, 0),
    false
  );
  assert.equal(
    shouldTriggerLoop3CeilingSurgeon('inpatient_wing', true, 2, false, c3x, -28.0, 0),
    false
  );
  assert.equal(
    shouldTriggerLoop3CeilingSurgeon('inpatient_wing', true, 3, false, c3x, -19.0, 0),
    false
  );
  assert.equal(
    shouldTriggerLoop3CeilingSurgeon('inpatient_wing', true, 3, false, c3x, -23.0, 0.2),
    true
  );

  // Exterior window-peeking Surgeon (Loop 2 Room 6 east window, Loop 3 Room 9 west window)
  const r6Peek = getExteriorWindowPeekSpec(
    'inpatient_wing',
    true,
    2,
    false,
    false,
    -8.4 + CORRIDOR_2_OFFSET_X,
    -22.25,
    -Math.PI / 2
  );
  assert.ok(r6Peek && r6Peek.loop === 2 && r6Peek.roomNumber === 6);
  assert.equal(
    getExteriorWindowPeekSpec(
      'inpatient_wing',
      true,
      2,
      true,
      false,
      -8.4 + CORRIDOR_2_OFFSET_X,
      -22.25,
      -Math.PI / 2
    ),
    null
  );
  const r9Peek = getExteriorWindowPeekSpec(
    'inpatient_wing',
    true,
    3,
    false,
    false,
    -15.8 + CORRIDOR_3_OFFSET_X,
    -35.75,
    Math.PI / 2
  );
  assert.ok(r9Peek && r9Peek.loop === 3 && r9Peek.roomNumber === 9);
});

test("Part 2C Don't Look Back triggers inside Corridor 3 when armed and looking back", () => {
  const c3x = -11.65 + CORRIDOR_3_OFFSET_X;
  assert.equal(
    shouldTriggerDontLookBackPunish('inpatient_wing', true, true, true, c3x, -40.8, 0, CORRIDOR_3_OFFSET_X),
    false
  );
  assert.equal(
    shouldTriggerDontLookBackPunish('inpatient_wing', true, true, true, c3x, -40.25, -Math.PI / 2, CORRIDOR_3_OFFSET_X),
    true
  );
  assert.equal(
    shouldTriggerDontLookBackPunish('inpatient_wing', true, true, true, c3x, -40.6, Math.PI, CORRIDOR_3_OFFSET_X),
    true
  );
  assert.equal(
    shouldTriggerDontLookBackPunish('inpatient_wing', true, true, false, c3x, -40.25, -Math.PI / 2, CORRIDOR_3_OFFSET_X),
    false
  );
});

test('Part 2D objective handoff & polish helpers', () => {
  const base = {
    unlockedDoors: new Set<string>(),
    solvedPuzzles: new Set<string>(),
    inventoryKeys: new Set<string>([PART2A_IDS.SUITES_KEY_ITEM]),
    sequence1Flags: new Set<string>(['part1e_inpatient_unlocked']),
    sequence1Completed: false,
    directorsPass: false,
    hasSuitesKey: true,
    hasCrucifix: false,
  };
  assert.equal(
    getSequence1ObjectiveWhisper({ ...base, collectedDiaryIds: new Set() }),
    PART2C_TEXT.EXIT_OBJECTIVE
  );
  const afterSuite4 = {
    ...base,
    collectedDiaryIds: new Set<string>([PART2D_IDS.SUITE4_LOG_NOTE]),
  };
  assert.equal(getSequence1ObjectiveWhisper(afterSuite4), PART2D_TEXT.CHAPEL_OBJECTIVE);
  const tasks = buildSequence1Tasks(afterSuite4);
  assert.equal(tasks[0]?.title, PART2D_TEXT.CHAPEL_OBJECTIVE);

  assert.ok(getCorridorLoopLightScale(true, 1) > getCorridorLoopLightScale(true, 2));
  assert.ok(getCorridorLoopLightScale(true, 2) > getCorridorLoopLightScale(true, 3));
  assert.equal(getCorridorDoorAjarAngle(2, true, 1, -1), -CORRIDOR_AJAR_ANGLE_RAD);
  assert.equal(getCorridorDoorAjarAngle(12, true, 4, 1), CORRIDOR_AJAR_ANGLE_RAD);
  assert.match(getCorridorLoopMissingNoteHint(1), /Rooms 1–4/);
  assert.equal(shouldSilenceAmbientOnInpatientLoad('inpatient_wing', true, true), true);
  assert.equal(shouldSilenceAmbientOnInpatientLoad('inpatient_wing', false, true), false);
});

test('buildDirectorReplayProgressionState turns off Director cheats and resets collectibles per sequence', () => {
  const allSequences: DirectorSequenceId[] = [
    'opening_prologue',
    'part1b_reception',
    'part1c_ward1_elizabeth',
    'part1d_lounge_blackout',
    'part1e_utility_generator',
    'part2a_inpatient_arrival',
    'part2b_loop_1',
    'part2b_loop_2',
    'part2b_loop_3',
    'part2c_loop_4_room12',
    'part2c_dont_look_back',
    'part2d_suite4_isolation',
    'scare_elizabeth_room12',
    'scare_ceiling_surgeon',
  ];

  for (const seqId of allSequences) {
    const state = buildDirectorReplayProgressionState(seqId);
    assert.equal(state.directorCheatsActive, false, `${seqId} must disable Director cheats`);
  }

  const prologue = buildDirectorReplayProgressionState('opening_prologue');
  assert.equal(prologue.targetZone, 'first_floor');
  assert.deepEqual(prologue.unlockedDoors, []);
  assert.deepEqual(prologue.solvedPuzzles, []);

  const reception = buildDirectorReplayProgressionState('part1b_reception');
  assert.deepEqual(reception.unlockedDoors, []);
  assert.deepEqual(reception.solvedPuzzles, []);

  const generator = buildDirectorReplayProgressionState('part1e_utility_generator');
  assert.equal(generator.generatorOn, false);
  assert.equal(generator.firstFloorPowerCut, true);

  const loop1 = buildDirectorReplayProgressionState('part2b_loop_1');
  assert.equal(loop1.inCorridorLoop, true);
  assert.equal(loop1.loopStage, 1);
  assert.equal(loop1.extraDiaryIds.includes('note_p2_admission'), false);

  const loop2 = buildDirectorReplayProgressionState('part2b_loop_2');
  assert.equal(loop2.loopStage, 2);
  assert.equal(loop2.extraDiaryIds.includes('note_p2_transfer'), false);

  const loop3 = buildDirectorReplayProgressionState('part2b_loop_3');
  assert.equal(loop3.loopStage, 3);
  assert.equal(loop3.extraDiaryIds.includes('note_p2_alvaro'), false);

  const room12 = buildDirectorReplayProgressionState('part2c_loop_4_room12');
  assert.equal(room12.loopStage, 4);
  assert.equal(room12.hasSuitesKey, false);
  assert.equal(room12.inventoryKeys.includes('item_suites_key'), false);

  const suite4 = buildDirectorReplayProgressionState('part2d_suite4_isolation');
  assert.equal(suite4.hasSuitesKey, true);
  assert.equal(suite4.extraDiaryIds.includes('note_p2_suite4_log'), false);
});

test('computeObjectiveBearingDeg computes signed angle regardless of distance', () => {
  // Facing north (yaw = 0): forward = (0, -1), right = (1, 0)
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 0, -10), 0);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 10, -10), 45);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 10, 0), 90);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 0, 10), 180);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, -10, 0), -90);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, -10, -10), -45);

  // Facing west (yaw = +PI/2): forward = (-1, 0), right = (0, -1)
  assert.equal(computeObjectiveBearingDeg(0, 0, Math.PI / 2, -10, 0), 0);
  assert.equal(computeObjectiveBearingDeg(0, 0, Math.PI / 2, 0, -10), 90);
  assert.equal(computeObjectiveBearingDeg(0, 0, Math.PI / 2, 10, 0), 180);
  assert.equal(computeObjectiveBearingDeg(0, 0, Math.PI / 2, 0, 10), -90);

  // Facing south (yaw = PI): forward = (0, 1), right = (-1, 0)
  assert.equal(computeObjectiveBearingDeg(0, 0, Math.PI, 0, 10), 0);
  assert.equal(computeObjectiveBearingDeg(0, 0, Math.PI, -10, 0), 90);

  // Close distances still report exact bearing (only exact overlap returns null)
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 0, -0.2), 0);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 0.5, 0), 90);
  assert.equal(computeObjectiveBearingDeg(0, 0, 0, 0.005, 0), null);
});

test('Surgeon hunt covers all 1F and 2F zones only with 25s warning and 90–130s cooldown', () => {
  assert.equal(SURGEON_WARNING_DURATION, 25);
  assert.equal(SURGEON_DORMANT_MIN_SEC, 90);
  assert.equal(SURGEON_DORMANT_MAX_SEC, 130);

  const allowed: string[] = [
    'first_floor',
    'inpatient_wing',
    'ward_01',
    'ward_02',
    'forensic_wing',
    'second_floor',
    'autopsy',
    'mental_ward',
  ];
  for (const z of allowed) {
    assert.equal(isSurgeonHuntZoneAllowed(z as any), true, `${z} should allow Surgeon hunt`);
  }

  const disallowed: string[] = [
    'basement',
    'basement_service',
    'mortuary',
    'prison',
    'third_floor',
    'third_floor_quarters',
    'third_floor_solarium',
  ];
  for (const z of disallowed) {
    assert.equal(isSurgeonHuntZoneAllowed(z as any), false, `${z} should disallow Surgeon hunt`);
  }
});

