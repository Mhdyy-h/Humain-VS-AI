// L'IA dans le navigateur : même observation, mêmes délais et même réseau que ai/env.py.
// Toute modification là-bas doit être refaite ici ; bot.test.ts compare les deux.
import brains from './brains.json' with { type: 'json' };
import { laneAt, Sim, type SimEvent } from './sim.ts';

export type Level = keyof typeof brains;

const ACT_EVERY = 4;
const REACTION = 6;
const LANDING = 8;
const SIGHT = 1.2;
const BASE_SPEED = 0.0262;
const KINDS = ['rock', 'counter', 'gate', 'pulsar'];

export class Bot {
  readonly sim: Sim;
  private readonly layers: { w: number[]; b: number[] }[];
  private readonly pending: boolean[] = Array(REACTION).fill(false);
  private sinceJump = LANDING;

  constructor(seed: number, level: Level) {
    this.sim = new Sim(seed);
    this.layers = brains[level];
  }

  /** Avance d'un pas, comme le joueur. L'IA décide tous les 4 pas, et son saut part 6 pas plus tard. */
  step(): SimEvent[] {
    const jump = this.sim.tick % ACT_EVERY === 0 && this.sinceJump >= LANDING && this.wantsJump();
    this.sinceJump = jump ? 1 : this.sinceJump + 1;
    this.pending.push(jump);
    return this.sim.step(this.pending.shift()!);
  }

  private wantsJump(): boolean {
    let x = this.observe();
    this.layers.forEach(({ w, b }, k) => {
      const input = x;
      x = b.map((bias, i) => {
        let sum = bias;
        for (let j = 0; j < input.length; j++) sum += w[i * input.length + j] * input[j];
        return k < this.layers.length - 1 ? Math.tanh(sum) : sum;
      });
    });
    return x[1] > x[0];
  }

  private observe(): number[] {
    const s = this.sim;
    const reach = s.tick + REACTION; // premier pas qu'une décision prise maintenant peut changer
    const lane = s.lane ^ (this.pending.filter(Boolean).length & 1);
    const obs = [2 * lane - 1, 2 * s.pos - 1, (s.speed / BASE_SPEED - 1) / 0.225 - 1];
    for (const o of s.obstacles) {
      if (o.at + 1 < reach) continue;
      const distance = ((o.at - s.tick) * s.speed * o.closing) / SIGHT;
      if (distance < 1) obs.push(distance, 2 * laneAt(o, s.tick) - 1, KINDS.indexOf(o.kind) / 1.5 - 1);
      else obs.push(1, 0, 0);
      if (obs.length === 12) break;
    }
    while (obs.length < 12) obs.push(1, 0, 0);
    const dust = s.dust.find((d) => d.state === 'free' && d.at >= reach);
    const distance = dust ? ((dust.at - s.tick) * s.speed) / SIGHT : 1;
    if (dust && distance < 1) obs.push(distance, 2 * dust.lane - 1);
    else obs.push(1, 0);
    obs.push(s.chain / 4 - 1);
    return obs.map((v) => Math.max(-1, Math.min(1, v)));
  }
}
