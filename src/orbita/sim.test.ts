import assert from 'node:assert/strict';
import test from 'node:test';
import { autopilot, BEAT, Sim, TIERS } from './sim.ts';

type Policy = (s: Sim) => boolean;

/** Joue une partie et note tout ce que le niveau a produit. */
function play(seed: number, policy: Policy, maxPassed = 300) {
  const s = new Sim(seed);
  const level = new Map<number, string>();
  const angles: number[] = [];
  while (s.alive && s.passed < maxPassed) {
    s.step(policy(s));
    angles.push(s.angle);
    for (const o of s.obstacles) level.set(o.at, `${o.at} ${o.kind} ${o.lane}`);
  }
  return { s, level: [...level.values()], angles };
}

test('même graine et mêmes actions : même partie', () => {
  const a = play(7, autopilot);
  const b = play(7, autopilot);
  assert.equal(JSON.stringify(a.s), JSON.stringify(b.s));
  assert.notDeepEqual(a.level, play(8, autopilot).level);
});

test('le niveau ne dépend pas du joueur (duel équitable)', () => {
  for (let seed = 0; seed < 50; seed++) {
    const ref = play(seed, autopilot, 80);
    // Joueur nerveux : frôle, rate et prend d'autres poussières que le pilote.
    const other = play(seed, (s) => autopilot(s) || (s.tick % 41 === 0 && !s.obstacles.some((o) => Math.abs(o.at - s.tick) < 14)), 80);
    const n = Math.min(ref.level.length, other.level.length);
    assert.ok(n > 3);
    assert.deepEqual(other.level.slice(0, n), ref.level.slice(0, n));
    const t = Math.min(ref.angles.length, other.angles.length);
    assert.equal(other.angles[t - 1], ref.angles[t - 1]);
  }
});

test('tous les niveaux sont faisables, avec les 4 types d’obstacles', () => {
  const kinds = new Set<string>();
  for (let seed = 0; seed < 300; seed++) {
    const { s, level } = play(seed, autopilot);
    assert.ok(s.alive, `graine ${seed} : mort après ${s.passed} obstacles`);
    level.forEach((l) => kinds.add(l.split(' ')[1]));
  }
  assert.deepEqual([...kinds].sort(), ['counter', 'gate', 'pulsar', 'rock']);
});

test('ne rien faire tue au premier obstacle, qui laisse le temps de comprendre', () => {
  const { s } = play(1, () => false);
  assert.equal(s.alive, false);
  assert.equal(s.passed, 0);
  assert.ok(s.tick > 2.5 * 60);
});

test('les nouveautés arrivent à 10, 25 et 50 obstacles', () => {
  const { level } = play(3, autopilot);
  const kinds = level.map((l) => l.split(' ')[1]);
  assert.equal(kinds.indexOf('counter'), TIERS[0]);
  assert.equal(kinds.indexOf('gate'), TIERS[1]);
  assert.equal(kinds.indexOf('pulsar'), TIERS[2]);
  assert.ok(level.every((l) => Number(l.split(' ')[0]) % (BEAT / 2) === 0), 'tout arrive en rythme');
});

test('sauter tard rapporte 2 points, sauter tôt 1 point', () => {
  const scoreWhenJumping = (before: number) => {
    const s = new Sim(1);
    const first = s.obstacles[0].at;
    while (s.alive && s.passed < 1) s.step(s.tick === first - before);
    return s.alive ? s.score : 'mort';
  };
  assert.equal(scoreWhenJumping(40), 1);
  assert.equal(scoreWhenJumping(7), 2);
  assert.equal(scoreWhenJumping(1), 'mort');
});
