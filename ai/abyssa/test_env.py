"""Vérifie l'équité et la recherche. Lancer : python ai/abyssa/test_env.py"""

import random

import numpy as np
import torch

from env import Net, encode, see
from search import Tree, think
from sim import EMPTY, Sim, launch, legal
from train import FINISH, lessons, mirror


def grid(*cols):
    return tuple(tuple(c) for c in cols) + ((),) * (5 - len(cols))


def positions(n):
    """Des positions de vraies parties jouées au hasard."""
    rng, found = random.Random(0), []
    for seed in range(n):
        s = Sim(seed)
        for _ in range(rng.randrange(45)):
            if s.alive:
                s.step(rng.choice(legal(s.cols, s.queue[0])))
        if s.alive:
            found.append((s.cols, tuple(s.queue), s.drops))
    return found


def test_fairness():
    # Même grille, mêmes bulles visibles : l'IA voit la même chose, quelle que soit la graine et le nombre de coups.
    a, b = Sim(1), Sim(2)
    a.cols = b.cols = grid([3, 1], [2])
    a.queue = b.queue = [1, 4]
    assert see(a.cols, a.queue, 60) == see(b.cols, b.queue, 199)
    # La recherche ne reçoit que la grille, les deux bulles visibles et le nombre de coups : jamais la partie.
    assert Tree.__init__.__code__.co_varnames[:4] == ("self", "cols", "queue", "drops")


def test_view():
    view = encode([see(grid([3, 0], [10]), (0, 6), 25)])[0].tolist()
    assert view == [4, 1, 0, 0, 0, 11] + [0] * 19 + [1, 7, 2]
    assert len(view) == 28


def test_mirror():
    # Jouer à droite sur une grille retournée, c'est jouer à gauche sur la grille d'origine.
    for cols, (now, _), _ in positions(300):
        for c in legal(cols, now):
            assert launch(cols, c, now)[0] == launch(cols[::-1], 4 - c, now)[0][::-1]
            assert launch(cols, c, now)[1:] == launch(cols[::-1], 4 - c, now)[1:]
    cols, queue, drops = positions(50)[-1]
    views, visits = mirror(encode([see(cols, queue, drops)]), torch.tensor([[1, 2, 3, 4, 5]]))
    assert views[0].tolist() == encode([see(cols[::-1], queue, drops)])[0].tolist()
    assert visits[0].tolist() == [5, 4, 3, 2, 1]


def test_lessons():
    _, _, targets = lessons([[[0], [1], 100], [[0], [1], 0], [[0], [1], 200]], 0.0)
    assert np.allclose(targets, [1 + 0.99 * 0.99 * 2, 0.99 * 2, 2])


def test_search():
    torch.manual_seed(0)
    net = Net()
    states = positions(200)
    visits, _ = think(net, states, 48)
    for (cols, queue, _), v in zip(states, visits):
        assert sum(v) == 48
        assert all(n == 0 for c, n in enumerate(v) if c not in legal(cols, queue[0]))  # jamais un coup interdit
    # Grille presque pleine, réseau qui ne sait rien : la réflexion seule trouve le coup qui sauve.
    nearly = grid([1, 2, 1, 2, 1], [3, 4, 3, 4, 3], [5, 6, 5, 6, 5], [7, 8, 7, 8, 7], [9, 2, 9, 2])
    for now, best in ((5, 2), (3, 1)):
        visits, _ = think(net, [(nearly, (now, 6), 60)], 200)
        assert int(np.argmax(visits[0])) == best, (now, visits)


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("OK", name)
    print("OK", sum(p.numel() for p in Net().parameters()), "paramètres, fin à", FINISH)
