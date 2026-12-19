// Karakoram Courier — flight physics and the rules of a sortie.
// One job: advance the plane one step and say what happened (ring, crash,
// landing, fuel out, time up). The renderer only ever draws this state.

import { MISSIONS, PLANE, SCORE, WORLD } from './config.js';
import { clamp } from './rng.js';
import { buildWorld, riverX, stripAt, terrainHeight } from './world.js';

export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_LANDED = 4;
export const EVENT_FUEL_OUT = 8;
export const EVENT_TIME_UP = 16;

/** A fresh plane parked at the start of the home strip, facing down the valley. */
export function createPlane(mission) {
  return {
    x: 0,
    y: WORLD.stripAY + PLANE.groundClearance,
    z: 40,
    heading: 0, // radians, 0 = straight down the valley (+z)
    pitch: 0,
    bank: 0,
    speed: 0,
    throttle: 0,
    fuel: mission.fuel,
    time: 0,
    score: 0,
    ringsHit: 0,
    landed: false,
    crashed: false,
    crashReason: '',
    landingQuality: '',
    stalled: false,
    onGround: true,
    airborne: false, // true once the wheels have left the ground this sortie
    everHigh: false, // true once the plane has climbed clear of the ground
  };
}

/** A fresh sortie: mission, world, plane and the run's bookkeeping. */
export function createSortie(missionIndex, seed) {
  const mission = MISSIONS[missionIndex];
  return {
    missionIndex,
    mission,
    world: buildWorld(seed, mission.rings),
    plane: createPlane(mission),
    seed,
    over: false,
    result: '', // 'landed' | 'crashed' | 'time-up'
    message: '',
    messageUntil: 0,
    ringFlashUntil: 0,
  };
}

/** Heading vector on the ground plane for a heading angle. */
export function headingVector(heading) {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}

/** Next ring still to fly through, or null when the course is done. */
export function nextRing(sortie) {
  return sortie.world.rings.find((ring) => !ring.passed) ?? null;
}

/**
 * One fixed step of the sortie. `ctl` carries -1/0/1 pitch and roll and the
 * throttle keys; returns a bitmask of EVENT_* flags for this step.
 */
export function stepSortie(sortie, ctl, dt) {
  const plane = sortie.plane;
  const mission = sortie.mission;
  if (sortie.over) return 0;
  let events = 0;

  plane.time += dt;

  // --- Throttle and speed -------------------------------------------------
  if (ctl.throttleUp) plane.throttle = clamp(plane.throttle + PLANE.throttleRate * dt, 0, 1);
  if (ctl.throttleDown) plane.throttle = clamp(plane.throttle - PLANE.throttleRate * dt, 0, 1);
  if (plane.fuel <= 0 && plane.throttle > 0) {
    plane.throttle = 0;
    events |= EVENT_FUEL_OUT;
    showMessage(sortie, 'FUEL EMPTY — GLIDE HER IN', 3);
  }
  const targetSpeed = PLANE.maxSpeed * plane.throttle;
  plane.speed += (targetSpeed - plane.speed) * (1 - Math.exp(-0.45 * dt));
  // Climbing bleeds speed, descending gains it back.
  plane.speed -= Math.sin(plane.pitch) * 9.8 * 0.55 * dt;
  plane.speed = Math.max(0, plane.speed);

  // --- Attitude ------------------------------------------------------------
  const pitchTarget = clamp(ctl.pitch * PLANE.maxPitch, -PLANE.maxPitch, PLANE.maxPitch);
  plane.pitch += clamp(pitchTarget - plane.pitch, -PLANE.climbRate * dt, PLANE.climbRate * dt);
  const bankTarget = clamp(ctl.roll * PLANE.maxBank, -PLANE.maxBank, PLANE.maxBank);
  plane.bank += clamp(bankTarget - plane.bank, -PLANE.bankRate * dt, PLANE.bankRate * dt);
  // A banked wing turns the nose: coordinated turn, tighter when slow.
  plane.heading += (9.8 * Math.tan(plane.bank) / Math.max(plane.speed, 12)) * dt;

  // --- Motion ---------------------------------------------------------------
  plane.stalled = plane.speed < PLANE.stallSpeed && !plane.onGround;
  let verticalSpeed = plane.speed * Math.sin(plane.pitch);
  if (plane.stalled) verticalSpeed -= (PLANE.stallSpeed - plane.speed) * 0.6;
  const fwd = headingVector(plane.heading);
  const horizontal = plane.speed * Math.cos(plane.pitch);
  const prevZ = plane.z;
  plane.x += fwd.x * horizontal * dt;
  plane.z += fwd.z * horizontal * dt;
  plane.y += verticalSpeed * dt;

  // --- Fuel ------------------------------------------------------------------
  if (plane.throttle > 0 || plane.speed > 1) {
    plane.fuel = Math.max(0, plane.fuel - (PLANE.fuelBurnBase + PLANE.fuelBurnThrottle * plane.throttle) * dt);
  }

  // --- Rings -----------------------------------------------------------------
  const ring = nextRing(sortie);
  if (ring && prevZ < ring.z && plane.z >= ring.z) {
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    if (Math.hypot(dx, dy) <= ring.radius) {
      ring.passed = true;
      plane.ringsHit += 1;
      plane.score += SCORE.ring;
      sortie.ringFlashUntil = plane.time + 1.2;
      showMessage(sortie, `RING ${plane.ringsHit} OF ${mission.rings} — +${SCORE.ring}`, 1.6);
      events |= EVENT_RING;
    } else {
      showMessage(sortie, 'RING MISSED — FLY BACK THROUGH IT', 1.6);
    }
  }

  // --- Ground -----------------------------------------------------------------
  const ground = terrainHeight(plane.x, plane.z, sortie.seed);
  const strip = stripAt(plane.x, plane.z);
  if (plane.y > ground + PLANE.groundClearance + 1) plane.airborne = true;
  if (plane.y > ground + 20) plane.everHigh = true;
  if (plane.y <= ground + PLANE.groundClearance) {
    plane.y = ground + PLANE.groundClearance;
    if (plane.landed) {
      // Already down: keep rolling out, nothing to re-score.
      plane.onGround = true;
    } else if (strip && plane.airborne && plane.everHigh && Math.abs(verticalSpeed) <= PLANE.maxSafeSink && Math.abs(plane.bank) <= PLANE.maxSafeBank && plane.speed >= 8) {
      landPlane(sortie, verticalSpeed);
      events |= EVENT_LANDED;
    } else if (!plane.airborne && (strip || plane.speed < 10)) {
      // Still on the takeoff roll (or taxiing): wheels on the ground is fine.
      plane.onGround = true;
    } else {
      crashPlane(sortie, strip ? 'RAN OFF THE STRIP' : 'TERRAIN STRIKE');
      events |= EVENT_CRASH;
    }
  } else {
    plane.onGround = false;
  }

  // --- Rolling out after a landing -------------------------------------------
  if (plane.landed && !sortie.over) {
    plane.speed = Math.max(0, plane.speed - 14 * dt);
    plane.throttle = 0;
    if (plane.speed < 1) finishSortie(sortie, 'landed');
  }

  // --- Time limit -------------------------------------------------------------
  if (plane.time >= mission.timeLimit && !sortie.over) {
    finishSortie(sortie, 'time-up');
    events |= EVENT_TIME_UP;
  }

  // --- Valley bounds ------------------------------------------------------------
  if (plane.z > WORLD.worldEndZ || plane.z < -220 || Math.abs(plane.x) > 700) {
    crashPlane(sortie, 'LEFT THE VALLEY');
    events |= EVENT_CRASH;
  }
  return events;
}

