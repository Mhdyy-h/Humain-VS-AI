import assert from 'node:assert/strict';
import test from 'node:test';
import { bot, distance, DURATION, FORT, HEIGHT, ISLES, makeMap, PLAIN, Sim, WIDTH } from './sim.ts';

const twin = (i: number) => (i === ISLES - 1 ? i : i ^ 1);

test('même graine et mêmes ordres : même partie', () => {
  const play = () => {
    const s = new Sim(7);
    while (s.alive) {
      if (s.tick % 30 === 0) for (const me of [1, 2]) { const m = bot(s, me); if (m) s.send(me, ...m); }
      s.step();
    }
    return JSON.stringify(s);
  };
  assert.equal(play(), play());
});

test('la carte est juste : chaque île a sa jumelle en face', () => {
  for (let seed = 0; seed < 300; seed++) {
    const isles = makeMap(seed);
    assert.equal(isles.length, ISLES);
    isles.forEach((a, i) => {
      const b = isles[twin(i)];
      assert.ok(Math.abs(a.x + b.x - WIDTH) < 1e-9 && Math.abs(a.y + b.y - HEIGHT) < 1e-9);
      assert.deepEqual([a.kind, a.troops, a.owner && 3 - a.owner], [b.kind, b.troops, b.owner]);
      assert.ok(a.x >= 10 && a.x <= WIDTH - 10 && a.y >= 12 && a.y <= HEIGHT - 12);
      for (const c of isles) if (c !== a) assert.ok(distance(a, c) > 12, `graine ${seed} : îles collées`);
    });
  }
});

test('les mêmes ordres en miroir finissent toujours à égalité', () => {
  for (let seed = 0; seed < 30; seed++) {
    const s = new Sim(seed);
    while (s.alive) {
      const m = s.tick % 40 === 0 && bot(s, 1);
      if (m) {
        s.send(1, ...m);
        s.send(2, twin(m[0]), twin(m[1]));
      }
      s.step();
    }
    assert.equal(s.winner, 0);
  }
});

/** Deux îles seulement comptent : on attend l'arrivée du vol. */
function attack(defenders: number, attackers: number, kind: number) {
  const s = new Sim(1);
  Object.assign(s.isles[0], { owner: 1, troops: attackers * 2 });
  Object.assign(s.isles[2], { owner: 0, troops: defenders, kind });
  s.send(1, 0, 2);
  while (s.fleets.length) s.step();
  return s.isles[2];
}

test('un combat se règle au nombre, et la forteresse résiste mieux', () => {
  assert.deepEqual([attack(10, 14, PLAIN).owner, attack(10, 14, PLAIN).troops], [1, 4]);
  assert.deepEqual([attack(10, 10, PLAIN).owner, attack(10, 10, PLAIN).troops], [0, 0]);
  assert.equal(attack(10, 14, FORT).owner, 0);
  assert.equal(attack(10, 16, FORT).owner, 1);
});

test('on ne commande que ses îles, et on envoie la moitié', () => {
  const s = new Sim(1);
  assert.deepEqual(s.send(1, 1, 0), []);
  assert.deepEqual(s.send(1, 0, 0), []);
  assert.equal(s.send(1, 0, 3).length, 1);
  assert.equal(s.isles[0].troops, 10);
});

test('la partie finit au plus tard après 3 minutes', () => {
  const s = new Sim(2);
  while (s.alive) s.step();
  assert.equal(s.tick, DURATION);
  assert.equal(s.winner, 0); // personne n'a bougé
});
