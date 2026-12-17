import assert from 'node:assert/strict';
import test from 'node:test';
import { Bot, type Level } from './bot.ts';
import check from './brains.check.json' with { type: 'json' };

for (const [level, games] of Object.entries(check)) {
  test(`l’IA ${level} joue les mêmes parties qu’en Python`, () => {
    games.forEach(([tick, passed, score, alive], seed) => {
      const bot = new Bot(seed, level as Level);
      while (bot.sim.alive && bot.sim.tick < Number(tick)) bot.step();
      assert.deepEqual([bot.sim.tick, bot.sim.passed, bot.sim.score, bot.sim.alive], [tick, passed, score, alive], `graine ${seed}`);
    });
  });
}
