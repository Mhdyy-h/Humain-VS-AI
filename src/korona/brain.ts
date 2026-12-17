// Le réseau de neurones de l'IA, calculé dans le navigateur. Même calcul que Net et see() dans
// ai/korona/env.py : ai/korona/export.py vérifie que les deux donnent les mêmes ordres.
import { BEACON, distance, DURATION, type Fleet, HEIGHT, ISLES, type Sim, SPEED, SWIFT, WIDTH } from './sim.ts';

export const ACT_EVERY = 30; // pas entre deux ordres
export const REACTION = 12; // pas entre ce que l'IA voit et son ordre
const FEATURES = 21;
const SIZE = 64;
const HEADS = 4;
const BLOCKS = 2;

/** Chaque tableau de poids est rangé en entiers 16 bits, avec une échelle. */
export interface Packed { name: string; heat: number; sizes: number[]; scales: number[]; data: string }

type Weights = Float32Array;
interface Layer { w: Weights; b: Weights }

export class Brain {
  readonly heat: number; // part de hasard dans ses choix
  #read: () => Weights;
  #enter: Layer;
  #blocks: { far: Weights; norm1: Layer; norm2: Layer; ask: Layer; out: Layer; up: Layer; down: Layer }[] = [];
  #far: Weights;
  #norm: Layer;
  #start: Layer;
  #target: Layer;
  #wait: Layer;

