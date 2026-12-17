"""L'IA de LIANA joue avec les mêmes limites que l'humain, et son réseau calcule juste.
Lancer : python ai/liana/test_env.py"""

import numpy as np

from env import INPUTS, MAX_PASSED, REACTION, Player
from train import GENES, HIDDEN, breed, decide, play


def test_reaction():
    """Tenir maintenant n'accroche la fleur que 100 ms plus tard."""
    p = Player(1)
    p.advance(False)
    start = p.sim.tick
    p.advance(True)
    assert p.sim.held is None
    p.advance(True)
    assert p.sim.held is not None and p.sim.hang == 2 * 4 - REACTION, (p.sim.hang, start)


def test_network():
    """Le calcul en lot donne la même réponse que le calcul neurone par neurone."""
    rng = np.random.default_rng(0)
    genes = rng.normal(0, 1, (3, GENES))
    obs = rng.normal(0, 1, (3, 4, INPUTS))
    batch = decide(genes, obs)
    for i, g in enumerate(genes):
        w1, b1, w2, b2 = np.split(g, np.cumsum([INPUTS * HIDDEN, HIDDEN, HIDDEN]))
        for j in range(4):
            hidden = [np.tanh(sum(obs[i, j, k] * w1[k * HIDDEN + h] for k in range(INPUTS)) + b1[h]) for h in range(HIDDEN)]
            assert batch[i, j] == (sum(x * w for x, w in zip(hidden, w2)) + b2[0] > 0)


def test_evolution():
    """L'élite passe intacte, et la taille de la population ne bouge pas."""
    rng = np.random.default_rng(0)
    ranked = rng.normal(0, 1, (240, GENES))
    after = breed(rng, ranked, 0.1)
    assert after.shape == ranked.shape and (after[:12] == ranked[:12]).all()


def test_games_end():
    rng = np.random.default_rng(1)
    for sims in play(rng.normal(0, 1, (20, GENES)), [1, 2]):
        for s in sims:
            assert s.passed <= MAX_PASSED + 1


if __name__ == "__main__":
    test_reaction()
    test_network()
    test_evolution()
    test_games_end()
    print("OK : réaction de 100 ms, réseau, évolution et fin de partie")
