// Karakoram Courier — everything the player sees.
// One job: turn a sortie state into a frame on the canvas: sky, ridges,
// valley terrain, river, strips, rings, the bush plane and the HUD.

import { VIEW, WORLD } from './config.js';
import { clamp, lerp } from './rng.js';
import { riverX, ridgeHeight, stripAt, terrainHeight } from './world.js';
import { guidance, nextRing } from './physics.js';

const FOCAL = (VIEW.height / 2) / Math.tan(((VIEW.fovDegrees / 2) * Math.PI) / 180);

/** Camera basis for a chase view behind the plane. */
export function cameraFor(plane) {
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  const cam = {
    x: plane.x - fx * 26,
    y: plane.y + 7,
    z: plane.z - fz * 26,
  };
  const look = {
    x: plane.x + fx * 55,
    y: plane.y + 1,
    z: plane.z + fz * 55,
  };
  let fwd = norm({ x: look.x - cam.x, y: look.y - cam.y, z: look.z - cam.z });
  let right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  let up = cross(right, fwd);
  // The camera banks with the plane, but only a third as much, so the
  // horizon stays readable while the turn still feels like a turn.
  const roll = -plane.bank * 0.35;
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const r2 = {
    x: right.x * cos - up.x * sin,
    y: right.y * cos - up.y * sin,
    z: right.z * cos - up.z * sin,
  };
  const u2 = {
    x: right.x * sin + up.x * cos,
    y: right.y * sin + up.y * cos,
    z: right.z * sin + up.z * cos,
  };
  return { pos: cam, fwd, right: r2, up: u2 };
}

