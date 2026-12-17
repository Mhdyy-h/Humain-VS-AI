import assert from 'node:assert/strict';
import test from 'node:test';
import { autopilot, BEAT, LIVES, Sim, TIERS } from './sim.ts';

function play(seed: number, policy: (s: Sim) => number, maxPassed = 300) {
  const s = new Sim(seed);
  const level = new Map<string, string>();
  while (s.alive && s.passed < maxPassed) {
    s.step(policy(s));
    for (const b of s.beams) level.set(`${b.at}/${b.dir}`, `${b.at} ${b.dir} ${b.color} ${b.from} ${b.lead}`);
  }
  return { s, level: [...level.values()] };
}

test('même graine et mêmes actions : même partie', () => {
  assert.equal(JSON.stringify(play(7, autopilot).s), JSON.stringify(play(7, autopilot).s));
  assert.notDeepEqual(play(7, autopilot).level, play(8, autopilot).level);
});

test('le niveau ne dépend pas du joueur', () => {
  for (let seed = 0; seed < 50; seed++) {
    const ref = play(seed, autopilot, 60).level;
    const other = play(seed, () => 0, 60).level;
    const n = Math.min(ref.length, other.length);
    assert.ok(n > 3);
    assert.deepEqual(other.slice(0, n), ref.slice(0, n));
  }
});

test('tous les niveaux sont faisables sans une fissure', () => {
  for (let seed = 0; seed < 300; seed++) {
    const { s } = play(seed, autopilot);
    assert.equal(s.cracks, 0, `graine ${seed} : fissure vers ${s.passed}`);
  }
});

test('ne rien faire finit par exploser, après la troisième fissure', () => {
  for (let seed = 0; seed < 50; seed++) {
    const { s } = play(seed, () => 0);
    assert.equal(s.alive, false);
    assert.equal(s.cracks, LIVES);
  }
});

test('les nouveautés arrivent à chaque palier, en rythme', () => {
  for (let seed = 0; seed < 50; seed++) {
    const { level } = play(seed, autopilot, 120);
    const beams = level.map((l) => l.split(' ').map(Number));
    const double = beams.findIndex((b, i) => i > 0 && b[0] === beams[i - 1][0]);
    const chameleon = beams.findIndex((b) => b[2] !== b[3]);
    assert.equal(double - 1, TIERS[0]);
    assert.ok(chameleon >= TIERS[1] && chameleon <= TIERS[1] + 1);
    assert.ok(beams.every((b) => b[0] % (BEAT / 2) === 0));
  }
});

test('tourner au dernier moment rapporte le double', () => {
  const scoreWhenTurning = (before: number) => {
    const s = new Sim(1);
    const first = s.beams[0];
    const side = autopilotSide(s);
    while (s.passed < 1) s.step(s.tick === first.at - before ? side : 0);
    return s.score;
  };
  const autopilotSide = (s: Sim) => [0, 1, -1][(((s.beams[0].dir - s.beams[0].color) % 3) + 3) % 3];
  assert.equal(scoreWhenTurning(40), 1);
  assert.equal(scoreWhenTurning(8), 2);
  assert.equal(scoreWhenTurning(1), 0);
});
