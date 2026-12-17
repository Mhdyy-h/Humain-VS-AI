// Les sons de LIANA : marimba et tambours de bois, en ré mineur pentatonique.
import { ctx, hz, master, music, noiseHit, pad, pump, type Theme, voice } from '../shared/audio.ts';

const PENTATONIC = [62, 65, 67, 69, 72];
const scale = (degree: number) => PENTATONIC[degree % 5] + 12 * Math.floor(degree / 5);

/** Lame de marimba : la note, et son quatrième partiel très bref. */
function marimba(midi: number, t: number, vol: number, out: AudioNode, len = 0.32) {
  voice('sine', hz(midi), t, len, vol, out);
  voice('sine', hz(midi) * 4, t, 0.06, vol * 0.4, out);
}
function drum(t: number, freq: number, vol: number) {
  voice('sine', freq, t, 0.16, vol, music).frequency.exponentialRampToValueAtTime(freq * 0.6, t + 0.1);
}

export const sfx = {
  grab: (chain: number) => marimba(scale(Math.min(chain, 9)), ctx.currentTime, 0.4, master),
  release: () => {
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) noiseHit('bandpass', 900 + i * 500, t + i * 0.04, 0.12 - i * 0.03, 0.08, master);
  },
  snap: () => {
    const t = ctx.currentTime;
    noiseHit('bandpass', 1800, t, 0.6, 0.05, master);
    voice('triangle', 260, t, 0.14, 0.3, master).frequency.exponentialRampToValueAtTime(90, t + 0.1);
  },
  firefly: () => {
    const t = ctx.currentTime;
    marimba(86, t, 0.16, master, 0.2);
    marimba(93, t + 0.05, 0.16, master, 0.25);
  },
  flown: () => {
    const t = ctx.currentTime;
    [74, 77, 81].forEach((m, i) => marimba(m, t + i * 0.05, 0.22, master));
  },
  splash: () => {
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) noiseHit('lowpass', 2600 - i * 350, t + i * 0.06, 0.4 - i * 0.06, 0.1, master);
  },
};

const ROOTS = [38, 38, 41, 36]; // ré, ré, fa, do
const CHORDS = [[50, 57, 62], [50, 57, 65], [53, 57, 60], [48, 55, 64]];
const RIFF = [0, -1, 2, 3, -1, 2, -1, 4, 3, -1, 2, 0, -1, 1, 2, -1]; // -1 : silence

export const theme: Theme = (t, bar, s, tier) => {
  const c = bar % 4;
  if (s === 0) for (const m of CHORDS[c]) pad(hz(m), t, 0.03);
  if ([0, 7, 10].includes(s)) drum(t, 95, 0.55);
  if (s === 4 || s === 12) drum(t, 190, 0.25);
  if (tier >= 1 && [3, 6, 11, 14].includes(s)) drum(t, 290, 0.12);
  if ([0, 3, 8, 11].includes(s)) voice('triangle', hz(ROOTS[c]), t, 0.28, 0.34, pump, 500);
  if (RIFF[s] >= 0 && (tier >= 1 || bar % 2)) marimba(scale(RIFF[s] + (tier >= 3 ? 5 : 0)), t, 0.07, pump, 0.22);
  if (tier >= 2 || s % 2 === 0) noiseHit('highpass', 6000, t, s % 4 === 2 ? 0.06 : 0.025, 0.04, music);
  if (bar % 4 === 1 && (s === 5 || s === 6)) voice('sine', 4300, t, 0.07, 0.012, music); // grillon
};
