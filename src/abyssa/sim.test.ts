import assert from 'node:assert/strict';
import test from 'node:test';
import { autopilot, COLS, launch, ROWS, Sim, TIERS, URCHIN, WHALE } from './sim.ts';

function play(seed: number, policy: (s: Sim) => number, max = 200) {
  const s = new Sim(seed);
  const pieces = [...s.queue];
  while (s.alive && s.drops < max) {
    s.step(policy(s));
    pieces.push(s.queue[1]);
  }
  return { s, pieces };
}
const firstFree = (s: Sim) => [0, 1, 2, 3, 4].find((c) => s.can(c))!;
const grid = (...cols: number[][]) => Array.from({ length: COLS }, (_, c) => cols[c] ?? []);

test('même graine et mêmes coups : même partie', () => {
  assert.equal(JSON.stringify(play(7, autopilot)), JSON.stringify(play(7, autopilot)));
  assert.notDeepEqual(play(7, autopilot).pieces, play(8, autopilot).pieces);
});

test('la suite des bulles ne dépend pas du joueur', () => {
  for (let seed = 0; seed < 50; seed++) {
    const a = play(seed, autopilot).pieces;
    const b = play(seed, firstFree).pieces;
    const n = Math.min(a.length, b.length);
    assert.ok(n > 10);
    assert.deepEqual(a.slice(0, n), b.slice(0, n));
  }
});

test('deux pareilles fusionnent, trois gagnent deux niveaux', () => {
  assert.deepEqual(launch(grid([2]), 0, 2).cols, grid([3]));
  assert.deepEqual(launch(grid([2], [], [2]), 1, 2).cols, grid([], [4]));
  assert.deepEqual(launch(grid([2]), 1, 3).cols, grid([2], [3]));
});

test('les bulles remontent, et la chaîne multiplie les points', () => {
  const { cols, waves } = launch(grid([3, 2]), 0, 2); // 2+2 = 3, qui remonte contre l'autre 3
  assert.deepEqual(cols, grid([4]));
  assert.deepEqual(waves.map((w) => w.points), [3, 4 * 2]);
});

test('une fusion fait éclater les oursins voisins, et eux seuls', () => {
  const { cols, waves } = launch(grid([URCHIN], [2], [5, URCHIN]), 1, 2);
  assert.deepEqual(cols, grid([], [3], [5]));
  assert.equal(waves[0].popped.length, 2);
  assert.deepEqual(launch(grid([URCHIN]), 0, URCHIN).cols, grid([URCHIN, URCHIN]));
});

test('deux baleines réunies libèrent leur place', () => {
  assert.deepEqual(launch(grid([WHALE]), 0, WHALE).cols, grid());
});

test('une colonne pleine n’accepte que la jumelle de sa dernière bulle', () => {
  const s = new Sim(1);
  s.cols = grid([1, 2, 1, 2, 4]);
  s.queue = [4, 1];
  assert.ok(s.can(0));
  s.queue = [3, 1];
  assert.ok(!s.can(0));
  assert.deepEqual(s.step(0), []);
  assert.equal(s.drops, 0);
});

test('jamais de jumelles côte à côte ni de colonne trop longue après un coup', () => {
  for (let seed = 0; seed < 200; seed++) {
    const s = new Sim(seed);
    while (s.alive && s.drops < 200) {
      s.step(seed % 2 ? autopilot(s) : firstFree(s));
      s.cols.forEach((col, c) => {
        assert.ok(col.length <= ROWS);
        col.forEach((v, r) => {
          if (v !== URCHIN) assert.ok(v !== col[r + 1] && v !== s.cols[c + 1]?.[r]);
          assert.ok(v <= WHALE);
        });
      });
    }
  }
});

test('la partie est perdue quand plus aucune colonne n’accepte la bulle', () => {
  for (let seed = 0; seed < 100; seed++) {
    const { s } = play(seed, firstFree, 1000);
    assert.equal(s.alive, false);
    assert.ok(s.cols.every((_, c) => !s.can(c)));
  }
});

test('le premier oursin arrive au premier palier', () => {
  for (let seed = 0; seed < 50; seed++) assert.equal(play(seed, autopilot, 12).pieces.indexOf(URCHIN), TIERS[0]);
});
