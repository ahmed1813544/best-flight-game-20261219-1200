// Karakoram Courier — the valley itself.
// One job: answer "what is here?" for any (x, z): ground height, the river,
// the two airstrips and the mission rings. All pure functions of the seed.

import { WORLD } from './config.js';
import { clamp, fbm2, mulberry32 } from './rng.js';

/** The river wanders down the valley floor. */
export function riverX(z) {
  return 42 * Math.sin(z * 0.0011) + 20 * Math.sin(z * 0.0037 + 2.0) + 8 * Math.sin(z * 0.011 + 0.6);
}

/** True when (x, z) is on an airstrip (either one). */
export function stripAt(x, z) {
  if (Math.abs(x) > WORLD.stripA.halfWidth) return null;
  if (z >= WORLD.stripA.z0 && z <= WORLD.stripA.z1) return 'A';
  if (z >= WORLD.stripB.z0 && z <= WORLD.stripB.z1) return 'B';
  return null;
}

/**
 * Ground height at (x, z). A flat floor beside the river, then shoulders that
 * rise into ridged peaks; the airstrips are graded flat into the floor.
 */
export function terrainHeight(x, z, seed) {
  const ax = Math.abs(x);
  const side = clamp((ax - WORLD.valleyHalfWidth) / 260, 0, 1);
  const ridge = fbm2(x * 0.011, z * 0.004, seed);
  const detail = fbm2(x * 0.05 + 3, z * 0.021, seed + 11) * 7;
  let h = Math.pow(side, 1.55) * (WORLD.peakHeight + ridge * 85) + detail * side;
  // Gentle undulation on the valley floor, flattening near the river.
  const nearRiver = clamp(1 - Math.abs(x - riverX(z)) / 55, 0, 1);
  h += (1 - side) * (fbm2(x * 0.03, z * 0.008, seed + 3) * 2.2) * (1 - nearRiver);
  // Grade both airstrips flat.
  for (const strip of [WORLD.stripA, WORLD.stripB]) {
    const dz = Math.max(strip.z0 - z, 0, z - strip.z1);
    const blend = clamp(1 - Math.max(Math.abs(x) - strip.halfWidth, dz) / 26, 0, 1);
    h = h * (1 - blend) + WORLD.stripAY * blend;
  }
  return Math.max(h, 0);
}

/** Build one mission's world: rings in order, clouds, and the seed. */
export function buildWorld(seed, ringCount) {
  const rng = mulberry32(seed * 7919 + 13);
  const rings = [];
  const firstZ = 620;
  const lastZ = 4300;
  for (let i = 0; i < ringCount; i += 1) {
    const t = ringCount === 1 ? 0.5 : i / (ringCount - 1);
    const z = firstZ + (lastZ - firstZ) * t;
    const x = clamp(riverX(z) * 0.45 + (rng() - 0.5) * 130, -95, 95);
    const y = 58 + rng() * 95;
    rings.push({ x, y, z, radius: WORLD.ringRadius, passed: false });
  }
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (rng() - 0.5) * 900,
      y: 300 + rng() * 130,
      z: rng() * WORLD.worldEndZ,
      size: 60 + rng() * 130,
    });
  }
  return { seed, rings, clouds };
}

/** The far ridge line, for the hazy backdrop behind the near terrain. */
export function ridgeHeight(x, z, seed) {
  const side = clamp((Math.abs(x) - 120) / 300, 0, 1);
  return Math.pow(side, 1.3) * (WORLD.peakHeight * 1.25 + fbm2(x * 0.006, z * 0.002, seed + 21) * 120);
}
