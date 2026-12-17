import assert from 'node:assert/strict';
import test from 'node:test';
import { autopilot, CAR, DURATION, GAP, makeRoad, POINTS, Sim, type SimEvent, TIERS } from './sim.ts';

function play(seed: number, policy: (s: Sim) => [number, number], ticks = DURATION) {
  const s = new Sim(seed);
  const events: SimEvent[] = [];
  for (let t = 0; t < ticks; t++) events.push(...s.step(...policy(s)));
  return { s, events };
}
const sharp = (s: Sim): [number, number] => [autopilot(s)[0] * 6, 1];

test('même graine et mêmes gestes : même partie', () => {
  assert.equal(JSON.stringify(play(7, sharp).s), JSON.stringify(play(7, sharp).s));
  assert.notDeepEqual(makeRoad(7).x, makeRoad(8).x);
});

test('la route ne se coupe jamais', () => {
  for (let seed = 0; seed < 150; seed++) {
    const r = makeRoad(seed);
    for (let i = 0; i < POINTS; i++) {
      assert.ok(r.ty[i] >= 0);
      for (let j = i + 12; j < Math.min(POINTS, i + 60); j++) {
        const d = Math.hypot(r.x[i] - r.x[j], r.y[i] - r.y[j]);
        assert.ok(d > r.half[i] + r.half[j], `graine ${seed}, points ${i} et ${j} : ${d.toFixed(1)} m`);
      }
    }
  }
});

test('la voiture reste toujours entre les murs', () => {
  for (let seed = 0; seed < 20; seed++) {
    const s = new Sim(seed);
    while (s.alive) {
      s.step(Math.sin(s.tick / 37) * 1.5, 1);
      const room = Math.max(s.road.half[s.at], s.road.half[s.at + 1]) - CAR;
      assert.ok(Math.abs(s.side) <= room + 1e-9);
    }
  }
});

test('la route est assez longue, même à fond', () => {
  for (let seed = 0; seed < 30; seed++) assert.ok(play(seed, sharp).s.at < POINTS - 60);
});

test('un pilote prudent ne touche rien, déraper rapporte bien plus', () => {
  for (let seed = 0; seed < 20; seed++) {
    const calm = play(seed, autopilot);
    assert.ok(calm.events.filter((e) => e.type === 'hit').length <= 2);
    assert.ok(play(seed, sharp).s.score > calm.s.score * 1.2);
  }
});

test('un mur fait perdre le dérapage et la série', () => {
  const s = new Sim(3);
  while (!(s.drifting && s.pending > 1 && s.chain > 0)) s.step(...sharp(s));
  let lost = 0;
  while (!lost) for (const e of s.step(1, 1)) if (e.type === 'hit') lost = e.lost;
  assert.equal(s.pending, 0);
  assert.equal(s.chain, 0);
});

test('rien ne bouge après la fin, et les paliers arrivent à la bonne distance', () => {
  const { s, events } = play(5, sharp);
  assert.equal(events.filter((e) => e.type === 'end').length, 1);
  const before = JSON.stringify(s);
  assert.deepEqual(s.step(1, 1), []);
  assert.equal(JSON.stringify(s), before);
  assert.equal(events.filter((e) => e.type === 'tier').length, TIERS.filter((t) => s.far > t * GAP).length);
});
