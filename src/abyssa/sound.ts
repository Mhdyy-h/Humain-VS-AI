// Les sons d'ABYSSA : des gouttes et des bulles en mi bémol pentatonique. Chaque créature a sa note,
// et une réaction en chaîne monte la gamme : plus elle est longue, plus la mélodie grimpe.
import { ctx, hz, kick, master, noiseHit, pad, pump, STEP, type Theme, voice } from '../shared/audio.ts';

const CHORDS = [
  [51, 58, 62, 65], // mi bémol
  [48, 55, 58, 63], // do mineur
  [56, 60, 63, 67], // la bémol
  [53, 58, 60, 65], // si bémol suspendu
];
const ROOTS = [39, 36, 32, 34];
const SCALE = [0, 2, 4, 7, 9];
/** n-ième note de la gamme. */
const note = (n: number) => 63 + 12 * Math.floor(n / 5) + SCALE[n % 5];

/** Goutte : une note dont la hauteur saute vers le haut à l'attaque, comme une bulle qui crève. */
function drop(midi: number, t: number, vol: number, len: number, out: AudioNode) {
  voice('sine', hz(midi) * 0.72, t, len, vol, out).frequency.exponentialRampToValueAtTime(hz(midi), t + 0.035);
  voice('sine', hz(midi + 12), t + 0.02, len * 0.4, vol * 0.3, out);
}

export const sfx = {
  launch: () => voice('sine', 190, ctx.currentTime, 0.16, 0.55, master).frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.12),
  settle: () => voice('sine', 300, ctx.currentTime, 0.08, 0.35, master).frequency.exponentialRampToValueAtTime(190, ctx.currentTime + 0.06),
  full: () => voice('triangle', 140, ctx.currentTime, 0.14, 0.55, master),
  merge: (level: number, chain: number) => {
    const t = ctx.currentTime;
    const n = Math.min(18, Math.floor(level / 2) + (chain - 1) * 2);
    drop(note(n), t, 0.5, 0.55, master);
    if (chain > 1) drop(note(n + 2), t + 0.06, 0.28, 0.45, master);
    if (chain > 2) drop(note(n + 4), t + 0.12, 0.16, 0.5, master);
    if (level > 6) voice('sine', hz(note(n) - 24), t, 0.4, 0.4, master); // les grandes pèsent
  },
  urchin: () => {
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) noiseHit('highpass', 3000 + i * 900, t + i * 0.025, 0.35, 0.03, master);
  },
  // Nouvelle créature : trois gouttes qui montent. Pour les géants, un chant de baleine.
  discover: (level: number) => {
    const t = ctx.currentTime + 0.12;
    [0, 2, 4].forEach((k, i) => drop(note(5 + k), t + i * 0.09, 0.22, 0.6, master));
    if (level < 9) return;
    const song = voice('triangle', 150, t, 2.2, 0.4, master, 900);
    song.frequency.exponentialRampToValueAtTime(420, t + 0.7);
    song.frequency.exponentialRampToValueAtTime(230, t + 1.3);
    song.frequency.exponentialRampToValueAtTime(330, t + 2);
  },
};

export const theme: Theme = (t, bar, s, tier) => {
  const c = Math.floor(bar / 2) % 4; // un accord dure deux mesures : c'est le jeu le plus lent de tous
  const chord = CHORDS[c];
  if (s === 0 || (tier >= 1 && s === 8)) kick(t, 0.3);
  if (s === 0) for (const m of chord) pad(hz(m), t, 0.026);
  if (s === 0 || s === 10) voice('sine', hz(ROOTS[c] + 12), t, 0.9, 0.3, pump);
  if (s === 4 && bar % 4 === 3) for (let i = 0; i < 4; i++) voice('sine', hz(87), t + i * STEP * 3, 0.5, 0.05 / (i + 1), pump); // sonar et ses échos
  // Arpège de gouttes, de plus en plus serré
  const every = [4, 4, 2, 2][tier];
  if (s % every === 2 % every) drop(chord[(s / 2 + bar) % 4] + 12, t, 0.06, 0.35, pump);
  if (tier >= 3 && s % 4 === 3) noiseHit('highpass', 7000, t, 0.035, 0.04, pump);
};
