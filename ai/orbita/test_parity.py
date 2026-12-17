"""Le jeu TypeScript et son portage Python doivent donner exactement les mêmes nombres.

Node joue des parties et note l'état après chaque pas ; Python rejoue les mêmes
actions et compare sans aucune tolérance. Lancer : python ai/orbita/test_parity.py
"""

import json
import subprocess
from pathlib import Path

from sim import KINDS, Sim, lane_at

ROOT = Path(__file__).resolve().parents[2]

# Un tiers de pilotes parfaits ; les autres sautent au hasard et s'endorment par moments, donc perdent.
NODE = """
import { autopilot, laneAt, Sim } from './src/orbita/sim.ts';
const STATES = ['free', 'taken', 'missed'];
for (let seed = 0; seed < 120; seed++) {
  const s = new Sim(seed * 35791394);          // couvre tout l'intervalle des graines 32 bits
  const noise = [0, 13, 29][seed % 3];
  const steps = [];
  while (s.alive && s.passed < 200) {
    const asleep = noise > 0 && Math.floor(s.tick / 30) % noise === noise - 1;
    const jump = !asleep && (autopilot(s) || (noise > 0 && s.tick % (noise * 3) === 5));
    s.step(jump);
    steps.push([+jump, s.tick, s.angle, s.speed, s.lane, s.pos, s.score, s.chain, s.passed, s.alive,
      s.obstacles.map((o) => [o.kind, o.lane, o.at, o.closing, o.grazed, o.passed, laneAt(o, s.tick)]),
      s.dust.map((d) => [d.lane, d.at, STATES.indexOf(d.state)])]);
  }
  console.log(JSON.stringify({ seed: seed * 35791394, steps }));
}
"""


def state(s):
    return [
        s.tick, s.angle, s.speed, s.lane, s.pos, s.score, s.chain, s.passed, s.alive,
        [[KINDS[o.kind], o.lane, o.at, o.closing, o.grazed, o.passed, lane_at(o, s.tick)] for o in s.obstacles],
        [[d.lane, d.at, d.state] for d in s.dust],
    ]


def main():
    node = subprocess.Popen(
        ["node", "--input-type=module", "-e", NODE],
        cwd=ROOT, stdout=subprocess.PIPE, text=True, encoding="utf-8",
    )
    games = ticks = deaths = 0
    kinds = set()
    for line in node.stdout:
        game = json.loads(line)
        s = Sim(game["seed"])
        for jump, *expected in game["steps"]:
            s.step(bool(jump))
            got = state(s)
            assert got == expected, f"graine {game['seed']}, pas {s.tick}\nPython     {got}\nTypeScript {expected}"
            ticks += 1
        kinds.update(KINDS[o.kind] for o in s.obstacles)
        games += 1
        deaths += not s.alive
    assert node.wait() == 0, "Node a échoué"
    assert games == 120 and 0 < deaths < games and kinds == set(KINDS), (games, deaths, kinds)
    print(f"OK : {games} parties ({deaths} perdues), {ticks} pas identiques au bit près")


if __name__ == "__main__":
    main()
