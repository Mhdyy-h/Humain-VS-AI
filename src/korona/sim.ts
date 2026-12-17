// KORONA : deux royaumes, des îles et des lucioles. Aucune image, aucun son. 60 pas par seconde.
// Uniquement + - * / et Math.sqrt : ai/korona/sim.py calcule exactement les mêmes nombres.
//
// Les deux camps sont strictement égaux : la carte est symétrique par rapport à son centre.
import { mulberry32 } from '../shared/rng.ts';

export const DURATION = 180 * 60; // pas : 3 minutes au plus
export const ISLES = 13; // six paires symétriques, et une île au centre
export const WIDTH = 100; // la carte, en unités
export const HEIGHT = 140;
export const CAP = [40, 30, 60, 40]; // au-delà, l'île ne produit plus
export const FLEETS = 32; // vols en même temps, au plus, par camp

export const PLAIN = 0;
export const HIVE = 1; // ruche : produit deux fois plus vite
export const FORT = 2; // forteresse : chaque défenseur en arrête 1,5
export const BEACON = 3; // phare : les vols qui en partent vont 1,6 fois plus vite

const GROWTH = [1 / 60, 1 / 30, 1 / 75, 1 / 60]; // lucioles par pas
export const SPEED = 0.22; // unités par pas
export const SWIFT = 1.6;
const SHIELD = 1.5;
const MIN_GAP = 21; // distance minimale entre deux îles

export interface Isle { x: number; y: number; kind: number; owner: number; troops: number } // owner : 0 neutre, 1 en bas, 2 en haut
export interface Fleet { owner: number; from: number; to: number; troops: number; t: number; length: number } // t : pas déjà volés

export type SimEvent =
  | { type: 'send'; fleet: Fleet }
  | { type: 'land'; to: number; owner: number } // renfort
  | { type: 'fight'; to: number; owner: number; lost: number }
  | { type: 'take'; to: number; owner: number; from: number } // from : ancien propriétaire
  | { type: 'end'; winner: number }; // 0 : égalité

/** La carte ne dépend que de la graine. Nombre de tirages fixe, pour rester simple à porter. */
export function makeMap(seed: number): Isle[] {
  const rng = mulberry32(seed);
  const isles: Isle[] = [];
  const add = (x: number, y: number, kind: number, owner: number, troops: number) => {
    isles.push({ x, y, kind, owner, troops }, { x: WIDTH - x, y: HEIGHT - y, kind, owner: owner ? 3 - owner : 0, troops });
  };
  // Le château de départ, puis cinq îles neutres dans la moitié du bas
  add(22 + 56 * rng(), 12, PLAIN, 1, 20);
  for (let k = 1; k < 6; k++) {
    let best = -1;
    let [bx, by] = [0, 0];
    for (let n = 0; n < 12; n++) { // douze essais : on garde l'endroit le plus dégagé
      const x = 10 + 80 * rng();
      const y = 12 + 56 * rng();
      let room = Math.sqrt((x - WIDTH / 2) ** 2 + (y - HEIGHT / 2) ** 2);
      for (const o of isles) room = Math.min(room, Math.sqrt((o.x - x) ** 2 + (o.y - y) ** 2));
      const twin = Math.sqrt((WIDTH - 2 * x) ** 2 + (HEIGHT - 2 * y) ** 2);
      room = Math.min(room, twin, MIN_GAP);
      if (room > best) [best, bx, by] = [room, x, y];
    }
    const a = rng();
    const b = rng();
    const kind = k === 1 ? HIVE : k === 2 ? FORT : k === 3 ? BEACON : a < 0.2 ? HIVE : PLAIN;
    add(bx, by, kind, 0, 5 + Math.floor(b * 8) + (kind === HIVE ? 4 : 0));
  }
  const c = rng();
  isles.push({ x: WIDTH / 2, y: HEIGHT / 2, kind: c < 0.5 ? HIVE : FORT, owner: 0, troops: 20 });
  return isles;
}

export const distance = (a: Isle, b: Isle) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));

export class Sim {
  isles: Isle[];
  fleets: Fleet[] = [];
  tick = 0;
  winner = -1; // -1 : la partie continue

  constructor(seed: number) {
    this.isles = makeMap(seed);
  }

