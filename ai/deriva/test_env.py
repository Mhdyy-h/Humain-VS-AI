"""Vérifie l'équité et ce que voit l'IA. Lancer : python ai/deriva/test_env.py"""

import torch

from env import ACTIONS, OBS, SIGHT, Cars
from sim import GAP, POINTS, make_roads
from train import Actor

N = 16


def cars(roads=None):
    return Cars(make_roads(torch.arange(N)) if roads is None else roads, N)


def test_reaction():
    # Un geste décidé maintenant ne change rien pendant 6 pas (100 ms), comme pour un humain.
    a, b = cars(), cars()
    for c in (a, b):
        for _ in range(10):
            c.step(torch.zeros(N, 2) + torch.tensor([0.0, 1.0]))
    a.step(torch.zeros(N, 2) + torch.tensor([1.0, 1.0]))  # a tourne, b non
    b.step(torch.zeros(N, 2) + torch.tensor([0.0, 1.0]))
    assert torch.equal(a.sim.wheel, b.sim.wheel)
    for c in (a, b):
        c.step(torch.zeros(N, 2))
    assert (a.sim.wheel > b.sim.wheel).all()


def test_sight():
    # La route au-delà de 60 mètres peut changer : l'IA n'en sait rien.
    roads = make_roads(torch.arange(N))
    other = roads.clone()
    other[:, 2 + max(SIGHT) + 1:] = roads.flip(0)[:, 2 + max(SIGHT) + 1:]
    assert torch.equal(cars(roads).observe(), cars(other).observe())
    other[:, 2 + max(SIGHT), 0] += 1
    assert not torch.equal(cars(roads).observe(), cars(other).observe())
    assert max(SIGHT) * GAP <= 60 and POINTS * GAP == 4000


def test_rotation():
    # Tourner la ville entière ne change pas ce que voit le pilote : tout est vu depuis la voiture.
    c, s = 0.6, 0.8
    a = cars()
    for _ in range(30):
        a.step(torch.zeros(N, 2) + torch.tensor([0.2, 1.0]))
    before = a.observe()
    turn = lambda x, y: (c * x - s * y, s * x + c * y)
    roads = a.sim.roads
    for i, j in ((0, 1), (2, 3)):
        roads[:, :, i], roads[:, :, j] = turn(roads[:, :, i].clone(), roads[:, :, j].clone())
    for i, j in (("x", "y"), ("hx", "hy"), ("vx", "vy")):
        x, y = turn(getattr(a.sim, i), getattr(a.sim, j))
        setattr(a.sim, i, x), setattr(a.sim, j, y)
    assert torch.allclose(before, a.observe(), atol=1e-3)


def test_network():
    actor = Actor()
    obs = cars().observe()
    assert obs.shape == (N, OBS)
    action, log = actor(obs.repeat(500, 1))
    assert action.shape == (N * 500, ACTIONS) and action.abs().max() <= 1 and log.isfinite().all()


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("OK", name)
    print("OK", sum(p.numel() for p in Actor().parameters()), "paramètres pour le pilote,", OBS, "observations")
