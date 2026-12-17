"""Record de l'IA affiché dans le jeu. À relancer après un entraînement,
puis recopier le nombre dans src/shared/records.json.

Meilleur score de la championne sur 1 000 parties, arrêtées comme pour l'humain à 300 obstacles.
"""

import numpy as np
from stable_baselines3 import PPO

from env import MAX_PASSED, Player
from train import OUT

model = PPO.load(OUT / "ppo_1000000", device="cpu")
players = [Player(seed) for seed in range(7_000_000, 7_001_000)]
while live := [p for p in players if p.sim.alive and p.sim.passed < MAX_PASSED]:
    for p, action in zip(live, model.predict(np.stack([p.observe() for p in live]), deterministic=True)[0]):
        p.advance(action)
scores = [p.sim.score for p in players]
print(f"record {max(scores)}, médiane {np.median(scores):.0f}, minimum {min(scores)}, morts {sum(not p.sim.alive for p in players)}")
