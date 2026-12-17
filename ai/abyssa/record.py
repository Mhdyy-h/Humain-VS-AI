"""Record de l'IA affiché dans le jeu. À relancer après un entraînement,
puis recopier le nombre dans src/shared/records.json.

    python ai/abyssa/record.py            meilleur score sur 1 000 parties jamais vues
    python ai/abyssa/record.py courbe     niveau de chaque réseau gardé, sur 100 parties

Comme pour l'humain, la partie s'arrête à 200 bulles.
"""

import json
import sys
from multiprocessing import Pool

import numpy as np
import torch

from env import Net, full_speed
from search import think
from sim import Sim
from train import FINISH, OUT

SIMS = 200  # plus qu'à l'entraînement : ici, chaque coup compte
WORKERS = 10


def play(job):
    """Joue les graines données. sims = 0 : le réseau joue seul, sans réfléchir."""
    path, seeds, sims = job
    full_speed()
    torch.set_num_threads(1)
    net = Net()
    if path:
        net.load_state_dict(torch.load(path, map_location="cpu", weights_only=True))
    games = [Sim(seed) for seed in seeds]
    live = games
    while live := [s for s in live if s.alive and s.drops < FINISH]:
        states = [(s.cols, s.queue, s.drops) for s in live]
        visits, _ = think(net, states, max(1, sims))
        if not sims:
            visits = legal_intuition(net, states)
        for s, v in zip(live, visits):
            s.step(int(np.argmax(v)))
    return [(s.score, s.drops, s.alive) for s in games]


def legal_intuition(net, states):
    from env import see
    from sim import legal
    priors, _ = net.guess([see(*s) for s in states])
    return [[p if c in legal(s[0], s[1][0]) else -1 for c, p in enumerate(prior)] for s, prior in zip(states, priors)]


def evaluate(pool, path, seeds, sims):
    parts = pool.map(play, [(path, list(seeds)[i::WORKERS * 2], sims) for i in range(WORKERS * 2)], chunksize=1)
    games = [g for part in parts for g in part]
    scores = [g[0] for g in games]
    return {"max": max(scores), "median": int(np.median(scores)), "min": min(scores),
            "drops": round(float(np.mean([g[1] for g in games]))),
            "finished_pct": round(100 * float(np.mean([g[2] for g in games])), 1)}


if __name__ == "__main__":
    with Pool(WORKERS) as pool:
        if sys.argv[1:] == ["courbe"]:
            curve = json.loads((OUT / "alphazero.json").read_text())
            for row in curve:
                path = OUT / f"reseau_{row['decisions']}.pt"
                row["seul"] = evaluate(pool, path, range(3_000_000_000, 3_000_000_100), 0)
                row["avec_reflexion"] = evaluate(pool, path, range(3_000_000_000, 3_000_000_100), 48)
                print(row["decisions"], row["seul"], row["avec_reflexion"], flush=True)
            (OUT / "alphazero.json").write_text(json.dumps(curve, indent=1))
        else:
            last = json.loads((OUT / "alphazero.json").read_text())[-1]["decisions"]
            print(evaluate(pool, OUT / f"reseau_{last}.pt", range(3_100_000_000, 3_100_001_000), SIMS))
