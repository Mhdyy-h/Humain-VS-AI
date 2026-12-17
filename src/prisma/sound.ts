// Les sons de PRISMA : des cloches de verre en ré majeur. Chaque couleur tient une note
// de l'accord en cours, donc le joueur joue l'harmonie en recevant les rayons.
import { ctx, hz, kick, master, music, noiseHit, pad, pump, type Theme, voice } from '../shared/audio.ts';

const CHORDS = [
  [62, 66, 69], // ré
  [59, 62, 66], // si mineur
  [55, 59, 62], // sol
  [57, 61, 64], // la
];
const ROOTS = [38, 35, 31, 33];

/** Cloche : une note pure et un partiel aigu non harmonique, qui s'éteint plus vite. */
function bell(midi: number, t: number, vol: number, len: number, out: AudioNode) {
  voice('sine', hz(midi), t, len, vol, out);
  voice('sine', hz(midi) * 2.76, t, len * 0.35, vol * 0.4, out);
}

export const sfx = {
  turn: () => noiseHit('bandpass', 2600, ctx.currentTime, 0.16, 0.03, master),
  caught: (color: number, tick: number, just: boolean) => {
    const t = ctx.currentTime;
    const midi = CHORDS[Math.floor(tick / 128) % 4][color] + 12;
    bell(midi, t, 0.3, 0.7, master);
    if (just) bell(midi + 12, t + 0.05, 0.16, 0.5, master);
  },
  reveal: () => bell(93, ctx.currentTime, 0.05, 0.2, master),
  // Verre qui se fend : un claquement aigu, puis trois éclats qui descendent.
  crack: () => {
    const t = ctx.currentTime;
    noiseHit('highpass', 3500, t, 0.4, 0.09, master);
    noiseHit('lowpass', 900, t, 0.35, 0.08, master);
    [86, 79, 74].forEach((m, i) => bell(m, t + 0.03 + i * 0.05, 0.12, 0.25, master));
  },
};

export const theme: Theme = (t, bar, s, tier) => {
  const c = bar % 4;
  if (s % (tier >= 2 ? 4 : 8) === 0) kick(t, 0.45);
  if (s === 0) for (const m of CHORDS[c]) pad(hz(m), t, 0.03);
  if ([0, 6, 8, 14].includes(s)) voice('triangle', hz(ROOTS[c] + (s === 14 ? 12 : 0)), t, 0.3, 0.32, pump, 700);
  if (tier >= 1 && s % 2 === 0) bell(CHORDS[c][(s / 2) % 3] + (s % 8 === 6 ? 24 : 12), t, tier >= 3 ? 0.06 : 0.04, 0.3, pump);
  if (tier >= 2 && s % 4 === 2) noiseHit('highpass', 8000, t, 0.07, 0.04, music);
  if (tier >= 3 && s % 2 === 1) noiseHit('highpass', 9000, t, 0.035, 0.03, music);
};