  constructor(packed: Packed) {
    this.heat = packed.heat;
    const bytes = Uint8Array.from(atob(packed.data), (c) => c.charCodeAt(0));
    const ints = new Int16Array(bytes.buffer);
    let [tensor, offset] = [0, 0];
    this.#read = () => {
      const part = Float32Array.from(ints.subarray(offset, offset + packed.sizes[tensor]), (v) => v * packed.scales[tensor]);
      offset += packed.sizes[tensor++];
      return part;
    };
    const layer = () => ({ w: this.#read(), b: this.#read() });
    // Même ordre que state_dict() en Python : d'abord les paramètres seuls, puis les couches.
    this.#far = this.#read();
    this.#enter = layer();
    for (let k = 0; k < BLOCKS; k++) {
      this.#blocks.push({ far: this.#read(), norm1: layer(), norm2: layer(), ask: layer(), out: layer(), up: layer(), down: layer() });
    }
    this.#norm = layer();
    this.#start = layer();
    this.#target = layer();
    this.#wait = layer();
  }

  /** Notes des 170 ordres : départ x 13 + arrivée, puis « ne rien faire ». -Infinity si interdit. */
  notes(sim: Sim, me: number): Float64Array {
    const trips = tripsOf(sim);
    let h = linear(see(sim, me), this.#enter, FEATURES, SIZE);
    for (const b of this.#blocks) {
      h = add(h, linear(attend(linear(norm(h, b.norm1), b.ask, SIZE, 3 * SIZE), b.far, trips), b.out, SIZE, SIZE));
      const up = linear(norm(h, b.norm2), b.up, SIZE, 2 * SIZE);
      h = add(h, linear(up.map((v) => Math.max(0, v)), b.down, 2 * SIZE, SIZE));
    }
    h = norm(h, this.#norm);
    const [s, t] = [linear(h, this.#start, SIZE, SIZE), linear(h, this.#target, SIZE, SIZE)];
    const notes = new Float64Array(ISLES * ISLES + 1).fill(-Infinity);
    for (let i = 0; i < ISLES; i++) {
      if (sim.isles[i].owner !== me || sim.isles[i].troops < 2) continue;
      for (let j = 0; j < ISLES; j++) {
        if (i === j) continue;
        let sum = 0;
        for (let k = 0; k < SIZE; k++) sum += s[i * SIZE + k] * t[j * SIZE + k];
        notes[i * ISLES + j] = sum / 8 + this.#far[0] * trips[i * ISLES + j];
      }
    }
    const mean = new Float32Array(SIZE);
    for (let i = 0; i < h.length; i++) mean[i % SIZE] += h[i] / ISLES;
    notes[ISLES * ISLES] = linear(mean, this.#wait, SIZE, 1)[0];
    return notes;
  }

  /** L'ordre choisi, ou null pour attendre. `heat` : 0 joue toujours le préféré, 1 tire au sort selon les notes. */
  order(sim: Sim, me: number, heat = 0, random: () => number = Math.random): [from: number, to: number] | null {
    const notes = this.notes(sim, me);
    let pick = notes.indexOf(Math.max(...notes));
    if (heat > 0) {
      const top = notes[pick];
      const chances = notes.map((n) => Math.exp((n - top) / heat));
      let r = random() * chances.reduce((a, b) => a + b);
      pick = chances.findIndex((c) => (r -= c) <= 0);
    }
    return pick < 0 || pick === ISLES * ISLES ? null : [Math.floor(pick / ISLES), pick % ISLES];
  }
}

function tripsOf(sim: Sim) {
  const trips = new Float32Array(ISLES * ISLES);
  sim.isles.forEach((a, i) => sim.isles.forEach((b, j) => {
    trips[i * ISLES + j] = Math.ceil(distance(a, b) / (a.kind === BEACON ? SPEED * SWIFT : SPEED)) / 300;
  }));
  return trips;
}

/** 21 nombres par île, vus par le camp `me` comme s'il jouait en bas. */
function see(sim: Sim, me: number) {
  const out = new Float32Array(ISLES * FEATURES);
  const flip = me === 1 ? 1 : -1;
  const air = [0, 0, 0];
  for (const f of sim.fleets) air[f.owner] += f.troops;
  const wave = (f: Fleet) => (f.length - f.t <= 90 ? 0 : f.length - f.t <= 240 ? 1 : 2);
  const [troops, isles] = [[0, 0, 0], [0, 0, 0]];
  for (const i of sim.isles) {
    troops[i.owner] += i.troops;
    isles[i.owner]++;
  }
  const foe = 3 - me;
  sim.isles.forEach((isle, i) => {
    const row = out.subarray(i * FEATURES, (i + 1) * FEATURES);
    row[0] = flip * (isle.x / (WIDTH / 2) - 1);
    row[1] = flip * (isle.y / (HEIGHT / 2) - 1);
    row[2 + isle.kind] = 1;
    row[6] = Number(isle.owner === me);
    row[7] = Number(isle.owner === foe);
    row[8] = Number(isle.owner === 0);
    row[9] = isle.troops / 30;
    row[16] = 1 - sim.tick / DURATION;
    row[17] = (troops[me] + air[me]) / 150;
    row[18] = (troops[foe] + air[foe]) / 150;
    row[19] = isles[me] / ISLES;
    row[20] = isles[foe] / ISLES;
  });
  for (const f of sim.fleets) out[f.to * FEATURES + (f.owner === me ? 10 : 13) + wave(f)] += f.troops / 20;
  return out;
}

/** y = Wx + b, ligne par ligne. */
function linear(x: Float32Array, { w, b }: Layer, inputs: number, outputs: number) {
  const rows = x.length / inputs;
  const y = new Float32Array(rows * outputs);
  for (let r = 0; r < rows; r++) {
    for (let o = 0; o < outputs; o++) {
      let sum = b[o];
      for (let i = 0; i < inputs; i++) sum += w[o * inputs + i] * x[r * inputs + i];
      y[r * outputs + o] = sum;
    }
  }
  return y;
}

const add = (a: Float32Array, b: Float32Array) => a.map((v, i) => v + b[i]);

function norm(x: Float32Array, { w, b }: Layer) {
  const y = new Float32Array(x.length);
  for (let r = 0; r < x.length; r += SIZE) {
    let [mean, spread] = [0, 0];
    for (let i = 0; i < SIZE; i++) mean += x[r + i] / SIZE;
    for (let i = 0; i < SIZE; i++) spread += (x[r + i] - mean) ** 2 / SIZE;
    const k = 1 / Math.sqrt(spread + 1e-5);
    for (let i = 0; i < SIZE; i++) y[r + i] = (x[r + i] - mean) * k * w[i] + b[i];
  }
  return y;
}

/** Chaque île regarde toutes les autres. x contient question, étiquette et contenu, à la suite. */
function attend(x: Float32Array, far: Weights, trips: Float32Array) {
  const D = SIZE / HEADS;
  const y = new Float32Array(ISLES * SIZE);
  const look = new Float64Array(ISLES);
  for (let h = 0; h < HEADS; h++) {
    for (let i = 0; i < ISLES; i++) {
      for (let j = 0; j < ISLES; j++) {
        let sum = 0;
        for (let k = h * D; k < (h + 1) * D; k++) sum += x[i * 3 * SIZE + k] * x[j * 3 * SIZE + SIZE + k];
        look[j] = sum / Math.sqrt(D) + far[h] * trips[i * ISLES + j];
      }
      const top = Math.max(...look);
      let total = 0;
      for (let j = 0; j < ISLES; j++) total += look[j] = Math.exp(look[j] - top);
      for (let j = 0; j < ISLES; j++) {
        for (let k = h * D; k < (h + 1) * D; k++) y[i * SIZE + k] += (look[j] / total) * x[j * 3 * SIZE + 2 * SIZE + k];
      }
    }
  }
  return y;
}
