// Le synthétiseur commun à tous les jeux. Tout est généré par code : effets avec ZzFX,
// musique avec Web Audio. Chaque jeu a ses notes et ses rythmes dans son sound.ts.
import { ZZFX, zzfx } from 'zzfx';

export const ctx = ZZFX.audioContext;
const FX_VOLUME = 0.5;
const MUSIC_VOLUME = 0.75; // sous les effets : c'est le joueur qui tient la mélodie

export const master = ctx.createGain();
const limiter = ctx.createDynamicsCompressor();
export const music = ctx.createGain();
export const pump = ctx.createGain(); // la nappe « respire » sous la grosse caisse
master.connect(limiter).connect(ctx.destination);
music.connect(master);
pump.connect(music);

const noise = ctx.createBuffer(1, ctx.sampleRate / 10, ctx.sampleRate);
noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function unlock() {
  if (ctx.state !== 'running') void ctx.resume();
}

/** Page cachée : plus aucun son, jusqu'au prochain appui. */
export const hush = () => void ctx.suspend();

export function setMuted(muted: boolean) {
  ZZFX.volume = muted ? 0 : FX_VOLUME;
  master.gain.value = muted ? 0 : 1;
}

// Choc sourd, puis trois notes qui retombent sur la tonique. Le choc a trois couches :
// les haut-parleurs de téléphone ne rendent pas le grave, il faut aussi du médium.
export function sfxDeath() {
  const t = ctx.currentTime;
  voice('sine', 170, t, 0.5, 0.7, master).frequency.exponentialRampToValueAtTime(40, t + 0.25);
  voice('triangle', 330, t, 0.16, 0.35, master).frequency.exponentialRampToValueAtTime(90, t + 0.12);
  noiseHit('lowpass', 700, t, 0.5, 0.09, master);
  [64, 60, 57].forEach((m, i) => voice('triangle', hz(m), t + 0.12 + i * 0.12, 0.28 + i * 0.16, 0.28, master, 1400));
}

export const sfxTier = () => zzfx(0.8, 0, 440, 0.02, 0.18, 0.4, 1, 1, 0, 0, 220, 0.08, 0, 0, 0, 0, 0.1, 0.7);
export const sfxComboLost = () => zzfx(0.4, 0, 220, 0.01, 0.04, 0.15, 1, 1, -3);

// --- Musique : une double croche = 8 pas de simulation ---

export const STEP = 8 / 60;
let origin = 0; // heure audio du pas 0

/** Ce que joue un jeu à chaque double croche. t : heure audio ; bar : mesure ; s : 0 à 15 ; tier : palier. */
export type Theme = (t: number, bar: number, s: number, tier: number) => void;

/** Programme la double croche n une fraction de seconde à l'avance, calée sur la simulation. */
export function musicStep(n: number, tier: number, theme: Theme) {
  if (ctx.state !== 'running') return; // sinon les notes s'empilent et partent toutes d'un coup
  let t = origin + n * STEP;
  if (t < ctx.currentTime || t > ctx.currentTime + 0.35) {
    t = ctx.currentTime + STEP;
    origin = t - n * STEP;
  }
  theme(t, Math.floor(n / 16), n % 16, tier);
}

export function kick(t: number, vol = 0.55) {
  voice('sine', 130, t, 0.22, vol, music).frequency.exponentialRampToValueAtTime(42, t + 0.09);
  pump.gain.setValueAtTime(0.35, t);
  pump.gain.linearRampToValueAtTime(1, t + 0.28);
}

export function musicStart() {
  origin = ctx.currentTime;
  music.gain.cancelScheduledValues(ctx.currentTime);
  music.gain.setTargetAtTime(MUSIC_VOLUME, ctx.currentTime, 0.02);
}

export function musicStop() {
  music.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
}

export function voice(type: OscillatorType, freq: number, t: number, len: number, vol: number, out: AudioNode, cutoff?: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  let tail: AudioNode = osc;
  if (cutoff) {
    const lp = ctx.createBiquadFilter();
    lp.frequency.value = cutoff;
    tail = osc.connect(lp);
  }
  tail.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + len);
  return osc;
}

export function pad(freq: number, t: number, vol = 0.045) {
  const len = 16 * STEP;
  const lp = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  lp.frequency.value = 900;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.2);
  gain.gain.linearRampToValueAtTime(0, t + len);
  lp.connect(gain).connect(pump);
  for (const detune of [-8, 8]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    osc.detune.value = detune;
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + len);
  }
}

export function noiseHit(type: BiquadFilterType, cutoff: number, t: number, vol: number, len: number, out: AudioNode) {
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  src.buffer = noise; // dure 0,1 s : len ne doit pas dépasser
  filter.type = type;
  filter.frequency.value = cutoff;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(filter).connect(gain).connect(out);
  src.start(t);
  src.stop(t + len);
}
