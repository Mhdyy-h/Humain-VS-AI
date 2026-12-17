"""L'IA de PRISMA joue avec les mêmes limites que l'humain, et ce qu'on lui montre est vrai.
Lancer : python ai/prisma/test_env.py"""

import random

from env import MAX_PASSED, REACTION, TAP, TURN, Player


def test_reaction():
    """Un mouvement décidé maintenant ne change la face tournée vers le rayon que 150 ms plus tard."""
    p = Player(1)
    while p.sim.tick < 40:
        p.advance(0)
    start = p.sim.tick
    p.advance(2)
    while p.sim.facing == 0:
        assert p.sim.tick < start + 60
        p.advance(0)
    assert p.sim.turned_at - start == REACTION + TURN // 2, p.sim.turned_at - start


def test_taps_and_promises():
    """Pas plus vite qu'un doigt, et le sort annoncé d'un rayon est toujours celui qui arrive."""
    rng = random.Random(0)
    checked = 0
    for seed in range(60):
        p = Player(seed)
        last_rot, last_tap = 0, -TAP
        promise = None
        while p.sim.alive and p.sim.passed < MAX_PASSED:
            cracks = p.sim.cracks
            # Un joueur moyen : suit l'observation, et se trompe une fois sur dix
            obs = p.observe()
            assert len(obs) == 18 and abs(obs).max() <= 1
            good = 2 if obs[4] > 0 else 1 if obs[3] > 0 else 0
            p.advance(rng.randrange(3) if rng.random() < 0.1 else good if obs[1] < 0.3 else 0)
            s = p.sim
            if s.rot != last_rot:
                assert abs(s.rot - last_rot) == 1 and s.tick - last_tap >= TAP, (seed, s.tick)
                last_rot, last_tap = s.rot, s.tick
            if promise and promise[0] <= s.tick:
                assert (s.cracks > cracks) == (promise[1] < 0), (seed, s.tick, promise)
                checked += 1
                promise = None
            if p.locked[0] > s.tick:
                promise = p.locked
    assert checked > 500, checked


if __name__ == "__main__":
    test_reaction()
    test_taps_and_promises()
    print("OK : réaction de 100 ms, rythme humain, observations exactes")
