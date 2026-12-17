// Simulation déterministe d'ORBITA : 60 pas par seconde, aucun affichage.
// Uniquement + - * / et des entiers 32 bits (pas de sin/cos ni Math.random) :
// le portage Python pourra donner exactement les mêmes nombres.
//
// Règle à ne pas casser : le niveau (obstacles, vitesse, angle) ne dépend jamais
// de ce que fait le joueur. C'est ce qui permet à l'humain et à l'IA de jouer la
// même partie avec la même graine. Les paliers comptent donc les obstacles
// passés, pas le score.

import { mulberry32 } from '../shared/rng.ts';

export const BEAT = 32; // 1 temps = 32 pas, soit 112,5 BPM ; la double croche tombe sur 8 pas pile
export const ORBITS = [0.56, 0.86] as const; // rayons, intérieure puis extérieure
export const TIERS = [10, 25, 50] as const; // en obstacles passés

const LEAD = 4 * BEAT; // un obstacle apparaît 4 temps avant son arrivée
const JUMP = 1 / 8; // un saut dure 8 pas (0,13 s)
const BASE_SPEED = 0.0262; // radians par pas : un tour en 4 s
const HIT = 0.08; // distance de collision (comète + astéroïde), plus petite que le dessin
const GRAZE = 0.18; // en dessous : « Frôlé ! »
const PASS = 8; // pas après l'arrivée où l'obstacle est compté comme passé
const PULSAR_LAST_FLIP = 24; // le pulsar ne bouge plus dans les 0,4 s avant l'arrivée

export type Kind = 'rock' | 'counter' | 'gate' | 'pulsar';

export interface Obstacle {
  kind: Kind;
  lane: number; // orbite bloquée à l'arrivée
  at: number; // pas où la comète le croise, toujours sur un temps ou un demi-temps
  closing: number; // vitesse d'approche : 1 = immobile, plus = vient à contre-sens
  grazed: boolean;
  passed: boolean;
}

export interface Dust {
  lane: number;
  at: number;
  state: 'free' | 'taken' | 'missed';
}

export type SimEvent =
  | { type: 'jump' }
  | { type: 'pass'; points: number; grazed: boolean; obstacle: Obstacle }
  | { type: 'dust'; dust: Dust }
  | { type: 'comboLost' }
  | { type: 'tier' }
  | { type: 'death' };

const tierOf = (n: number) => TIERS.filter((t) => n >= t).length;

/** Orbite d'un obstacle au pas `tick` (seul le pulsar en change). */
export function laneAt(o: Obstacle, tick: number): number {
  if (o.kind !== 'pulsar') return o.lane;
  const flipsLeft = Math.max(0, Math.ceil((o.at - PULSAR_LAST_FLIP - tick) / BEAT));
  return flipsLeft % 2 ? 1 - o.lane : o.lane;
}

export class Sim {
  tick = 0;
  angle = 0;
  speed = BASE_SPEED;
  lane = 1; // orbite visée
  pos = 1; // position réelle entre les orbites : 0 = intérieure, 1 = extérieure
  score = 0;
  chain = 0; // poussières attrapées d'affilée
  passed = 0;
  alive = true;
  obstacles: Obstacle[] = []; // triés par `at`
  dust: Dust[] = [];

  private rng: () => number;
  private spawned = 0;
  private lastAt = 3 * BEAT;
  private lastLane = 0;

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

  get radius() {
    return ORBITS[0] + (ORBITS[1] - ORBITS[0]) * this.pos;
  }

