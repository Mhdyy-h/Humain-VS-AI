// Simulation déterministe de PRISMA : 60 pas par seconde, aucun affichage.
// Tout est en nombres entiers, donc facile à reproduire à l'identique en Python.
//
// Le prisme est un hexagone : 3 couleurs, chacune sur deux faces opposées. Un rayon
// arrive d'une des 6 directions et doit toucher une face de sa couleur. Comme il n'y a
// que 3 orientations différentes, un seul quart de tour suffit toujours : tout est dans
// le choix « gauche, droite ou rien », et dans le moment.
//
// Comme dans ORBITA, le niveau ne dépend jamais de ce que fait le joueur.
import { mulberry32 } from '../shared/rng.ts';

export const BEAT = 32; // 1 temps, soit 112,5 BPM
export const TIERS = [10, 25, 50] as const; // en rayons arrivés
export const LIVES = 3; // la troisième fissure fait exploser le prisme
export const TURN = 6; // pas pour tourner d'une face (0,1 s)

/** Pas avant l'arrivée où un caméléon montre sa vraie couleur. L'IA ne voit jamais plus loin. */
export const REVEAL = 60;

const SPAWN = 4 * BEAT;
const JUST = 10; // tourner dans les 10 derniers pas : « Pile ! », points doublés

export interface Beam {
  dir: number; // 0 = en haut, puis dans le sens des aiguilles
  color: number; // couleur à l'arrivée
  from: number; // couleur au départ : différente seulement pour un caméléon
  at: number; // pas d'arrivée
  lead: number; // durée du trajet visible, de plus en plus courte
  state: 'flying' | 'caught' | 'missed';
}

export type SimEvent =
  | { type: 'turn'; side: number }
  | { type: 'caught'; beam: Beam; points: number; just: boolean }
  | { type: 'missed'; beam: Beam }
  | { type: 'tier' }
  | { type: 'death' };

const tierOf = (n: number) => TIERS.filter((t) => n >= t).length;
const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Sim {
  tick = 0;
  rot = 0; // orientation visée, en faces ; augmente vers la droite
  rot6 = 0; // orientation réelle, en sixièmes de face
  facing = 0; // orientation qui compte : la face la plus proche
  turnedAt = -999; // pas où `facing` a changé pour la dernière fois
  score = 0;
  chain = 0;
  passed = 0;
  cracks = 0;
  alive = true;
  beams: Beam[] = []; // triés par `at`

  private rng: () => number;
  private spawned = 0;
  private introduced = 0;
  private lastAt = 3 * BEAT;
  private need = 0; // orientation (0 à 2) que demande le dernier rayon créé

  constructor(seed: number) {
    this.rng = mulberry32(seed);
    this.spawnDue();
  }

  get tier() {
    return tierOf(this.passed);
  }

  get combo() {
    return this.chain >= 20 ? 3 : this.chain >= 8 ? 2 : 1;
  }

  /** Couleur de la face tournée vers `dir`. */
  colorAt(dir: number, rot = this.facing) {
    return mod(dir - rot, 3);
  }

  /** side : -1 à gauche, 1 à droite, 0 rien. */
  step(side: number): SimEvent[] {
    const events: SimEvent[] = [];
    if (!this.alive) return events;

    this.tick++;
    if (side) {
      this.rot += side;
      events.push({ type: 'turn', side });
    }
    this.rot6 += Math.sign(this.rot * TURN - this.rot6);
    const facing = Math.floor((this.rot6 + TURN / 2) / TURN);
    if (facing !== this.facing) {
      this.facing = facing;
      this.turnedAt = this.tick;
    }
    this.spawnDue();

    for (const b of this.beams) {
      if (b.at !== this.tick) continue;
      const before = this.tier;
      this.passed++;
      if (this.colorAt(b.dir) === b.color) {
        b.state = 'caught';
        this.chain++;
        const just = this.tick - this.turnedAt <= JUST;
        const points = (just ? 2 : 1) * this.combo;
        this.score += points;
        events.push({ type: 'caught', beam: b, points, just });
      } else {
        b.state = 'missed';
        this.chain = 0;
        this.cracks++;
        events.push({ type: 'missed', beam: b });
        if (this.cracks >= LIVES) {
          this.alive = false;
          events.push({ type: 'death' });
          return events;
        }
      }
      if (this.tier > before) events.push({ type: 'tier' });
    }

    while (this.beams.length && this.beams[0].at < this.tick - BEAT) this.beams.shift();
    return events;
  }

  private spawnDue() {
    while (this.lastAt - this.tick <= SPAWN) this.spawn();
  }

  private spawn() {
    const tier = tierOf(this.spawned);
    const fresh = tier > this.introduced; // le premier rayon d'un palier présente la nouveauté
    this.introduced = tier;
    const [a, b, c, d, e, f] = [this.rng(), this.rng(), this.rng(), this.rng(), this.rng(), this.rng()];

    const gap =
      tier === 0 ? 2 * BEAT
      : tier === 1 ? (a < 0.4 ? 2 * BEAT : BEAT)
      : tier === 2 ? (a < 0.2 ? 2 * BEAT : BEAT)
      : a < 0.1 ? 2 * BEAT : a < 0.7 ? BEAT : BEAT / 2;

    // Trois fois sur quatre il faut tourner, autant à gauche qu'à droite.
    if (this.spawned === 0) this.need = b < 0.5 ? 1 : 2;
    else if (b >= 0.25) this.need = mod(this.need + (b < 0.625 ? 1 : 2), 3);

    const at = this.lastAt + gap;
    const lead = Math.max(72, SPAWN - 4 * Math.floor(this.spawned / 10));
    const dir = Math.floor(c * 6);
    const double = tier >= 1 && (tier === 1 && fresh ? true : d < 0.25);
    const chameleon = tier >= 2 && (tier === 2 && fresh ? true : e < 0.3);
    const dirs = double ? [dir, (dir + 1 + Math.floor(f * 5)) % 6] : [dir];
    for (const to of dirs) {
      const color = mod(to - this.need, 3); // les deux rayons d'un double demandent la même orientation
      const from = chameleon ? mod(color + (f < 0.5 ? 1 : 2), 3) : color;
      this.beams.push({ dir: to, color, from, at, lead, state: 'flying' });
      this.spawned++;
    }
    this.lastAt = at;
  }
}

/** Côté où tourner pour recevoir ce rayon depuis l'orientation `rot` : 0, 1 (droite) ou -1 (gauche). */
export function sideFor(b: Beam, rot: number): number {
  return [0, 1, -1][mod(b.dir - b.color - rot, 3)];
}

/** Pilote simple : démo de l'écran titre, et preuve dans les tests que tout niveau est faisable. */
export function autopilot(s: Sim): number {
  const next = s.beams.find((b) => b.at > s.tick);
  return next && next.at - s.tick < 22 && s.rot6 === s.rot * TURN ? sideFor(next, s.rot) : 0;
}
