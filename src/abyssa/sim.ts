// ABYSSA : les règles, sans image ni son. Une décision par bulle lancée, pas de chronomètre.
// Le portage Python est ai/abyssa/sim.py : toute modification ici doit être refaite là-bas.
import { mulberry32 } from '../shared/rng.ts';

export const COLS = 5;
export const ROWS = 5;
export const URCHIN = 0; // oursin : ne fusionne jamais, éclate quand une fusion a lieu à côté
export const WHALE = 10; // deux baleines réunies repartent au large
export const TIERS = [10, 25, 50];

const KINDS = [4, 5, 5, 6]; // créatures différentes dans la file, par palier
const URCHINS = [0, 0.12, 0.18, 0.22]; // part d'oursins, par palier

export type Cell = [col: number, row: number]; // row 0 : juste sous la surface
export interface Merge { into: Cell; level: number; cells: Cell[]; points: number }
/** Des fusions simultanées. La vague suivante vient de ce que celle-ci a déplacé. */
export interface Wave { merges: Merge[]; popped: Cell[]; points: number }

const tierOf = (n: number) => TIERS.filter((t) => n >= t).length;
const key = (c: number, r: number) => c * 8 + r;

export class Sim {
  /** Une colonne va de la surface vers le fond. Les bulles montent : il n'y a jamais de trou. */
  cols: number[][] = Array.from({ length: COLS }, () => []);
  /** La bulle à lancer, puis la suivante. Personne ne voit plus loin, l'IA non plus. */
  queue: number[] = [];
  score = 0;
  drops = 0;
  alive = true;
  #rng: () => number;
  #spawned = 0;

  constructor(seed: number) {
    this.#rng = mulberry32(seed);
    this.queue.push(this.#spawn(), this.#spawn());
  }

  get tier() {
    return tierOf(this.drops);
  }

  can(col: number) {
    return canLaunch(this.cols, col, this.queue[0]);
  }

  step(col: number): Wave[] {
    if (!this.alive || !this.can(col)) return [];
    const { cols, waves } = launch(this.cols, col, this.queue[0]);
    this.cols = cols;
    for (const w of waves) this.score += w.points;
    this.queue = [this.queue[1], this.#spawn()];
    this.drops++;
    this.alive = cols.some((_, c) => this.can(c));
    return waves;
  }

  /** Toujours deux tirages par bulle : la suite ne dépend que de la graine, jamais du joueur. */
  #spawn() {
    const n = this.#spawned++;
    const tier = tierOf(n);
    const a = this.#rng();
    const b = this.#rng();
    if (n === TIERS[0] || a < URCHINS[tier]) return URCHIN;
    return 1 + Math.floor(b * KINDS[tier]);
  }
}

/** Une colonne pleine accepte encore une bulle si elle fusionne aussitôt avec la dernière. */
export function canLaunch(cols: number[][], col: number, piece: number) {
  const c = cols[col];
  return c.length < ROWS || (piece !== URCHIN && c[ROWS - 1] === piece);
}

/** Lance une bulle dans une colonne et laisse les fusions s'enchaîner. Ne modifie pas `before`. */
export function launch(before: number[][], col: number, piece: number) {
  let cols = before.map((c) => [...c]);
  cols[col].push(piece);
  const waves: Wave[] = [];
  for (;;) {
    const wave = merge(cols, col, waves.length + 1);
    if (!wave) return { cols, waves };
    waves.push(wave);
    const gone = new Set(wave.popped.map(([c, r]) => key(c, r)));
    for (const { into, level, cells } of wave.merges) {
      for (const [c, r] of cells) gone.add(key(c, r));
      if (level <= WHALE) gone.delete(key(...into));
      cols[into[0]][into[1]] = level;
    }
    cols = cols.map((column, c) => column.filter((_, r) => !gone.has(key(c, r))));
  }
}

/** Tous les groupes de créatures pareilles qui se touchent. Chacun se réunit du côté de la colonne jouée. */
function merge(cols: number[][], home: number, chain: number): Wave | null {
  const merges: Merge[] = [];
  const seen = new Set<number>();
  const popped = new Map<number, Cell>();
  const far = ([c, r]: Cell) => key(Math.abs(c - home), r);
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < cols[c].length; r++) {
      const level = cols[c][r];
      if (level === URCHIN || seen.has(key(c, r))) continue;
      const cells: Cell[] = [[c, r]];
      const urchins: Cell[] = [];
      seen.add(key(c, r));
      for (const [x, y] of cells) { // la liste grandit pendant qu'on la parcourt
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          const other = cols[nx]?.[ny];
          if (other === URCHIN) urchins.push([nx, ny]);
          if (other !== level || seen.has(key(nx, ny))) continue;
          seen.add(key(nx, ny));
          cells.push([nx, ny]);
        }
      }
      if (cells.length < 2) continue;
      for (const u of urchins) popped.set(key(...u), u);
      const up = level + cells.length - 1; // trois d'un coup : deux niveaux gagnés
      merges.push({ into: cells.reduce((a, b) => (far(b) < far(a) ? b : a)), level: up, cells, points: up * chain });
    }
  }
  if (!merges.length) return null;
  return { merges, popped: [...popped.values()], points: merges.reduce((sum, m) => sum + m.points, popped.size * chain) };
}

/** Pilote simple : le coup qui laisse le moins de bulles, puis le plus de points. Sert à la démo et aux tests. */
export function autopilot(s: Sim) {
  let best = -1;
  let top = -Infinity;
  for (let c = 0; c < COLS; c++) {
    if (!s.can(c)) continue;
    const { cols, waves } = launch(s.cols, c, s.queue[0]);
    const heights = cols.map((x) => x.length);
    const value = waves.reduce((sum, w) => sum + w.points, 0) - 3 * heights.reduce((a, b) => a + b) - Math.max(...heights);
    if (value > top) [top, best] = [value, c];
  }
  return best;
}
