"""Règles d'équité de l'IA. Lancer : python ai/orbita/test_env.py"""

from env import LANDING, MAX_PASSED, REACTION, Player


def test_reaction_and_rhythm():
    p = Player(1)
    changes = []
    while p.sim.alive and p.sim.tick < 150:  # l'IA « martèle » : elle demande à sauter à chaque décision
        step = p.sim.step
        def spy(jump):
            step(jump)
            if jump:
                changes.append(p.sim.tick)
        p.sim.step = spy
        p.advance(1)
        p.sim.step = step
    assert changes[0] == REACTION + 1, "le premier saut arrive après le temps de réaction"
    gaps = {b - a for a, b in zip(changes, changes[1:])}
    assert gaps == {LANDING}, f"jamais deux sauts sans atterrir : {gaps}"


def test_every_level_is_beatable():
    """Une règle simple, avec les mêmes yeux et les mêmes délais que l'IA, finit toutes les parties."""
    for seed in range(100):
        p = Player(seed)
        while p.sim.passed < MAX_PASSED:
            obs = p.observe()
            assert obs.shape == (15,) and abs(obs).max() <= 1
            p.advance(int(obs[0] == obs[4] and obs[3] < 0.75))  # même orbite que le prochain obstacle, et proche
            assert p.sim.alive, f"graine {seed} : mort après {p.sim.passed} obstacles"


if __name__ == "__main__":
    test_reaction_and_rhythm()
    test_every_level_is_beatable()
    print("OK : règles d'équité respectées, 100 parties finies")
