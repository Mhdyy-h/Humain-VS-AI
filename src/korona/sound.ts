// Les sons de KORONA : une harpe et des tambours en la dorien. Plus la fin approche, plus ça bat.
import { ctx, hz, kick, master, music, noiseHit, pad, pump, type Theme, voice } from '../shared/audio.ts';

const CHORDS = [
  [57, 60, 64, 67], // la mineur
  [62, 66, 69, 72], // ré majeur, la couleur dorienne
  [55, 59, 62, 67], // sol
  [52, 55, 59, 64], // mi mineur
];
const ROOTS = [45, 38, 43, 40];

/** Corde de harpe : attaque nette, longue résonance douce. */
function harp(midi: number, t: number, vol: number, len: number, out: AudioNode) {
  voice('triangle', hz(midi), t, len, vol, out, 2600);
  voice('sine', hz(midi + 12), t, len * 0.5, vol * 0.35, out);
}
function drum(t: number, freq: number, vol: number) {
  voice('sine', freq, t, 0.28, vol, music).frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.18);
}
const chord = (notes: number[], gap: number, vol: number, len: number) =>
  notes.forEach((n, i) => harp(n, ctx.currentTime + i * gap, vol, len, master));

export const sfx = {
  pick: () => harp(76, ctx.currentTime, 0.16, 0.2, master),
  send: (troops: number) => {
    const t = ctx.currentTime;
    for (let i = 0; i < Math.min(5, 2 + Math.floor(troops / 6)); i++) harp([69, 72, 74, 76, 79][i], t + i * 0.045, 0.2, 0.25, master);
  },
  no: () => voice('triangle', 130, ctx.currentTime, 0.14, 0.4, master),
  fight: () => {
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) noiseHit('bandpass', 1500 + i * 500, t + i * 0.04, 0.4, 0.06, master);
  },
  take: () => chord([69, 73, 76, 81], 0.06, 0.28, 0.6),
  lose: () => chord([64, 60, 57], 0.09, 0.26, 0.5),
  win: () => chord([57, 64, 69, 73, 76, 81, 85], 0.1, 0.3, 1.4),
};

export const theme: Theme = (t, bar, s, tier) => {
  const c = bar % 4;
  if (s === 0) {
    for (const m of CHORDS[c].slice(0, 3)) pad(hz(m), t, 0.026);
    kick(t, 0.36);
  }
  if (s === 0 || s === 10) voice('triangle', hz(ROOTS[c]), t, 0.6, 0.3, pump, 600);
  if (s % 4 === 2 || (tier >= 2 && s % 2 === 0)) harp(CHORDS[c][(s / 2 + bar) % 4] + 12, t, 0.075, 0.4, pump);
  if (tier >= 1 && [6, 8, 14].includes(s)) drum(t, s === 8 ? 120 : 165, 0.26);
  if (tier >= 2 && s % 4 === 3) drum(t, 210, 0.14);
  if (tier >= 3) {
    if (s % 4 === 0 && s) kick(t, 0.3);
    if (s % 2 === 1) noiseHit('highpass', 7000, t, 0.05, 0.03, music);
  }
};
