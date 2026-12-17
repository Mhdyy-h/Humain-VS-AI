"""Le jeu TypeScript et son portage Python doivent donner exactement les mêmes nombres.
Lancer : python ai/korona/test_parity.py"""

import json
import subprocess
from pathlib import Path

import torch

from sim import ISLES, Sim, make_maps

ROOT = Path(__file__).resolve().parents[2]
GAMES = 120

# Robots contre robots, parfois perturbés par des ordres absurdes.
NODE = """
import { bot, ISLES, Sim } from './src/korona/sim.ts';
import { mulberry32 } from './src/shared/rng.ts';
const games = Array.from({ length: GAMES }, (_, k) => new Sim(k * 17895697));
const rng = mulberry32(9);
console.log(JSON.stringify(games.map((s) => s.isles.map((i) => [i.x, i.y, i.kind, i.owner, i.troops]))));
for (let t = 0; games.some((s) => s.alive); t++) {
  const orders = games.map((s, k) => [1, 2].map((me) => {
    if ((t + 7 * me * (k % 3)) % 20) return [0, 0];
    const m = rng() < [0, 0.1, 0.6][k % 3] ? [Math.floor(rng() * ISLES), Math.floor(rng() * ISLES)] : bot(s, me);
    if (!m) return [0, 0];
    s.send(me, ...m);
    return m;
  }));
  for (const s of games) s.step();
  console.log(JSON.stringify([orders, games.map((s) => [s.tick, s.winner, ...s.isles.map((i) => i.owner), ...s.isles.map((i) => i.troops),
    ...[1, 2].map((me) => s.fleets.filter((f) => f.owner === me).length), s.fleets.reduce((n, f) => n + f.troops * (f.length - f.t) * (f.to + 1), 0)])]));
}
""".replace("GAMES", str(GAMES))


def main():
    node = subprocess.Popen(["node", "--input-type=module", "-e", NODE], cwd=ROOT, stdout=subprocess.PIPE, text=True, encoding="utf-8")
    maps = make_maps(torch.arange(GAMES) * 17895697)
    expected = torch.tensor(json.loads(node.stdout.readline()), dtype=torch.float64)
    assert torch.equal(torch.stack([m.double() for m in maps], 2), expected), "cartes différentes"
    s = Sim(maps, GAMES, torch.float64)
    ticks = 0
    everyone = torch.ones(GAMES, dtype=torch.bool)
    for line in node.stdout:
        orders, want = json.loads(line)
        orders = torch.tensor(orders)
        for me in (1, 2):
            s.send(me, everyone, orders[:, me - 1, 0], orders[:, me - 1, 1])
        ticks += int((s.winner < 0).sum())
        s.step()
        flying = s.f_left > 0
        got = torch.cat([s.tick[:, None].double(), s.winner[:, None].double(), s.owner.double(), s.troops,
                         flying[:, :32].sum(1, keepdim=True).double(), flying[:, 32:].sum(1, keepdim=True).double(),
                         (s.f_troops * s.f_left * (s.f_to + 1)).sum(1, keepdim=True)], 1)
        want = torch.tensor(want, dtype=torch.float64)
        if not torch.equal(got, want):
            g, c = (got != want).nonzero()[0].tolist()
            raise AssertionError(f"pas {int(s.tick[g])}, partie {g}, colonne {c} : Python {got[g, c]}, TypeScript {want[g, c]}")
    wins = [int((s.winner == w).sum()) for w in (0, 1, 2)]
    assert node.wait() == 0 and min(wins[1:]) > 10 and (s.tick == 10800).any()
    print(f"OK : {GAMES} parties ({wins[1]} gagnées par le bas, {wins[2]} par le haut, {wins[0]} égalités), {ticks} pas identiques")


if __name__ == "__main__":
    main()
