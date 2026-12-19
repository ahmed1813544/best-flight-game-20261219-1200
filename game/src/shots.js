// Karakoram Courier — screenshot scenes behind ?shot=start|play|approach|end.
// One job: play the real rules forward from a fresh world with a simple
// autopilot, so each frame is what a short real game looks like and the same
// seed always gives the same frame.

import { MISSIONS } from './config.js';
import { clamp } from './rng.js';
import { createSortie, guidance, nextRing, stepSortie } from './physics.js';
import { WORLD } from './config.js';

const STEP = 1 / 60;
const START_SECONDS = 6;
const PLAY_SECONDS = 58;
const APPROACH_SECONDS = 150;
const END_LIMIT_SECONDS = 420;

/**
 * Steer the plane toward the next ring, or toward the far strip once the
 * course is done: bank to match the bearing, pitch to chase the target's
 * height, throttle back when close and fast.
 */
function autopilot(sortie) {
  const plane = sortie.plane;
  const guide = guidance(sortie);
  const target = guide.target;
  let bearing = guide.bearing;
  let pitch = 0;
  const dy = target.y - plane.y;
  let throttleUp = false;
  let throttleDown = false;
  if (guide.isRing) {
    pitch = clamp(dy / 90, -1, 1);
    // Hold the nose near level until the wing is flying, or the stall
    // sink eats the climb and the sortie ends on the strip.
    if (plane.speed < 30) pitch = Math.min(pitch, 0.15);
    throttleUp = plane.speed < 46;
    throttleDown = plane.speed > 52;
  } else {
    // Final approach: aim at a point on the strip 260 m ahead of the nose,
    // never at the strip's centre — past the centre the bearing flips and
    // the pilot would turn back into the ground. Slow to ~28 m/s and glide
    // down a shallow slope onto the strip itself.
    const aimZ = Math.max(plane.z + 260, WORLD.stripB.z0 + 60);
    const dx = 0 - plane.x;
    const dz = aimZ - plane.z;
    bearing = Math.atan2(dx, dz) - plane.heading;
    while (bearing > Math.PI) bearing -= Math.PI * 2;
    while (bearing < -Math.PI) bearing += Math.PI * 2;
    const distToStrip = WORLD.stripB.z0 - plane.z;
    // Over the strip, aim below the ground line so the descent does not
    // asymptote above the runway: the wheels must actually reach it.
    const wantY = distToStrip > 0 ? 3.5 + distToStrip * 0.12 : 1.0;
    pitch = clamp((wantY - plane.y) / 40, -0.3, 0.3);
    throttleUp = plane.speed < 27;
    throttleDown = plane.speed > 31;
  }
  const roll = clamp(bearing * 1.6, -1, 1);
  return { pitch, roll, throttleUp, throttleDown };
}

/**
 * Stage `name` on a fresh sortie and return the screen to draw over it.
 * start: parked on the home strip, title up. play: mid-course, rings ahead.
 * approach: on final for the far strip. end: landed, panel up.
 */
export function stageShot(name, seed) {
  const sortie = createSortie(0, seed); // Ring Run, the full course
  if (name === 'start') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      stepSortie(sortie, { pitch: 0, roll: 0, throttleUp: false, throttleDown: false }, STEP);
    }
    sortie.plane.throttle = 0.35;
    return { sortie, screen: 'title', selectedMission: 0 };
  }
  const limit = name === 'play' ? PLAY_SECONDS : name === 'approach' ? APPROACH_SECONDS : END_LIMIT_SECONDS;
  for (let i = 0; i < limit / STEP; i += 1) {
    stepSortie(sortie, autopilot(sortie), STEP);
    if (sortie.over) break;
    // Play: a little past the second ring, so the ring just flown is
    // behind the camera and the next one is ahead, not filling the lens.
    if (name === 'play' && sortie.plane.ringsHit >= 2 && sortie.plane.z > sortie.world.rings[1].z + 300) break;
    if (name === 'approach' && !nextRing(sortie) && guidance(sortie).distance < 700) break;
  }
  if (name === 'end') {
    // Keep rolling the sim until the plane is down or the limit runs out.
    for (let i = 0; i < 120 / STEP && !sortie.over; i += 1) {
      stepSortie(sortie, autopilot(sortie), STEP);
    }
  }
  const screen = sortie.over ? 'over' : 'fly';
  return { sortie, screen, selectedMission: 0 };
}

export { MISSIONS, WORLD };