  get alive() { return this.winner < 0; }

  /** Envoie la moitié des lucioles d'une île vers une autre. */
  send(owner: number, from: number, to: number): SimEvent[] {
    const isle = this.isles[from];
    const troops = Math.floor(isle.troops / 2);
    if (!this.alive || from === to || isle.owner !== owner || troops < 1 || this.fleets.filter((f) => f.owner === owner).length >= FLEETS) return [];
    isle.troops -= troops;
    const speed = isle.kind === BEACON ? SPEED * SWIFT : SPEED;
    const fleet = { owner, from, to, troops, t: 0, length: Math.ceil(distance(isle, this.isles[to]) / speed) };
    this.fleets.push(fleet);
    return [{ type: 'send', fleet }];
  }

  step(): SimEvent[] {
    const events: SimEvent[] = [];
    if (!this.alive) return events;
    this.tick++;
    for (const i of this.isles) if (i.owner && i.troops < CAP[i.kind]) i.troops += GROWTH[i.kind];

    // Tout ce qui arrive au même pas compte en même temps : aucun camp n'est servi le premier.
    const landing = new Map<number, number[]>();
    for (const f of this.fleets) {
      if (++f.t < f.length) continue;
      const sum = landing.get(f.to) ?? [0, 0, 0];
      sum[f.owner] += f.troops;
      landing.set(f.to, sum);
    }
    this.fleets = this.fleets.filter((f) => f.t < f.length);
    for (const [to, sum] of landing) {
      const isle = this.isles[to];
      const before = isle.owner;
      if (before && sum[before]) {
        isle.troops += sum[before];
        events.push({ type: 'land', to, owner: before });
      }
      const foe = before ? 3 - before : sum[1] >= sum[2] ? 1 : 2; // île neutre : les deux armées se battent d'abord
      const force = before ? sum[foe] : sum[foe] - sum[3 - foe];
      if (force <= 0) continue;
      const armor = isle.kind === FORT ? SHIELD : 1;
      const left = isle.troops - force / armor;
      if (left >= 0) {
        isle.troops = left;
        events.push({ type: 'fight', to, owner: foe, lost: force });
      } else {
        isle.owner = foe;
        isle.troops = -left * armor;
        events.push({ type: 'take', to, owner: foe, from: before });
      }
    }

    const [, a, b] = this.power();
    if (!a || !b || this.tick === DURATION) {
      const [, x, y] = this.count();
      this.winner = !a ? (b ? 2 : 0) : !b ? 1 : x > y ? 1 : y > x ? 2 : a > b ? 1 : b > a ? 2 : 0;
      events.push({ type: 'end', winner: this.winner });
    }
    return events;
  }

  /** Lucioles de chaque camp, en vol comprises. Un camp à zéro île peut encore se battre. */
  power() {
    const sum = [0, 0, 0];
    for (const i of this.isles) if (i.owner) sum[i.owner] += i.troops + 0.001;
    for (const f of this.fleets) sum[f.owner] += f.troops;
    return sum;
  }

  count() {
    const n = [0, 0, 0];
    for (const i of this.isles) n[i.owner]++;
    return n;
  }
}

/** Robot simple : attaque l'île la plus rentable qu'il peut prendre à coup sûr. Sert à la démo et aux tests. */
export function bot(s: Sim, me: number): [from: number, to: number] | null {
  let best = 0.12;
  let move: [number, number] | null = null;
  s.isles.forEach((a, i) => {
    if (a.owner !== me || a.troops < 8) return;
    s.isles.forEach((b, j) => {
      if (i === j || b.owner === me) return;
      const far = distance(a, b);
      const coming = s.fleets.reduce((n, f) => n + (f.to === j && f.owner === me ? f.troops : 0), 0);
      const grow = b.owner ? far / SPEED * GROWTH[b.kind] : 0;
      const need = (b.troops + grow) * (b.kind === FORT ? SHIELD : 1) + 1 - coming;
      if (need <= 0 || need > Math.floor(a.troops / 2)) return;
      const value = ((b.kind === HIVE ? 2 : 1) * (b.owner ? 1.6 : 1) * 10) / (need + far * 0.6);
      if (value > best) [best, move] = [value, [i, j]];
    });
  });
  return move;
}
