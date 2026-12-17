"""Le jeu TypeScript et son portage Python doivent donner exactement les mêmes nombres.
Lancer : python ai/abyssa/test_parity.py"""

import json
import subprocess
from pathlib import Path

from sim import Sim

ROOT = Path(__file__).resolve().parents[2]

# Le pilote simple, seul ou perturbé, et un joueur au hasard.
NODE = """
import { autopilot, COLS, Sim } from './src/abyssa/sim.ts';
for (let seed = 0; seed < 600; seed++) {
  const s = new Sim(seed * 28633115);
  const steps = [];
  while (s.alive && s.drops < 300) {
    const random = seed % 3 === 2 || (seed % 3 === 1 && s.drops % 7 === 3);
    const col = random ? (s.drops * 7 + seed) % COLS : autopilot(s);
    const c = s.can(col) ? col : autopilot(s);
    const waves = s.step(c);
    steps.push([c, s.cols, s.queue, s.score, s.drops, s.alive, waves.length]);
  }
  console.log(JSON.stringify({ seed: seed * 28633115, steps }));
}
"""


def main():
    node = subprocess.Popen(["node", "--input-type=module", "-e", NODE], cwd=ROOT,
                            stdout=subprocess.PIPE, text=True, encoding="utf-8")
    games = moves = deaths = chain = whales = 0
    for line in node.stdout:
        game = json.loads(line)
        s = Sim(game["seed"])
        for col, *expected in game["steps"]:
            s.step(col)
            got = [[list(c) for c in s.cols], s.queue, s.score, s.drops, s.alive, s.chain]
            assert got == expected, f"graine {game['seed']}, coup {s.drops}\nPython     {got}\nTypeScript {expected}"
            moves += 1
            chain = max(chain, s.chain)
            whales += any(10 in c for c in s.cols)
        games += 1
        deaths += not s.alive
    assert node.wait() == 0, "Node a échoué"
    assert games == 600 and deaths > 300 and chain >= 6 and whales, (games, deaths, chain, whales)
    print(f"OK : {games} parties ({deaths} perdues), {moves} coups identiques, chaîne la plus longue : {chain}")


if __name__ == "__main__":
    main()
