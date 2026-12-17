import assert from 'node:assert/strict';
import test from 'node:test';
import { autopilot, FIRM, Sim, TIERS } from './sim.ts';

function play(seed: number, policy: (s: Sim) => boolean, maxPassed = 200) {
  const s = new Sim(seed);
  const level = new Map<number, string>();
  while (s.alive && s.passed < maxPassed) {
    s.step(policy(s));
    for (const a of s.anchors) level.set(a.x, `${a.x} ${a.y} ${a.fragile}`);
  }
  return { s, level: [...level.values()] };
}

test('même graine et mêmes actions : même partie', () => {
  assert.equal(JSON.stringify(play(7, autopilot).s), JSON.stringify(play(7, autopilot).s));
  assert.notDeepEqual(play(7, autopilot).level, play(8, autopilot).level);
});

test('le niveau ne dépend pas du joueur', () => {
  for (let seed = 0; seed < 50; seed++) {
    const ref = play(seed, autopilot).level;
    const other = play(seed, (s) => s.tick % 90 < 45).level;
    const n = Math.min(ref.length, other.length);
    assert.ok(n > 3);
    assert.deepEqual(other.slice(0, n), ref.slice(0, n));
  }
});

test('une règle simple passe presque toujours les trois premiers paliers', () => {
  let ok = 0;
  for (let seed = 0; seed < 200; seed++) ok += +(play(seed, autopilot, TIERS[2]).s.passed >= TIERS[2]);
  assert.ok(ok > 180, `${ok}/200`);
});

test('ne rien faire tombe à l’eau, mais pas tout de suite', () => {
  const { s } = play(1, () => false);
  assert.equal(s.alive, false);
  assert.ok(s.tick > 60);
});

test('rester accroché casse la liane, puis on tombe', () => {
  const s = new Sim(1);
  let snap = 0, grab = 0;
  while (s.alive) {
    for (const e of s.step(true)) {
      if (e.type === 'grab' && !grab) grab = s.tick;
      if (e.type === 'snap' && !snap) snap = s.tick;
    }
  }
  assert.equal(snap - grab, FIRM - 1);
});