/** Settle the plane onto a strip and score the touchdown. */
function landPlane(sortie, verticalSpeed) {
  const plane = sortie.plane;
  plane.landed = true;
  plane.onGround = true;
  plane.airborne = false;
  plane.pitch = 0;
  plane.bank = 0;
  const gentle = Math.abs(verticalSpeed) <= 3;
  const centred = Math.abs(plane.x) <= 3.5;
  plane.landingQuality = gentle ? 'GENTLE TOUCHDOWN' : 'FIRM TOUCHDOWN';
  plane.score += gentle ? SCORE.gentleLanding : 60;
  if (centred) plane.score += SCORE.centredLanding;
  plane.score += Math.round(plane.fuel) * SCORE.fuelBonusPerPoint;
  plane.score += Math.max(0, Math.round(sortie.mission.timeLimit - plane.time)) * SCORE.timeBonusPerSecond;
  showMessage(sortie, `${plane.landingQuality}${centred ? ' — CENTRED' : ''} — +${plane.score}`, 4);
}

/** End the sortie on a crash, with the reason on screen. */
function crashPlane(sortie, reason) {
  const plane = sortie.plane;
  plane.crashed = true;
  plane.crashReason = reason;
  finishSortie(sortie, 'crashed');
}

/** Mark the sortie over and freeze its result for the end screen. */
function finishSortie(sortie, result) {
  sortie.over = true;
  sortie.result = result;
}

function showMessage(sortie, text, seconds) {
  sortie.message = text;
  sortie.messageUntil = sortie.plane.time + seconds;
}

/** Distance and bearing to the next objective (ring or far strip). */
export function guidance(sortie) {
  const ring = nextRing(sortie);
  const plane = sortie.plane;
  const target = ring ?? { x: 0, y: WORLD.stripAY + 4, z: (WORLD.stripB.z0 + WORLD.stripB.z1) / 2 };
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const distance = Math.hypot(dx, dz);
  let bearing = Math.atan2(dx, dz) - plane.heading;
  while (bearing > Math.PI) bearing -= Math.PI * 2;
  while (bearing < -Math.PI) bearing += Math.PI * 2;
  return { target, distance, bearing, isRing: !!ring };
}

/** River x at the plane's z, for the "follow the river" hint. */
export function riverBeneath(sortie) {
  return riverX(sortie.plane.z);
}
