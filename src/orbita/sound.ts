// Les sons d'ORBITA : synthwave en la mineur, et un saut = une note.
import { zzfx } from 'zzfx';
import { hz, kick, music, noiseHit, pad, pump, type Theme, voice } from '../shared/audio.ts';

const PENTATONIC = [0, 3, 5, 7, 10]; // la mineur pentatonique : toujours juste sur la musique
const note = (degree: number) => 440 * 2 ** (Math.floor(degree / 5) + PENTATONIC[degree % 5] / 12);

export const sfx = {
  jump: (chain: number, lane: number) =>
    zzfx(1, 0, note(Math.min(chain, 7) + lane * 2), 0.004, 0.03, 0.2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.09, 0.6, 0.05),
  graze: () => zzfx(0.6, 0, 880, 0.01, 0.04, 0.22, 0, 1, 4, 0, 440, 0.05),
  dust: () => zzfx(0.45, 0, 1318.5, 0.002, 0.03, 0.16, 0, 1, 0, 0, 441.5, 0.04),
};

const CHORDS = [
  [57, 60, 64], // la mineur
  [53, 57, 60], // fa
  [55, 60, 64], // do
  [55, 59, 62], // sol
];
const ROOTS = [33, 29, 36, 31];

export const theme: Theme = (t, bar, s, tier) => {
  const c = bar % 4;
  if (s % 4 === 0) kick(t);
  if (s === 0) for (const m of CHORDS[c]) pad(hz(m), t);
  if (s % 2 === 0) voice('sawtooth', hz(ROOTS[c] + (s % 8 === 6 ? 12 : 0)), t, 0.2, 0.2, pump, 420);
  if (tier >= 1 && s % 4 === 2) noiseHit('highpass', 7000, t, 0.1, 0.05, music);
  if (tier >= 2 && s % 2 === 1) noiseHit('highpass', 7000, t, 0.04, 0.05, music);
  if (tier >= 1) voice('triangle', hz(CHORDS[c][(bar * 16 + s) % 3] + 12), t, 0.12, tier >= 3 ? 0.11 : 0.06, pump);
};
