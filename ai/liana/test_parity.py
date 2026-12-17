"""Le jeu TypeScript et son portage Python doivent donner exactement les mêmes nombres.
Lancer : python ai/liana/test_parity.py"""

import json
import subprocess
from pathlib import Path

from sim import Sim

ROOT = Path(__file__).resolve().parents[2]

# Le pilote simple, seul ou perturbé : il finit par tomber à l'eau, sur une plante, ou casse ses lianes.
NODE = """
import { autopilot, Sim } from './src/liana/sim.ts';
const STATES = ['free', 'taken', 'missed'];
for (let seed = 0; seed < 150; seed++) {
  const s = new Sim(seed * 28633115);
  const noise = [0, 61, 17][seed % 3];
  const steps = [];
  while (s.alive && s.passed < 200) {
    const hold = noise && Math.floor(s.tick / 12) % noise === noise - 1 ? !!s.held : autopilot(s);
    s.step(seed % 10 === 9 ? true : hold);
    steps.push([+(seed % 10 === 9 ? true : hold), s.tick, s.x, s.y, s.vx, s.vy, s.length, s.hang, s.score, s.chain, s.passed, s.alive,
      s.held ? s.held.x : null,
      s.anchors.map((a) => [a.x, a.y, a.fragile, a.used, a.passed]),
      s.plants.map((p) => [p.x, p.h]),
      s.fireflies.map((f) => [f.x, f.y, STATES.indexOf(f.state)])]);
  }
  console.log(JSON.stringify({ seed: seed * 28633115, steps }));
}
"""


def state(s):
    return [s.tick, s.x, s.y, s.vx, s.vy, s.length, s.hang, s.score, s.chain, s.passed, s.alive,
            s.held.x if s.held else None,
            [[a.x, a.y, a.fragile, a.used, a.passed] for a in s.anchors],
            [[p.x, p.h] for p in s.plants],
            [[f.x, f.y, f.state] for f in s.fireflies]]


def main():
    node = subprocess.Popen(["node", "--input-type=module", "-e", NODE], cwd=ROOT,
                            stdout=subprocess.PIPE, text=True, encoding="utf-8")
    games = ticks = deaths = best = 0
    for line in node.stdout:
        game = json.loads(line)
        s = Sim(game["seed"])
        for hold, *expected in game["steps"]:
            s.step(bool(hold))
            got = state(s)
            assert got == expected, f"graine {game['seed']}, pas {s.tick}\nPython     {got}\nTypeScript {expected}"
            ticks += 1
        games += 1
        deaths += not s.alive
        best = max(best, s.passed)
    assert node.wait() == 0, "Node a échoué"
    assert games == 150 and deaths > 0 and best > 60, (games, deaths, best)  # les 4 paliers sont couverts
    print(f"OK : {games} parties ({deaths} perdues, {best} lianes au mieux), {ticks} pas identiques au bit près")


if __name__ == "__main__":
    main()
