"""Mesure la force des cinq niveaux, avec le cerveau du navigateur (src/korona/brains/).

    python ai/korona/record.py

Chaque niveau joue 100 parties contre un robot écrit à la main, puis 100 contre le niveau d'en dessous.
"""

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

NODE = """
import { readFileSync } from 'node:fs';
import { ACT_EVERY, Brain, REACTION } from './src/korona/brain.ts';
import { bot, Sim } from './src/korona/sim.ts';
const levels = [1, 2, 3, 4, 5].map((n) => JSON.parse(readFileSync(`./src/korona/brains/${n}.json`, 'utf8')));
const players = levels.map((l) => { const b = new Brain(l); return (s, me) => b.order(s, me, l.heat); });
function duel(a, b, games = 100) {
  let [points, ticks, orders] = [0, 0, 0];
  for (let g = 0; g < games; g++) {
    const s = new Sim(3100000000 + (g >> 1)); // chaque carte est jouée des deux côtés
    const me = 1 + (g % 2);
    let plans = [];
    while (s.alive) {
      if (s.tick % ACT_EVERY === 0) plans = [[me, a(s, me)], [3 - me, b(s, 3 - me)]];
      if (s.tick % ACT_EVERY === REACTION) for (const [who, p] of plans) if (p && s.send(who, ...p).length && who === me) orders++;
      s.step();
    }
    points += s.winner === me ? 1 : s.winner === 0 ? 0.5 : 0;
    ticks += s.tick;
  }
  return `${Math.round((100 * points) / games)} % (partie de ${Math.round(ticks / games / 60)} s, un ordre toutes les ${(ticks / 60 / orders).toFixed(1)} s)`;
}
players.forEach((p, i) => {
  console.log(`niveau ${i + 1} ${levels[i].name} : contre le robot ${duel(p, bot)}` + (i ? `, contre le niveau ${i} ${duel(p, players[i - 1])}` : ''));
});
"""

if __name__ == "__main__":
    subprocess.run(["node", "--input-type=module", "-e", NODE], cwd=ROOT, check=True)