function norm(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Project a world point to screen space; null when behind the camera. */
export function project(cam, p) {
  const d = { x: p.x - cam.pos.x, y: p.y - cam.pos.y, z: p.z - cam.pos.z };
  const cz = dot(d, cam.fwd);
  if (cz < 2) return null;
  return {
    x: VIEW.width / 2 + (dot(d, cam.right) / cz) * FOCAL,
    y: VIEW.height / 2 - (dot(d, cam.up) / cz) * FOCAL,
    depth: cz,
  };
}

/** Draw the whole frame for a sortie. `ui` carries screen-level extras. */
export function drawFrame(ctx, sortie, ui) {
  const plane = sortie.plane;
  const cam = cameraFor(plane);
  drawSky(ctx, sortie, cam);
  drawRidges(ctx, sortie, cam);
  drawTerrain(ctx, sortie, cam);
  drawStrips(ctx, sortie, cam);
  drawRings(ctx, sortie, cam);
  drawPlane(ctx, sortie, cam);
  drawHud(ctx, sortie, ui);
}

/** Sky gradient, sun and soft clouds. */
function drawSky(ctx, sortie, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, '#6ea8dd');
  g.addColorStop(0.45, '#a8cbe8');
  g.addColorStop(0.62, '#d9e9f2');
  g.addColorStop(0.66, '#f3e2c0');
  g.addColorStop(1, '#e8d9b8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Sun, upper right.
  const sunX = VIEW.width * 0.82;
  const sunY = VIEW.height * 0.14;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
  glow.addColorStop(0, 'rgba(255, 246, 214, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 236, 180, 0.55)');
  glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 95, sunY - 95, 190, 190);
  ctx.fillStyle = '#fff6d6';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();
  // Clouds: soft white blobs, placed by the world's seed.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const cloud of sortie.world.clouds) {
    const s = project(cam, cloud);
    if (!s || s.depth > 2600) continue;
    const r = (cloud.size / s.depth) * FOCAL;
    if (r < 4) continue;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, r, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Two hazy ridge lines far down the valley, for depth. */
function drawRidges(ctx, sortie, cam) {
  const layers = [
    { z: 1500, color: '#8fa9c4', alpha: 0.85 },
    { z: 1150, color: '#7d9bb8', alpha: 0.95 },
  ];
  for (const layer of layers) {
    const z = cam.pos.z + layer.z;
    ctx.fillStyle = layer.color;
    ctx.globalAlpha = layer.alpha;
    ctx.beginPath();
    let started = false;
    for (let x = -1400; x <= 1400; x += 70) {
      const h = ridgeHeight(x, z, sortie.seed) + 40;
      const s = project(cam, { x, y: h, z });
      if (!s) continue;
      if (!started) {
        ctx.moveTo(s.x, VIEW.height);
        ctx.lineTo(s.x, s.y);
        started = true;
      } else ctx.lineTo(s.x, s.y);
    }
    ctx.lineTo(VIEW.width, VIEW.height);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/** Valley floor and mountains as painted slices, far to near. */
function drawTerrain(ctx, sortie, cam) {
  const zStart = Math.max(cam.pos.z + 24, -80);
  const zEnd = cam.pos.z + 980;
  const step = 26;
  let prev = null;
  for (let z = zEnd; z >= zStart; z -= step) {
    const slice = [];
    for (let x = -460; x <= 460; x += 23) {
      const h = terrainHeight(x, z, sortie.seed);
      const s = project(cam, { x, y: h, z });
      slice.push({ x, h, z, s });
    }
    if (prev) {
      for (let i = 0; i < slice.length - 1; i += 1) {
        const a = slice[i];
        const b = slice[i + 1];
        const c = prev[i + 1];
        const d = prev[i];
        if (!a.s || !b.s || !c.s || !d.s) continue;
        ctx.fillStyle = groundColor((a.h + b.h + c.h + d.h) / 4, (a.x + b.x) / 2, (a.z + c.z) / 2, sortie.seed);
        ctx.beginPath();
        ctx.moveTo(a.s.x, a.s.y);
        ctx.lineTo(b.s.x, b.s.y);
        ctx.lineTo(c.s.x, c.s.y);
        ctx.lineTo(d.s.x, d.s.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    prev = slice;
  }
}

/** Ground colour by height, with the river cutting through the floor. */
function groundColor(h, x, z, seed) {
  const rx = riverX(z);
  if (h < 9 && Math.abs(x - rx) < 8) return '#3f8ea6';
  if (h > WORLD.snowLine) return '#eef1f4';
  if (h > 190) return '#8d8578';
  if (h > 110) return '#7a7264';
  if (h > 45) return '#6d7f52';
  const patch = Math.sin(x * 0.11 + z * 0.043 + seed) > 0.2;
  return patch ? '#5f8148' : '#6b8a52';
}

/** Both airstrips: asphalt, centre dashes, edge lines and thresholds. */
function drawStrips(ctx, sortie, cam) {
  for (const strip of [WORLD.stripA, WORLD.stripB]) {
    for (let z = strip.z0; z < strip.z1; z += 30) {
      const z2 = Math.min(z + 30, strip.z1);
      const a = project(cam, { x: -strip.halfWidth, y: WORLD.stripAY + 0.15, z });
      const b = project(cam, { x: strip.halfWidth, y: WORLD.stripAY + 0.15, z });
      const c = project(cam, { x: strip.halfWidth, y: WORLD.stripAY + 0.15, z2 });
      const d = project(cam, { x: -strip.halfWidth, y: WORLD.stripAY + 0.15, z2 });
      if (!a || !b || !c || !d) continue;
      ctx.fillStyle = '#3c4148';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
      // Centre dash.
      if (Math.floor(z / 30) % 2 === 0) {
        const m1 = project(cam, { x: -0.7, y: WORLD.stripAY + 0.2, z: z + 4 });
        const m2 = project(cam, { x: 0.7, y: WORLD.stripAY + 0.2, z: z + 4 });
        const m3 = project(cam, { x: 0.7, y: WORLD.stripAY + 0.2, z: z + 16 });
        const m4 = project(cam, { x: -0.7, y: WORLD.stripAY + 0.2, z: z + 16 });
        if (m1 && m2 && m3 && m4) {
          ctx.fillStyle = '#f2f2e8';
          ctx.beginPath();
          ctx.moveTo(m1.x, m1.y);
          ctx.lineTo(m2.x, m2.y);
          ctx.lineTo(m3.x, m3.y);
          ctx.lineTo(m4.x, m4.y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    // Threshold bar at the near end.
    const t1 = project(cam, { x: -strip.halfWidth, y: WORLD.stripAY + 0.2, z: strip.z0 + 2 });
    const t2 = project(cam, { x: strip.halfWidth, y: WORLD.stripAY + 0.2, z: strip.z0 + 2 });
    if (t1 && t2) {
      ctx.strokeStyle = '#f2f2e8';
      ctx.lineWidth = Math.max(2, 260 / t1.depth);
      ctx.beginPath();
      ctx.moveTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.stroke();
    }
  }
}

/** Glowing rings: the next one burns orange, done ones fade green. */
function drawRings(ctx, sortie, cam) {
  for (const ring of sortie.world.rings) {
    const s = project(cam, ring);
    if (!s || s.depth < 4) continue;
    const r = (ring.radius / s.depth) * FOCAL;
    if (r < 2) continue;
    const isNext = nextRing(sortie) === ring;
    ctx.lineWidth = Math.max(2, r * 0.12);
    if (ring.passed) {
      ctx.strokeStyle = 'rgba(90, 200, 120, 0.75)';
    } else if (isNext) {
      ctx.strokeStyle = 'rgba(255, 122, 26, 0.95)';
      ctx.shadowColor = '#ff7a1a';
      ctx.shadowBlur = 18;
    } else {
      ctx.strokeStyle = 'rgba(255, 190, 120, 0.55)';
    }
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (isNext) {
      ctx.fillStyle = 'rgba(255, 122, 26, 0.9)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(2.5, r * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** The bush plane, drawn from behind and above, banked with its roll. */
function drawPlane(ctx, sortie, cam) {
  const plane = sortie.plane;
  const s = project(cam, { x: plane.x, y: plane.y + 0.5, z: plane.z });
  if (!s) return;
  const scale = clamp(340 / Math.max(s.depth, 1), 0.4, 1.6);
  ctx.save();
  ctx.translate(s.x, s.y + 26 * scale);
  ctx.rotate(-plane.bank * 0.9);
  ctx.scale(scale, scale);
  const orange = '#e8641f';
  const cream = '#f6ead2';
  // Propeller blur, seen edge-on from behind as a faint disc above the tail.
  ctx.fillStyle = 'rgba(40, 40, 40, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, -118, 46, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  // Main wings.
  ctx.fillStyle = orange;
  roundRect(ctx, -118, -58, 236, 26, 12);
  ctx.fill();
  ctx.fillStyle = cream;
  roundRect(ctx, -118, -58, 236, 9, 8);
  ctx.fill();
  // Wing struts.
  ctx.strokeStyle = '#7a3c14';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-58, -34);
  ctx.lineTo(-30, 6);
  ctx.moveTo(58, -34);
  ctx.lineTo(30, 6);
  ctx.stroke();
  // Tailplane.
  ctx.fillStyle = orange;
  roundRect(ctx, -52, 42, 104, 16, 8);
  ctx.fill();
  // Vertical fin.
  ctx.fillStyle = orange;
  ctx.beginPath();
  ctx.moveTo(-14, 52);
  ctx.lineTo(-18, -6);
  ctx.lineTo(16, -6);
  ctx.lineTo(14, 52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.moveTo(-15, 20);
  ctx.lineTo(-17, -2);
  ctx.lineTo(15, -2);
  ctx.lineTo(13, 20);
  ctx.closePath();
  ctx.fill();
  // Fuselage, seen from the rear: cream top, orange belly.
  ctx.fillStyle = cream;
  roundRect(ctx, -26, -46, 52, 92, 20);
  ctx.fill();
  ctx.fillStyle = orange;
  roundRect(ctx, -26, 4, 52, 42, 18);
  ctx.fill();
  // Rear windows and registration.
  ctx.fillStyle = '#2c3e50';
  roundRect(ctx, -18, -38, 14, 12, 4);
  ctx.fill();
  roundRect(ctx, 4, -38, 14, 12, 4);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AP-KC', 0, 34);
  // Floats.
  ctx.fillStyle = '#c8441e';
  roundRect(ctx, -34, 58, 22, 12, 6);
  ctx.fill();
  roundRect(ctx, 12, 58, 22, 12, 6);
  ctx.fill();
  ctx.fillStyle = '#8a2f12';
  ctx.fillRect(-34, 66, 22, 3);
  ctx.fillRect(12, 66, 22, 3);
  // Nav lights.
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(-118, -45, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#34c759';
  ctx.beginPath();
  ctx.arc(118, -45, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- HUD ----

/** All instruments, readouts and messages, drawn over the scene. */
function drawHud(ctx, sortie, ui) {
  const plane = sortie.plane;
  const W = VIEW.width;
  const H = VIEW.height;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Top bar.
  ctx.fillStyle = 'rgba(10, 22, 34, 0.72)';
  ctx.fillRect(0, 0, W, 54);
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(0, 54, W, 2);
  const alt = Math.max(0, Math.round(plane.y));
  const speedKmh = Math.round(plane.speed * 3.6);
  const headingDeg = Math.round(((plane.heading * 180) / Math.PI % 360 + 360) % 360);
  const vsi = Math.round(plane.speed * Math.sin(plane.pitch) * 10) / 10;
  const timeLeft = Math.max(0, Math.ceil(sortie.mission.timeLimit - plane.time));
  const items = [
    ['ALT', `${alt} m`],
    ['SPD', `${speedKmh} km/h`],
    ['HDG', `${String(headingDeg).padStart(3, '0')}°`],
    ['VSI', `${vsi >= 0 ? '+' : ''}${vsi} m/s`],
    ['FUEL', `${Math.round(plane.fuel)}%`],
    ['RINGS', `${plane.ringsHit}/${sortie.mission.rings}`],
    ['TIME', `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`],
    ['SCORE', `${plane.score}`],
  ];
  ctx.font = 'bold 20px monospace';
  let x = 18;
  for (const [label, value] of items) {
    ctx.fillStyle = '#9fb8cc';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(label, x, 16);
    ctx.fillStyle = label === 'FUEL' && plane.fuel < 20 ? '#ff5a4e' : '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(value, x, 42);
    x += ctx.measureText(value).width + 42;
  }

  // Compass strip.
  drawCompass(ctx, plane.heading);

  // Guidance: arrow and distance to the next objective.
  const guide = guidance(sortie);
  if (!sortie.over && ui.screen === 'fly') {
    const cx = W / 2;
    const cy = 88;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(clamp(guide.bearing, -1.2, 1.2));
    ctx.fillStyle = guide.isRing ? '#ff7a1a' : '#4fc3f7';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      guide.isRing ? `NEXT RING — ${Math.round(guide.distance)} m` : `FAR STRIP — ${Math.round(guide.distance)} m`,
      cx, cy + 30,
    );
    ctx.textAlign = 'left';
  }

  // Messages and warnings.
  if (sortie.message && plane.time < sortie.messageUntil) {
    ctx.fillStyle = 'rgba(10, 22, 34, 0.72)';
    const tw = ctx.measureText(sortie.message).width + 28;
    ctx.fillRect((W - tw) / 2, 132, tw, 34);
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sortie.message, W / 2, 155);
    ctx.textAlign = 'left';
  }
  if (plane.stalled && !sortie.over) {
    flashText(ctx, 'STALL — NOSE DOWN, POWER UP', W / 2, 196, '#ff5a4e', plane.time);
  } else if (plane.fuel < 20 && plane.fuel > 0 && !sortie.over) {
    flashText(ctx, 'LOW FUEL', W / 2, 196, '#ffb347', plane.time);
  }
  const ground = terrainHeight(plane.x, plane.z, sortie.seed);
  if (!plane.onGround && plane.y - ground < 18 && !sortie.over) {
    flashText(ctx, 'TERRAIN — PULL UP', W / 2, 224, '#ff5a4e', plane.time);
  }
  if (sortie.ringFlashUntil > plane.time) {
    ctx.fillStyle = 'rgba(255, 122, 26, 0.25)';
    ctx.fillRect(0, 0, W, H);
  }

  // Throttle and fuel gauges, bottom left.
  drawGauge(ctx, 24, H - 150, 18, 120, plane.throttle, '#4fc3f7', 'THR');
  drawGauge(ctx, 52, H - 150, 18, 120, plane.fuel / 100, plane.fuel < 20 ? '#ff5a4e' : '#7ed957', 'FUEL');

  // Attitude indicator, bottom centre.
  drawAttitude(ctx, W / 2, H - 78, 58, plane);

  // Bottom-right hint.
  ctx.fillStyle = 'rgba(10, 22, 34, 0.6)';
  ctx.fillRect(W - 330, H - 34, 330, 34);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '13px sans-serif';
  ctx.fillText('Arrows fly · W/S throttle · R restart · P pause · M mute', W - 320, H - 12);

  // Screen overlays.
  if (ui.screen === 'title') drawTitle(ctx, ui);
  if (ui.screen === 'paused') drawPaused(ctx);
  if (ui.screen === 'over') drawEnd(ctx, sortie, ui);
}

function drawCompass(ctx, heading) {
  const W = VIEW.width;
  const cx = W / 2;
  const y = 76;
  ctx.fillStyle = 'rgba(10, 22, 34, 0.55)';
  ctx.fillRect(cx - 190, 60, 380, 26);
  const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  for (let deg = -90; deg <= 450; deg += 15) {
    let rel = deg - (heading * 180) / Math.PI;
    while (rel > 180) rel -= 360;
    while (rel < -180) rel += 360;
    const x = cx + rel * 2.1;
    if (x < cx - 190 || x > cx + 190) continue;
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? '#ffffff' : '#9fb8cc';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y + (major ? 2 : 7));
    ctx.stroke();
    if (major) {
      const norm = ((deg % 360) + 360) % 360;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(labels[norm] ?? String(norm), x, y - 2);
    }
  }
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(cx, 60);
  ctx.lineTo(cx - 6, 52);
  ctx.lineTo(cx + 6, 52);
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = 'left';
}

function drawGauge(ctx, x, y, w, h, fraction, color, label) {
  ctx.fillStyle = 'rgba(10, 22, 34, 0.6)';
  ctx.fillRect(x - 4, y - 18, w + 8, h + 36);
  ctx.fillStyle = '#22303e';
  ctx.fillRect(x, y, w, h);
  const fillH = clamp(fraction, 0, 1) * h;
  ctx.fillStyle = color;
  ctx.fillRect(x, y + h - fillH, w, fillH);
  ctx.strokeStyle = '#9fb8cc';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h + 15);
  ctx.textAlign = 'left';
}

/** Artificial horizon: the disc banks and pitches with the plane. */
function drawAttitude(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const pitchPx = clamp(plane.pitch, -0.5, 0.5) * r * 1.6;
  ctx.fillStyle = '#5b9bd5';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(cx - 16, cy - 2, 12, 4);
  ctx.fillRect(cx + 4, cy - 2, 12, 4);
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
}

function flashText(ctx, text, x, y, color, time) {
  if (Math.floor(time * 3) % 2 === 0) return;
  ctx.fillStyle = color;
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

/** Title screen: name, three mission cards, controls. */
function drawTitle(ctx, ui) {
  const W = VIEW.width;
  const H = VIEW.height;
  ctx.fillStyle = 'rgba(8, 18, 30, 0.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KARAKORAM COURIER', W / 2, 150);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('A bush-plane sortie through the high valleys — rings, fuel and one far strip', W / 2, 186);
  ctx.textAlign = 'left';
  ui.cards = [];
  const cardW = 330;
  const gap = 28;
  const total = cardW * 3 + gap * 2;
  let x = (W - total) / 2;
  const y = 250;
  const h = 210;
  ui.missions.forEach((mission, i) => {
    const hover = ui.mouse.x >= x && ui.mouse.x <= x + cardW && ui.mouse.y >= y && ui.mouse.y <= y + h;
    const selected = ui.selectedMission === i;
    ctx.fillStyle = selected ? 'rgba(255, 179, 71, 0.92)' : hover ? 'rgba(30, 48, 66, 0.92)' : 'rgba(12, 26, 40, 0.88)';
    ctx.fillRect(x, y, cardW, h);
    ctx.strokeStyle = selected ? '#ffd166' : '#4a6a86';
    ctx.lineWidth = selected ? 3 : 2;
    ctx.strokeRect(x, y, cardW, h);
    ctx.fillStyle = selected ? '#1a2c3e' : '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${i + 1} · ${mission.name}`, x + cardW / 2, y + 44);
    ctx.fillStyle = selected ? '#1a2c3e' : '#ffd166';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(mission.tag, x + cardW / 2, y + 74);
    ctx.fillStyle = selected ? '#24384c' : '#cfe0ee';
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'left';
    wrapText(ctx, mission.blurb, x + 18, y + 104, cardW - 36, 21);
    ctx.textAlign = 'left';
    ui.cards.push({ x, y, w: cardW, h, index: i });
    x += cardW + gap;
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CLICK A MISSION, OR PRESS 1 / 2 / 3, THEN ENTER', W / 2, 510);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '16px sans-serif';
  ctx.fillText('↑ climb · ↓ descend · ← → bank and turn · W / S throttle · R restart · P pause', W / 2, 546);
  ctx.fillText('Fly through every ring in order, watch the fuel, and land gently on the far strip.', W / 2, 574);
  ctx.textAlign = 'left';
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8, 18, 30, 0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#cfe0ee';
  ctx.fillText('Press P to keep flying · R to restart the sortie', VIEW.width / 2, VIEW.height / 2 + 36);
  ctx.textAlign = 'left';
}

/** End-of-sortie panel: result, score and what to do next. */
function drawEnd(ctx, sortie, ui) {
  const W = VIEW.width;
  const plane = sortie.plane;
  ctx.fillStyle = 'rgba(8, 18, 30, 0.55)';
  ctx.fillRect(0, 0, W, VIEW.height);
  const pw = 560;
  const ph = 330;
  const px = (W - pw) / 2;
  const py = 170;
  ctx.fillStyle = 'rgba(12, 26, 40, 0.94)';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = sortie.result === 'landed' ? '#7ed957' : '#ff5a4e';
  ctx.lineWidth = 3;
  ctx.strokeRect(px, py, pw, ph);
  const title = sortie.result === 'landed'
    ? 'SORTIE COMPLETE'
    : sortie.result === 'time-up'
      ? 'OUT OF TIME'
      : `CRASHED — ${plane.crashReason}`;
  ctx.fillStyle = sortie.result === 'landed' ? '#7ed957' : '#ff5a4e';
  ctx.font = title.length > 26 ? 'bold 25px sans-serif' : 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, W / 2, py + 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px sans-serif';
  const lines = [
    `Mission: ${sortie.mission.name} — ${plane.ringsHit}/${sortie.mission.rings} rings`,
    `Score: ${plane.score}`,
    `Time: ${Math.floor(plane.time / 60)}:${String(Math.floor(plane.time % 60)).padStart(2, '0')} · Fuel left: ${Math.round(plane.fuel)}%`,
  ];
  if (plane.landed) lines.push(`Landing: ${plane.landingQuality}`);
  let ly = py + 102;
  for (const line of lines) {
    ctx.fillText(line, W / 2, ly);
    ly += 34;
  }
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText('Press R to fly again · 1 / 2 / 3 to pick another mission', W / 2, py + ph - 28);
  ctx.textAlign = 'left';
}
