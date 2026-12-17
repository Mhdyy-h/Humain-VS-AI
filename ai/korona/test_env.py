"""Vérifie l'équité et ce que voit l'IA. Lancer : python ai/korona/test_env.py"""

import torch

from env import ACT_EVERY, FEATURES, NOTHING, REACTION, Net, allowed, obey, see, trips_of
from sim import ISLES, Sim, make_maps

N = 64
TWIN = torch.tensor([i ^ 1 for i in range(ISLES - 1)] + [ISLES - 1])


def war(steps=12):
    """Des parties en cours, jouées au hasard."""
    torch.manual_seed(0)
    sim = Sim(make_maps(torch.arange(N)), N)
    for _ in range(steps):
        orders = [torch.multinomial(allowed(sim, me).float(), 1)[:, 0] for me in (1, 2)]
        obey(sim, *orders)
    return sim


def test_same_eyes():
    # Le camp du haut voit exactement ce que verrait le camp du bas à sa place.
    sim = war()
    flip = Sim(sim.maps, N)
    flip.owner = torch.where(sim.owner > 0, 3 - sim.owner, 0)[:, TWIN]
    flip.troops, flip.tick = sim.troops[:, TWIN], sim.tick
    half = sim.f_left.shape[1] // 2
    swap = torch.cat([torch.arange(half, 2 * half), torch.arange(half)])
    flip.f_left, flip.f_troops, flip.f_to = sim.f_left[:, swap], sim.f_troops[:, swap], TWIN[sim.f_to[:, swap]]
    assert torch.allclose(see(sim, 2), see(flip, 1)[:, TWIN], atol=1e-5)


def test_rhythm():
    # Au plus un ordre toutes les demi-secondes, 0,2 s après avoir regardé.
    assert 60 / ACT_EVERY == 2 and REACTION == 12
    sim = Sim(make_maps(torch.arange(N)), N)
    sent = torch.full((N,), 0 * ISLES + 2)
    for t in range(ACT_EVERY):
        if t == REACTION:
            assert (sim.f_left == 0).all()
        if t == REACTION:
            sim.send(1, sent < NOTHING, sent // ISLES, sent % ISLES)
        sim.step()
    assert ((sim.f_left > 0).sum(1) == 1).all()


def test_allowed():
    sim = war()
    can = allowed(sim, 1)
    assert can.shape == (N, NOTHING + 1) and can[:, NOTHING].all()
    for g, order in can[:, :NOTHING].nonzero().tolist():
        assert sim.owner[g, order // ISLES] == 1 and order // ISLES != order % ISLES


def test_order_of_isles():
    # Changer la numérotation des îles ne change pas la décision : le réseau raisonne sur l'ensemble.
    sim, net = war(), Net()
    mix = torch.randperm(ISLES)
    notes, value = net(see(sim, 1), trips_of(sim))
    notes2, value2 = net(see(sim, 1)[:, mix], trips_of(sim)[:, mix][:, :, mix])
    assert torch.allclose(value, value2, atol=1e-4)
    assert torch.allclose(notes[:, :NOTHING].view(N, ISLES, ISLES)[:, mix][:, :, mix], notes2[:, :NOTHING].view(N, ISLES, ISLES), atol=1e-4)


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("OK", name)
    print("OK", sum(p.numel() for p in Net().parameters()), "paramètres,", FEATURES, "nombres par île")
