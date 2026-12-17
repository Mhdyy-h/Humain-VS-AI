// DERIVA : la voiture et la route, sans image ni son. 60 pas par seconde.
// Uniquement + - * / et Math.sqrt : ai/deriva/sim.py calcule exactement les mêmes nombres.
//
// Unités : le mètre et le pas (1/60 s). La route monte vers y, et ne revient jamais en arrière.
import { mulberry32 } from '../shared/rng.ts';

export const DURATION = 75 * 60; // pas : une partie dure 75 secondes
export const POINTS = 1000; // points de la route
export const GAP = 4; // mètres entre deux points
export const TIERS = [125, 250, 400]; // en points de route : 500, 1000 et 1600 m
export const CAR = 1; // distance minimale entre le centre de la voiture et un mur
export const PUDDLE = 2.8; // rayon d'une flaque
export const NEAR = 1.8; // « au ras du mur » : les points du dérapage comptent double

const ACCEL = 0.006;
const DRAG = 0.0085; // vitesse de pointe : ACCEL / DRAG = 0,7 m par pas, soit 150 km/h
const BRAKE = 0.012;
const TURBO = 0.004;
const TURN = 0.042; // rotation maximale par pas
const WHEEL = 0.12; // le volant ne tourne pas instantanément, pour l'humain comme pour l'IA
const GRIP = 0.12;
const SLIDE = 0.045; // adhérence pendant un dérapage
const WET = 0.02;
const ENTER = 0.28; // part de vitesse de travers qui lance le dérapage
const LEAVE = 0.16;
const STYLE = 1.5;

export interface Road {
  x: Float64Array; y: Float64Array; // ligne du milieu
  tx: Float64Array; ty: Float64Array; // direction
  half: Float64Array; // demi-largeur
  puddle: Float64Array; // décalage de la flaque par rapport au milieu ; 99 : pas de flaque
}

export type SimEvent =
  | { type: 'drift' }
  | { type: 'bank'; points: number; turbo: boolean }
  | { type: 'hit'; force: number; lost: number }
  | { type: 'splash' }
  | { type: 'tier' }
  | { type: 'end' };

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const tierOf = (i: number) => TIERS.filter((t) => i >= t).length;

const TIGHT = [22, 16, 13, 12]; // rayon du virage le plus serré, par palier
const WIDTH = [8, 7.5, 7, 6.5]; // demi-largeur
const PUDDLES = [0, 0.07, 0.09, 0.13];

/** Toujours cinq tirages par point : la route ne dépend que de la graine. */
export function makeRoad(seed: number): Road {
  const rng = mulberry32(seed);
  const road: Road = {
    x: new Float64Array(POINTS), y: new Float64Array(POINTS), tx: new Float64Array(POINTS),
    ty: new Float64Array(POINTS), half: new Float64Array(POINTS), puddle: new Float64Array(POINTS),
  };
  let [x, y, tx, ty, half] = [0, 0, 0, 1, WIDTH[0]];
  let bend = 0; // rotation par point : 0 en ligne droite
  let left = 10; // points avant le prochain morceau
  let corner = false;
  for (let i = 0; i < POINTS; i++) {
    const [a, b, c, d, e] = [rng(), rng(), rng(), rng(), rng()];
    const tier = tierOf(i);
    if (left <= 0) {
      corner = !corner;
      if (corner) {
        const radius = TIGHT[tier] + b * b * 26;
        const angle = 0.8 + 1.9 * a;
        // Une route qui part à droite tourne ensuite à gauche, et inversement.
        const side = tx > 0.25 ? -1 : tx < -0.25 ? 1 : d < 0.5 ? -1 : 1;
        bend = (side * GAP) / radius;
        left = 1 + Math.floor((angle * radius) / GAP);
      } else {
        bend = 0;
        left = 1 + Math.floor(c * (8 - tier));
      }
    }
    left--;
    let nx = tx + bend * ty;
    let ny = ty - bend * tx;
    const n = Math.sqrt(nx * nx + ny * ny);
    nx /= n;
    ny /= n;
    if (ny < 0) { // jamais de demi-tour : le virage s'arrête quand la route est à plat
      nx = tx;
      ny = ty;
      left = 0;
    }
    tx = nx;
    ty = ny;
    half += (WIDTH[tier] - half) * 0.2;
    road.x[i] = x;
    road.y[i] = y;
    road.tx[i] = tx;
    road.ty[i] = ty;
    road.half[i] = half;
    road.puddle[i] = e < PUDDLES[tier] ? ((e / PUDDLES[tier]) * 2 - 1) * (half - 3) : 99;
    x += tx * GAP;
    y += ty * GAP;
  }
  return road;
}

