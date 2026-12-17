// Simulation déterministe de LIANA : 60 pas par seconde, aucun affichage.
// Uniquement + - * / et Math.sqrt, que JavaScript et Python calculent à l'identique.
//
// Unités : le mètre et le pas (1/60 s). y monte ; l'eau est à y = 0.
// Maintenir accroche la prochaine fleur devant soi ; relâcher lance dans la tangente.
import { mulberry32 } from '../shared/rng.ts';

export const TIERS = [10, 25, 50] as const; // en lianes passées
export const REACH = 5.2; // distance maximale pour s'accrocher
export const FIRM = 150; // pas avant qu'une liane casse (2,5 s)
export const FRAGILE = 45; // pas avant qu'une liane fragile casse (0,75 s)
export const PLANT = 0.55; // rayon de la tête d'une plante carnivore

const GRAVITY = 0.0042;
const REEL = 0.012; // la liane se raccourcit un peu : le balancement prend de l'élan
const SHORTEST = 2.2;
const PUSH = 0.0012; // élan donné en se balançant vers l'avant
const START_SPEED = 0.14; // vitesse maximale au départ (8,4 m/s), puis un peu plus à chaque liane
const TOP_SPEED = 0.2;
const CATCH = 0.85; // rayon pour attraper une luciole
const AHEAD = 30; // mètres créés d'avance

export interface Anchor {
  x: number;
  y: number;
  fragile: boolean;
  used: boolean;
  passed: boolean;
}
export interface Plant {
  x: number;
  h: number; // hauteur de la tête
}
export interface Firefly {
  x: number;
  y: number;
  state: 'free' | 'taken' | 'missed';
}

export type SimEvent =
  | { type: 'grab'; anchor: Anchor }
  | { type: 'release' }
  | { type: 'snap' }
  | { type: 'firefly'; firefly: Firefly }
  | { type: 'comboLost' }
  | { type: 'pass'; points: number; flown: boolean; anchor: Anchor }
  | { type: 'tier' }
  | { type: 'death'; by: 'water' | 'plant' };

const tierOf = (n: number) => TIERS.filter((t) => n >= t).length;

export class Sim {
  tick = 0;
  x = 0;
  y = 6;
  vx = 0.11;
  vy = 0.06;
  held: Anchor | null = null; // fleur à laquelle on est accroché
  length = 0; // longueur de la liane
  hang = 0; // pas passés accroché à cette liane
  score = 0;
  chain = 0;
  passed = 0;
  alive = true;
  anchors: Anchor[] = []; // triées par x, comme le reste
  plants: Plant[] = [];
  fireflies: Firefly[] = [];

  private rng: () => number;
  private spawned = 0;
  private lastX = -1.5;
  private lastY = 8;
  private locked = false; // après une cassure, il faut relâcher avant de s'accrocher de nouveau

  constructor(seed: number) {
    this.rng = mulberry32(seed);
    this.spawnDue();
  }

  get tier() {
    return tierOf(this.passed);
  }

  get combo() {
    return this.chain >= 8 ? 3 : this.chain >= 3 ? 2 : 1;
  }

  /** La fleur qu'on attraperait en maintenant : la première devant soi. */
  get target(): Anchor | undefined {
    return this.anchors.find((a) => a.x > this.x);
  }

  step(hold: boolean): SimEvent[] {
    const events: SimEvent[] = [];
    if (!this.alive) return events;
    this.tick++;

    if (!hold) {
      this.locked = false;
      if (this.held) {
        this.held = null;
        events.push({ type: 'release' });
      }
    } else if (!this.held && !this.locked) {
      const a = this.target;
      if (a) {
        const dx = this.x - a.x;
        const dy = this.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= REACH) {
          this.held = a;
          this.length = d;
          this.hang = 0;
          a.used = true;
          events.push({ type: 'grab', anchor: a });
        }
      }
    }