  step(jump: boolean): SimEvent[] {
    const events: SimEvent[] = [];
    if (!this.alive) return events;

    this.tick++;
    if (jump) {
      this.lane = 1 - this.lane;
      events.push({ type: 'jump' });
    }
    this.pos += Math.max(-JUMP, Math.min(JUMP, this.lane - this.pos));

    // +3 % tous les 10 obstacles, plafonné à +45 %, lissé pour que rien ne saute à l'écran
    const target = BASE_SPEED * (1 + 0.03 * Math.min(15, Math.floor(this.passed / 10)));
    this.speed += (target - this.speed) * 0.02;
    this.angle += this.speed;
    this.spawnDue();

    const r = this.radius;

    for (const d of this.dust) {
      if (d.state !== 'free') continue;
      const dx = (d.at - this.tick) * this.speed * r;
      if (Math.abs(dx) < 0.07 && Math.abs(r - ORBITS[d.lane]) < 0.08) {
        d.state = 'taken';
        this.chain++;
        events.push({ type: 'dust', dust: d });
      } else if (this.tick > d.at + PASS) {
        d.state = 'missed';
        if (this.combo > 1) events.push({ type: 'comboLost' });
        this.chain = 0;
      }
    }

    for (const o of this.obstacles) {
      if (o.passed) continue;
      const dx = (o.at - this.tick) * this.speed * o.closing * r;
      const dy = r - ORBITS[laneAt(o, this.tick)];
      const dist2 = dx * dx + dy * dy;
      const hit =
        o.kind === 'gate'
          ? Math.abs(dx) < 0.05 && Math.abs(r - ORBITS[1 - o.lane]) > 0.08 // un mur : mortel même en plein saut
          : dist2 < HIT * HIT;
      if (hit) {
        this.alive = false;
        events.push({ type: 'death' });
        return events;
      }
      if (dist2 < GRAZE * GRAZE) o.grazed = true;
      if (this.tick >= o.at + PASS) {
        o.passed = true;
        const before = this.tier;
        this.passed++;
        const points = (o.grazed ? 2 : 1) * this.combo;
        this.score += points;
        events.push({ type: 'pass', points, grazed: o.grazed, obstacle: o });
        if (this.tier > before) events.push({ type: 'tier' });
      }
    }

    const gone = this.tick - 2 * BEAT;
    if (this.obstacles[0]?.at < gone) this.obstacles.shift();
    if (this.dust[0]?.at < gone) this.dust.shift();
    return events;
  }

  private spawnDue() {
    while (this.lastAt - this.tick <= LEAD) this.spawn();
  }

  private spawn() {
    const n = this.spawned++;
    const tier = tierOf(n);
    const [a, b, c, d, e] = [this.rng(), this.rng(), this.rng(), this.rng(), this.rng()];

    const beats =
      tier === 0 ? 2
      : tier === 1 ? (a < 0.4 ? 2 : 1)
      : tier === 2 ? (a < 0.2 ? 2 : 1)
      : a < 0.15 ? 2 : a < 0.75 ? 1 : 0.5;

    // Le premier obstacle de chaque palier présente la nouveauté.
    let kind: Kind = 'rock';
    if (n === TIERS[0] || (tier >= 1 && b < 0.3)) kind = 'counter';
    if (n === TIERS[1] || (tier >= 2 && b >= 0.3 && b < 0.55)) kind = 'gate';
    if (n === TIERS[2] || (tier >= 3 && b >= 0.55 && b < 0.75)) kind = 'pulsar';

    // Le premier est sur l'orbite de départ : il faut sauter. Ensuite on alterne plus souvent qu'on ne répète.
    const lane = n === 0 || c < 0.65 ? 1 - this.lastLane : this.lastLane;
    const gap = beats * BEAT;
    const at = this.lastAt + gap;

    if (n > 0 && gap >= BEAT && d < 0.75) {
      this.dust.push({ lane: e < 0.5 ? 0 : 1, at: at - gap / 2, state: 'free' });
    }
    this.obstacles.push({
      kind, lane, at,
      closing: kind === 'counter' ? 1.5 : 1,
      grazed: false,
      passed: false,
    });
    this.lastAt = at;
    this.lastLane = lane;
  }
}

/** Pilote simple : démo de l'écran titre, et preuve dans les tests que tout niveau est faisable. */
export function autopilot(s: Sim): boolean {
  const next = s.obstacles.find((o) => o.at + 2 >= s.tick);
  return !!next && next.at - s.tick < 30 && s.lane === next.lane;
}
