// Les sons de DERIVA : une synthwave en mi mineur, un moteur qui suit la vitesse
// et des pneus qui crient quand la voiture part de travers.
import { ctx, hz, kick, master, music, noiseHit, pad, pump, type Theme, voice } from '../shared/audio.ts';

const CHORDS = [
  [64, 67, 71], // mi mineur
  [60, 64, 67], // do
  [67, 71, 74], // sol
  [62, 66, 69], // ré
];
const ROOTS = [40, 36, 43, 38];
const MELODY = [0, 2, 4, 5, 7, 9, 11, 12]; // degrés ajoutés à chaque dérapage réussi de suite

// --- Moteur et pneus : deux sons continus, dont on règle la hauteur et le volume ---

let engine: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode; tires: GainNode; filter: BiquadFilterNode } | null = null;

function startEngine() {
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  sub.type = 'square';
  filter.type = 'lowpass';
  gain.gain.value = 0;
  osc.connect(filter);
  sub.connect(filter);
  filter.connect(gain).connect(master);

  const loop = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  loop.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
  const noise = ctx.createBufferSource();
  noise.buffer = loop;
  noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1500;
  band.Q.value = 3.5;
  const tires = ctx.createGain();
  tires.gain.value = 0;
  noise.connect(band).connect(tires).connect(master);
  for (const node of [osc, sub, noise]) node.start();
  return { osc, sub, gain, tires, filter };
}

/** À appeler à chaque image. speed et slip entre 0 et 1 ; on : la voiture roule. */
export function drive(speed: number, slip: number, turbo: boolean, on: boolean) {
  if (ctx.state !== 'running') return;
  engine ??= startEngine();
  const t = ctx.currentTime;
  const gear = (speed * 4) % 1; // quatre vitesses : le régime monte puis retombe
  const rpm = 48 + speed * 60 + gear * 34 + (turbo ? 30 : 0);
  engine.osc.frequency.setTargetAtTime(rpm, t, 0.04);
  engine.sub.frequency.setTargetAtTime(rpm / 2, t, 0.04);
  engine.filter.frequency.setTargetAtTime(260 + speed * 700 + (turbo ? 900 : 0), t, 0.05);
  engine.gain.gain.setTargetAtTime(on ? 0.022 + speed * 0.018 : 0, t, 0.06);
  engine.tires.gain.setTargetAtTime(on ? slip * 0.16 : 0, t, 0.04);
}

export const sfx = {
  bank: (chain: number, turbo: boolean) => {
    const t = ctx.currentTime;
    const n = 76 + MELODY[Math.min(chain - 1, 7)];
    voice('square', hz(n), t, 0.16, 0.24, master, 3000);
    voice('square', hz(n + 7), t + 0.07, 0.26, 0.24, master, 3000);
    if (!turbo) return;
    voice('sawtooth', 110, t, 0.55, 0.3, master, 1400).frequency.exponentialRampToValueAtTime(660, t + 0.4);
    noiseHit('bandpass', 1200, t, 0.35, 0.1, master);
  },
  hit: (force: number) => {
    const t = ctx.currentTime;
    const v = Math.min(1, 0.25 + force * 3);
    voice('triangle', 150, t, 0.22, 0.95 * v, master).frequency.exponentialRampToValueAtTime(45, t + 0.15);
    noiseHit('lowpass', 1800, t, 0.9 * v, 0.1, master);
  },
  splash: () => {
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) noiseHit('bandpass', 2600 - i * 700, t + i * 0.05, 0.5 - i * 0.12, 0.1, master);
  },
  beep: (last: boolean) => voice('square', last ? 1320 : 880, ctx.currentTime, last ? 0.3 : 0.09, 0.12, master, 3000),
};

export const theme: Theme = (t, bar, s, tier) => {
  const c = bar % 4;
  if (s % 4 === 0) kick(t, 0.42);
  if (s === 4 || s === 12) noiseHit('bandpass', 1900, t, 0.2, 0.09, music);
  if (s === 0) for (const m of CHORDS[c]) pad(hz(m - 12), t, 0.03);
  voice('sawtooth', hz(ROOTS[c] + (s % 4 === 3 ? 12 : 0)), t, 0.12, 0.17, pump, 520 + tier * 160); // basse en doubles croches
  if (tier >= 1 && s % 2 === 1) noiseHit('highpass', 8000, t, 0.05, 0.03, music);
  if (tier >= 2 && s % 2 === 0) voice('square', hz(CHORDS[c][(s / 2) % 3] + 12), t, 0.16, 0.035, pump, 2200);
  if (tier >= 3 && s % 4 === 2) voice('sawtooth', hz(CHORDS[c][(s >> 2) % 3] + 24), t, 0.2, 0.03, pump, 2600);
};