    this.vy -= GRAVITY;
    let nx = this.x + this.vx;
    let ny = this.y + this.vy;
    if (this.held) {
      const a = this.held;
      this.hang++;
      if (this.length > SHORTEST) this.length -= REEL;
      if (this.vx > 0) {
        const v = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        nx += (this.vx / v) * PUSH;
        ny += (this.vy / v) * PUSH;
      }
      const dx = nx - a.x;
      const dy = ny - a.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > this.length) {
        nx = a.x + (dx * this.length) / d;
        ny = a.y + (dy * this.length) / d;
      }
      this.vx = nx - this.x;
      this.vy = ny - this.y;
      if (this.hang >= (a.fragile ? FRAGILE : FIRM)) {
        this.held = null;
        this.locked = true;
        events.push({ type: 'snap' });
      }
    }
    const v = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    const top = Math.min(TOP_SPEED, START_SPEED + 0.0005 * this.passed);
    if (v > top) {
      this.vx = (this.vx * top) / v;
      this.vy = (this.vy * top) / v;
    }
    this.x = nx;
    this.y = ny;
    this.spawnDue();

    for (const f of this.fireflies) {
      if (f.state !== 'free') continue;
      const dx = f.x - this.x;
      const dy = f.y - this.y;
      if (dx * dx + dy * dy < CATCH * CATCH) {
        f.state = 'taken';
        this.chain++;
        events.push({ type: 'firefly', firefly: f });
      } else if (dx < -1) {
        f.state = 'missed';
        if (this.combo > 1) events.push({ type: 'comboLost' });
        this.chain = 0;
      }
    }

    let by: 'water' | 'plant' | null = this.y <= 0.3 ? 'water' : null;
    for (const p of this.plants) {
      const dx = p.x - this.x;
      const dy = this.y > p.h ? p.h - this.y : 0; // sous la tête, la tige est tout aussi mortelle
      if (dx * dx + dy * dy < PLANT * PLANT) by = 'plant';
    }
    if (by) {
      this.alive = false;
      events.push({ type: 'death', by });
      return events;
    }

    for (const a of this.anchors) {
      if (a.passed || this.x <= a.x) continue;
      a.passed = true;
      const before = this.tier;
      this.passed++;
      const flown = !a.used; // passée sans s'y accrocher : points doublés
      const points = (flown ? 2 : 1) * this.combo;
      this.score += points;
      events.push({ type: 'pass', points, flown, anchor: a });
      if (this.tier > before) events.push({ type: 'tier' });
    }

    const gone = this.x - 12;
    if (this.anchors[0].x < gone) this.anchors.shift();
    if (this.plants.length && this.plants[0].x < gone) this.plants.shift();
    if (this.fireflies.length && this.fireflies[0].x < gone) this.fireflies.shift();
    return events;
  }

  private spawnDue() {
    while (this.lastX - this.x < AHEAD) this.spawn();
  }

  private spawn() {
    const n = this.spawned++;
    const tier = tierOf(n);
    const [a, b, c, d, e, f] = [this.rng(), this.rng(), this.rng(), this.rng(), this.rng(), this.rng()];

    const gap = n === 0 ? 5 : tier === 3 ? 5.5 + 2 * a : 4.5 + 1.5 * a;
    const x = this.lastX + gap;
    const y = n === 0 ? 8 : Math.max(6.8, Math.min(9.2, this.lastY + (b - 0.5) * (tier >= 1 ? 2.4 : 1.2)));
    const fragile = tier >= 2 && (n === TIERS[1] || c < 0.3);

    const middle = this.lastX + gap / 2;
    if (n > 0 && d < 0.75) {
      this.fireflies.push({ x: middle, y: 4.2 + 2.6 * e, state: 'free' });
    }
    if (n === TIERS[0] || (tier >= 1 && f < 0.35)) {
      this.plants.push({ x: middle, h: 1.2 + 1.4 * (f < 0.35 ? f / 0.35 : 0.5) });
    }
    this.anchors.push({ x, y, fragile, used: false, passed: false });
    this.lastX = x;
    this.lastY = y;
  }
}

/** Pilote simple pour l'écran titre : s'accroche en retombant, lâche dès qu'il remonte assez vite. */
export function autopilot(s: Sim): boolean {
  if (s.held) return !(s.x > s.held.x - 0.1 && s.vy > 0.054);
  const a = s.target;
  return !!a && s.vy < -0.026 && a.x - s.x < 3.36 && s.y < a.y - 0.88;
}
