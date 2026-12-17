"""Entraîne l'IA d'ABYSSA avec l'algorithme d'AlphaZero, écrit à la main.

    python ai/abyssa/train.py

Deux équipes travaillent en même temps :
- 9 joueurs jouent sans arrêt. Avant chaque coup ils réfléchissent (search.py) ;
- un élève corrige le réseau : son intuition doit deviner du premier coup d'oeil ce que
  la réflexion a trouvé, et les points que la partie a vraiment donnés.
Le réseau corrigé repart chez les joueurs : la réflexion devient meilleure, donc l'exemple aussi.
Écrit les réseaux et la courbe (alphazero.json) dans ai/abyssa/models/.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.multiprocessing as mp
import torch.nn.functional as F
from torch.nn.utils import parameters_to_vector, vector_to_parameters

from env import CELLS, COLS, GAMMA, ROWS, SCALE, Net, full_speed, see
from search import think
from sim import Sim

OUT = Path(__file__).resolve().parent / "models"
FINISH = 200  # bulles, comme pour l'humain

PLAYERS = 9  # processus qui jouent
GAMES = 32  # parties menées de front par chacun
SIMS = 48  # suites imaginées avant chaque coup
DECISIONS = 4_000_000
MEMORY = 400_000  # positions gardées pour l'élève
BATCH = 1024
REPLAY = 4  # chaque position est étudiée 4 fois en moyenne
CHECKPOINTS = [0, 25_000, 50_000, 100_000, 200_000, 400_000, 700_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 4_000_000]


def lessons(game, last):
    """Transforme une partie finie en leçons. `last` : note de la position finale, 0 si la partie est perdue."""
    for step in reversed(game):
        step[2] = last = step[2] / SCALE + GAMMA * last  # les points du coup, plus tous ceux qui ont suivi
    views, visits, targets = zip(*game)
    return np.array(views, np.int8), np.array(visits, np.float32), np.array(targets, np.float32)


def player(number, weights, out):
    full_speed()
    torch.set_num_threads(1)
    rng = np.random.default_rng([number, time.time_ns()])
    net = Net()
    new = lambda: Sim(int(rng.integers(2**31)))  # sous 2 milliards ; les parties d'examen ont d'autres graines
    sims, games = [new() for _ in range(GAMES)], [[] for _ in range(GAMES)]
    turn = 0
    while True:
        if turn % 20 == 0:
            vector_to_parameters(weights.clone(), net.parameters())
        turn += 1
        states = [(s.cols, s.queue, s.drops) for s in sims]
        visits, notes = think(net, states, SIMS, rng)
        for i, s in enumerate(sims):
            if s.drops >= FINISH:  # arrêt au bout : la dernière note remplace les points qui auraient suivi
                out.put((*lessons(games[i], notes[i]), s.score, s.drops))
                sims[i], games[i] = new(), []
                continue
            chances = np.array(visits[i], np.float64) ** 2  # surtout les coups préférés, parfois un autre
            col = int(rng.choice(COLS, p=chances / chances.sum()))
            games[i].append([see(*states[i]), visits[i], s.step(col)])
            if not s.alive:
                out.put((*lessons(games[i], 0.0), s.score, s.drops))
                sims[i], games[i] = new(), []


def mirror(views, visits):
    """Gauche et droite jouent le même rôle : chaque leçon en vaut deux."""
    grid = views[:, :CELLS].view(-1, COLS, ROWS).flip(1).flatten(1)
    return torch.cat([grid, views[:, CELLS:]], 1), visits.flip(1)


def main(out=OUT, decisions=DECISIONS):
    out.mkdir(exist_ok=True)
    full_speed()
    torch.manual_seed(0)
    torch.set_num_threads(4)
    net = Net()
    weights = parameters_to_vector(net.parameters()).detach().clone().share_memory_()
    queue = mp.Queue(200)
    crew = [mp.Process(target=player, args=(i, weights, queue), daemon=True) for i in range(PLAYERS)]
    for p in crew:
        p.start()

    optimizer = torch.optim.Adam(net.parameters(), lr=1e-3, weight_decay=1e-5)
    views = torch.zeros(MEMORY, CELLS + 3, dtype=torch.int8)
    visits = torch.zeros(MEMORY, COLS)
    targets = torch.zeros(MEMORY)
    seen = studied = games = 0
    recent, losses, curve, start = [], [], [], time.time()
    todo = [c for c in CHECKPOINTS if c <= decisions]
    while todo:
        while todo and seen >= todo[0]:
            name = todo.pop(0)
            torch.save(net.state_dict(), out / f"reseau_{name}.pt")
            row = {"decisions": name, "seconds": round(time.time() - start), "games": games,
                   "score": round(float(np.mean([r[0] for r in recent]))) if recent else None,
                   "drops": round(float(np.mean([r[1] for r in recent]))) if recent else None,
                   "loss": np.round(np.mean(losses, 0), 3).tolist() if losses else None}
            curve.append(row)
            (out / "alphazero.json").write_text(json.dumps(curve, indent=1))
            print(row, flush=True)
            losses = []
        while not queue.empty() or seen < 10_000 and todo:
            v, p, t, score, drops = queue.get()
            at = np.arange(seen, seen + len(v)) % MEMORY
            for memory, new in ((views, v), (visits, p), (targets, t)):
                memory[at] = torch.from_numpy(new)
            seen += len(v)
            games += 1
            recent = (recent + [(score, drops)])[-200:]
            if todo and seen >= todo[0]:
                break
        if studied >= seen * REPLAY:
            time.sleep(0.01)
            continue
        for group in optimizer.param_groups:
            group["lr"] = 1e-3 * max(0.1, 1 - seen / decisions)
        pick = torch.randint(min(seen, MEMORY), (BATCH,))
        x, wanted = views[pick].long() + 1, visits[pick] ** 2  # au carré : on retient surtout les coups préférés
        half = BATCH // 2
        x[:half], wanted[:half] = mirror(x[:half], wanted[:half])
        logits, value = net(x)
        intuition = -(wanted / wanted.sum(1, keepdim=True) * logits.log_softmax(1)).sum(1).mean()
        judgement = F.smooth_l1_loss(value, targets[pick])
        optimizer.zero_grad()
        (intuition + judgement).backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        optimizer.step()
        weights.copy_(parameters_to_vector(net.parameters()).detach())
        studied += BATCH
        losses.append((intuition.item(), judgement.item()))
    for p in crew:
        p.terminate()


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else OUT, int(sys.argv[2]) if len(sys.argv) > 2 else DECISIONS)