export class Sim {
  road: Road;
  tick = 0;
  x: number; y: number;
  hx: number; hy: number; // cap
  vx: number; vy: number;
  wheel = 0;
  at = 2; // point de route juste derrière la voiture
  along = 0; // position entre ce point et le suivant, de 0 à 1
  side = 0; // décalage par rapport au milieu, positif à droite
  far = 0; // plus loin atteint, en mètres
  drifting = false;
  slide = 0; // durée du dérapage en cours
  pending = 0; // points du dérapage, perdus si on touche un mur
  style = 0; // points de dérapage gagnés
  chain = 0; // dérapages réussis de suite
  turbo = 0; // pas de turbo restants
  wet = false;
  touching = false;

  constructor(seed: number) {
    this.road = makeRoad(seed);
    this.x = this.road.x[2];
    this.y = this.road.y[2];
    this.hx = 0;
    this.hy = 1;
    this.vx = 0;
    this.vy = 0.3;
  }

  get alive() { return this.tick < DURATION; }
  get tier() { return tierOf(this.at); }
  get combo() { return this.chain >= 10 ? 3 : this.chain >= 4 ? 2 : 1; }
  get score() { return Math.floor(this.far / 2 + this.style); }
  get speed() { return Math.sqrt(this.vx * this.vx + this.vy * this.vy); }

