"""Le jeu TypeScript et son portage Python doivent donner exactement les mêmes nombres.
Lancer : python ai/prisma/test_parity.py"""

import json
import subprocess
from pathlib import Path

from sim import Sim

ROOT = Path(__file__).resolve().parents[2]

# Un tiers de pilotes parfaits ; les autres tournent au hasard et s'endorment par moments, donc perdent.
NODE = """
import { autopilot, Sim } from './src/prisma/sim.ts';
const STATES = ['flying', 'caught', 'missed'];
for (let seed = 0; seed < 120; seed++) {
  const s = new Sim(seed * 35791394);
  const noise = [0, 13, 29][seed % 3];
  const steps = [];
  while (s.alive && s.passed < 300) {
    const asleep = noise > 0 && Math.floor(s.tick / 50) % noise === noise - 1;
    const side = asleep ? 0 : noise && s.tick % (noise * 7) === 5 ? (s.tick % 2 ? 1 : -1) : autopilot(s);
    s.step(side);
    steps.push([side, s.tick, s.rot, s.rot6, s.facing, s.turnedAt, s.score, s.chain, s.passed, s.cracks, s.alive,
      s.beams.map((b) => [b.dir, b.color, b.from, b.at, b.lead, STATES.indexOf(b.state)])]);
  }
  console.log(JSON.stringify({ seed: seed * 35791394, steps }));
}
"""


def state(s):
    return [s.tick, s.rot, s.rot6, s.facing, s.turned_at, s.score, s.chain, s.passed, s.cracks, s.alive,
            [[b.dir, b.color, b.origin, b.at, b.lead, b.state] for b in s.beams]]


def main():
    node = subprocess.Popen(["node", "--input-type=module", "-e", NODE], cwd=ROOT,
                            stdout=subprocess.PIPE, text=True, encoding="utf-8")
    games = ticks = deaths = 0
    for line in node.stdout:
        game = json.loads(line)
        s = Sim(game["seed"])
        for side, *expected in game["steps"]:
            s.step(side)
            got = state(s)
            assert got == expected, f"graine {game['seed']}, pas {s.tick}\nPython     {got}\nTypeScript {expected}"
            ticks += 1
        games += 1
        deaths += not s.alive
    assert node.wait() == 0, "Node a échoué"
    assert games == 120 and 0 < deaths < games, (games, deaths)
    print(f"OK : {games} parties ({deaths} perdues), {ticks} pas identiques")


if __name__ == "__main__":
    main()
