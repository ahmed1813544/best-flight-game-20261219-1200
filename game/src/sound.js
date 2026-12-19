// Karakoram Courier — a small engine hum, nothing more.
// One job: a WebAudio drone whose pitch follows the throttle, started only
// after the player first touches a key, so the page stays silent until then.

export function createSound() {
  return { ctx: null, osc: null, gain: null, muted: false, started: false };
}

/** Start the hum on the first user gesture; safe to call repeatedly. */
export function ensureSound(sound) {
  if (sound.started || sound.muted) return;
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 320;
    const gain = ctx.createGain();
    gain.gain.value = 0.0;
    osc.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    sound.ctx = ctx;
    sound.osc = osc;
    sound.gain = gain;
    sound.started = true;
  } catch {
    // No audio on this machine: the game plays on silently.
  }
}

/** Follow the throttle; silence the hum when the plane is parked. */
export function updateSound(sound, throttle, speed) {
  if (!sound.started || !sound.ctx) return;
  const target = sound.muted ? 0 : throttle * 0.05 + (speed > 1 ? 0.012 : 0);
  sound.gain.gain.setTargetAtTime(target, sound.ctx.currentTime, 0.1);
  sound.osc.frequency.setTargetAtTime(48 + throttle * 55, sound.ctx.currentTime, 0.15);
}

/** Toggle the hum off and on; returns the new muted state. */
export function toggleMute(sound) {
  sound.muted = !sound.muted;
  if (sound.muted && sound.gain) sound.gain.gain.setTargetAtTime(0, sound.ctx.currentTime, 0.05);
  return sound.muted;
}
