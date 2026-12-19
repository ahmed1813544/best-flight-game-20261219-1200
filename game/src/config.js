// Karakoram Courier — tuning constants and mission definitions.
// One job: every number the rest of the game agrees on lives here.

export const VIEW = { width: 1280, height: 720, fovDegrees: 56 };

export const PLANE = {
  maxSpeed: 84, // m/s at full throttle, level flight
  stallSpeed: 24, // m/s: under this, sink grows fast
  climbRate: 0.42, // rad/s pitch authority
  maxPitch: 0.38, // rad, about 22 degrees
  bankRate: 1.6, // rad/s roll authority
  maxBank: 0.85, // rad, about 49 degrees
  throttleRate: 0.55, // per second while a throttle key is held
  fuelBurnBase: 0.28, // fuel points per second at idle
  fuelBurnThrottle: 0.45, // extra fuel points per second at full throttle
  groundClearance: 1.4, // metres of gear above the terrain on contact
  maxSafeSink: 6.5, // m/s descent a landing can absorb
  maxSafeBank: 0.35, // rad of bank a landing can absorb
};

export const WORLD = {
  valleyHalfWidth: 70, // metres: the flat valley floor each side of the river
  mountainStart: 330, // metres: where the high peaks begin
  peakHeight: 300, // metres: tallest ridge above the valley floor
  snowLine: 235, // metres: above this the rock turns white
  stripAY: 2, // metres: home airstrip elevation
  stripA: { z0: -60, z1: 300, halfWidth: 8 },
  stripB: { z0: 5600, z1: 5960, halfWidth: 8 }, // the far airstrip, where sorties end
  ringRadius: 16, // metres: a ring counts when the plane passes inside it
  worldEndZ: 6100,
};

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'RING RUN',
    tag: 'Six rings, then land at the far strip',
    rings: 6,
    fuel: 100,
    timeLimit: 260,
    blurb: 'Thread all six valley rings in order, then put her down gently on the far strip. Full tanks, generous clock.',
  },
  {
    id: 'valley-mail',
    name: 'VALLEY MAIL',
    tag: 'Four rings on half a tank',
    rings: 4,
    fuel: 55,
    timeLimit: 200,
    blurb: 'The mail must get through and the tanks are half empty. Fly clean lines, keep the throttle honest, land on fumes.',
  },
  {
    id: 'free-flight',
    name: 'FREE FLIGHT',
    tag: 'No rings — just fly her home',
    rings: 0,
    fuel: 100,
    timeLimit: 300,
    blurb: 'No course, no clock pressure. Learn the valley, mind the peaks, and land on the far strip when you are ready.',
  },
];

export const SCORE = {
  ring: 100,
  gentleLanding: 200,
  centredLanding: 100,
  fuelBonusPerPoint: 2,
  timeBonusPerSecond: 1,
};
