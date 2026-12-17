"""Le jeu TypeScript et son portage Python doivent donner exactement les mêmes nombres.
Lancer : python ai/deriva/test_parity.py"""

import json
import subprocess
from pathlib import Path

import torch

from sim import DURATION, Sim, make_roads

ROOT = Path(__file__).resolve().parents[2]
GAMES = 48

# Quatre conduites : prudente, nerveuse, brouillonne, et pied au plancher dans les murs.
NODE = """
import { autopilot, DURATION, Sim } from './src/deriva/sim.ts';
const games = Array.from({ length: GAMES }, (_, k) => new Sim(k * 28633115));
console.log(JSON.stringify(games.map((s) => [...s.road.x, ...s.road.half, ...s.road.puddle].slice(0))));
for (let t = 0; t < DURATION; t++) {
  console.log(JSON.stringify(games.map((s, k) => {
    const [a, g] = autopilot(s);
    const [steer, gas] = [[a, g], [a * 6, 1], [a * 3 + ((t >> 5) % 3 - 1) * 0.8, (t >> 6) % 5 ? 1 : -1], [((t >> 7) % 3 - 1) * 0.3, 1]][k % 4];
    s.step(steer, gas);
    return [steer, gas, s.x, s.y, s.hx, s.hy, s.vx, s.vy, s.wheel, s.along, s.side, s.far, s.pending, s.style,
      s.at, s.slide, s.chain, s.turbo, s.tick, +s.drifting, +s.wet, +s.touching, s.score];
  })));
}
""".replace("GAMES", str(GAMES))


def main():
    node = subprocess.Popen(["node", "--input-type=module", "-e", NODE], cwd=ROOT,
                            stdout=subprocess.PIPE, text=True, encoding="utf-8")
    roads = make_roads(torch.arange(GAMES) * 28633115, torch.float64)
    expected = torch.tensor(json.loads(node.stdout.readline()), dtype=torch.float64)
    assert torch.equal(torch.cat([roads[:, :, 0], roads[:, :, 4], roads[:, :, 5]], 1), expected), "routes différentes"
    s = Sim(roads, GAMES)
    names = s.FLOATS + s.INTS + s.BOOLS + ("score",)
    hits = wets = 0
    for t in range(DURATION):
        row = torch.tensor(json.loads(node.stdout.readline()), dtype=torch.float64)
        s.step(row[:, 0], row[:, 1])
        got = torch.stack([getattr(s, n).double() for n in names], 1)
        if not torch.equal(got, row[:, 2:]):
            g, c = (got != row[:, 2:]).nonzero()[0].tolist()
            raise AssertionError(f"pas {t + 1}, partie {g}, {names[c]} : Python {got[g, c]}, TypeScript {row[g, c + 2]}")
        hits += int(s.touching.sum())
        wets += int(s.wet.sum())
    assert node.wait() == 0 and hits and wets and s.chain.max() >= 4
    print(f"OK : {GAMES} parties, {GAMES * DURATION} pas identiques au bit près, meilleur score {int(s.score.max())}")


if __name__ == "__main__":
    main()