  /** steer : -1 à gauche, 1 à droite. gas : 1 accélère à fond, -1 freine à fond. */
  step(steer: number, gas: number): SimEvent[] {
    const events: SimEvent[] = [];
    if (!this.alive) return events;
    this.tick++;
    const { road } = this;

    // Volant et cap
    this.wheel += clamp(clamp(steer, -1, 1) - this.wheel, -WHEEL, WHEEL);
    const before = this.speed;
    const turn = this.wheel * TURN * Math.min(1, before * 5);
    let hx = this.hx + turn * this.hy;
    let hy = this.hy - turn * this.hx;
    const n = Math.sqrt(hx * hx + hy * hy);
    hx /= n;
    hy /= n;

    // Vitesse, séparée en « vers l'avant » et « de travers »
    const pedal = clamp(gas, -1, 1);
    let front = this.vx * hx + this.vy * hy;
    let across = this.vx * hy - this.vy * hx;
    const slip = Math.abs(across) / (before + 0.01);
    if (!this.drifting && slip > ENTER && before > 0.2) {
      this.drifting = true;
      this.slide = 0;
      events.push({ type: 'drift' });
    } else if (this.drifting && (slip < LEAVE || before < 0.15)) {
      this.drifting = false;
      events.push(...this.bank());
    }
    const push = pedal > 0 ? pedal * ACCEL : pedal * BRAKE;
    front += push + (this.turbo > 0 ? TURBO : 0) - front * DRAG;
    if (front < 0) front = 0;
    if (this.turbo > 0) this.turbo--;
    const grip = this.wet ? WET : this.drifting ? SLIDE : pedal < -0.3 ? GRIP * 0.5 : GRIP; // freiner aide à glisser
    across *= 1 - grip;
    this.vx = front * hx + across * hy;
    this.vy = front * hy - across * hx;
    this.x += this.vx;
    this.y += this.vy;

    // Où est-on sur la route ? Moins d'un point parcouru par pas, donc un seul cran suffit.
    let i = this.at;
    let f = ((this.x - road.x[i]) * road.tx[i] + (this.y - road.y[i]) * road.ty[i]) / GAP;
    if (f >= 1 && i < POINTS - 3) i++;
    else if (f < 0 && i > 0) i--;
    f = clamp(((this.x - road.x[i]) * road.tx[i] + (this.y - road.y[i]) * road.ty[i]) / GAP, 0, 1);
    let tx = road.tx[i] + (road.tx[i + 1] - road.tx[i]) * f;
    let ty = road.ty[i] + (road.ty[i + 1] - road.ty[i]) * f;
    const m = Math.sqrt(tx * tx + ty * ty);
    tx /= m;
    ty /= m;
    const cx = road.x[i] + (road.x[i + 1] - road.x[i]) * f;
    const cy = road.y[i] + (road.y[i + 1] - road.y[i]) * f;
    let side = (this.x - cx) * ty - (this.y - cy) * tx;

    // Murs
    const room = road.half[i] + (road.half[i + 1] - road.half[i]) * f - CAR;
    const wall = side > room ? 1 : side < -room ? -1 : 0;
    if (wall) {
      const out = (this.vx * ty - this.vy * tx) * wall; // vitesse vers le mur
      this.x += (wall * room - side) * ty;
      this.y -= (wall * room - side) * tx;
      side = wall * room;
      if (out > 0) {
        const along = (this.vx * tx + this.vy * ty) * (1 - 0.02 - out * 0.8);
        this.vx = along * tx - wall * out * 0.35 * ty;
        this.vy = along * ty + wall * out * 0.35 * tx;
      }
      hx += (tx - hx) * 0.08; // le mur remet la voiture dans l'axe
      hy += (ty - hy) * 0.08;
      const k = Math.sqrt(hx * hx + hy * hy);
      hx /= k;
      hy /= k;
      if (!this.touching) events.push({ type: 'hit', force: out, lost: this.pending });
      this.pending = 0;
      this.chain = 0;
      this.drifting = false;
    }
    this.touching = wall !== 0;
    this.hx = hx;
    this.hy = hy;

    if (tierOf(i) > tierOf(this.at) && i * GAP > this.far) events.push({ type: 'tier' });
    this.at = i;
    this.along = f;
    this.side = side;
    this.far = Math.max(this.far, (i + f) * GAP - 2 * GAP);

    if (this.drifting) {
      this.slide++;
      const close = room - Math.abs(side) < NEAR - CAR;
      this.pending += Math.min(slip, 0.8) * this.speed * STYLE * (close ? 2 : 1);
    }

    const soaked = this.inPuddle(i) || this.inPuddle(i + 1);
    if (soaked && !this.wet) events.push({ type: 'splash' });
    this.wet = soaked;

    if (this.tick === DURATION) {
      events.push(...this.bank(), { type: 'end' });
    }
    return events;
  }

  private bank(): SimEvent[] {
    const points = Math.floor(this.pending) * this.combo;
    const worth = this.pending >= 5;
    const turbo = worth && this.slide >= 30;
    this.pending = 0;
    if (!worth) return [];
    this.style += points;
    this.chain++;
    if (turbo) this.turbo = Math.min(90, this.slide);
    return [{ type: 'bank', points, turbo }];
  }

  private inPuddle(i: number) {
    const { road } = this;
    const dx = this.x - road.x[i] - road.puddle[i] * road.ty[i];
    const dy = this.y - road.y[i] + road.puddle[i] * road.tx[i];
    return dx * dx + dy * dy < PUDDLE * PUDDLE;
  }
}

/** Pilote simple : vise le milieu de la route un peu plus loin, et ralentit avant les virages serrés. */
export function autopilot(s: Sim): [steer: number, gas: number] {
  const { road } = s;
  const i = Math.min(POINTS - 1, s.at + 3 + Math.floor(s.speed * 4));
  const [dx, dy] = [road.x[i] - s.x, road.y[i] - s.y];
  const d = Math.sqrt(dx * dx + dy * dy);
  const miss = (dx * s.hy - dy * s.hx) / d; // positif : la cible est à droite
  const ahead = dx * s.hx + dy * s.hy > 0;
  const far = Math.min(POINTS - 1, s.at + 7);
  const bend = 1 - (road.tx[far] * road.tx[s.at] + road.ty[far] * road.ty[s.at]);
  return [ahead ? clamp(miss * 2.5, -1, 1) : miss > 0 ? 1 : -1, s.speed > 0.55 - bend * 0.35 ? -0.6 : 1];
}
