"""Record de l'IA affiché dans le jeu. À relancer après un entraînement,
puis recopier le nombre dans src/shared/records.json.

Meilleur score de la championne sur 1 000 parties, arrêtées comme pour l'humain à 300 rayons.
"""

import json

import numpy as np
from stable_baselines3 import DQN

from train import OUT, play

curve = json.loads((OUT / "dqn.json").read_text())
best = max(curve, key=lambda row: (row["score_median"], row["finished_pct"]))["step"]
model = DQN.load(OUT / f"dqn_{best}", device="cpu")
sims = play(lambda obs: model.predict(obs, deterministic=True)[0], range(7_000_000, 7_001_000))
scores = [s.score for s in sims]
print(f"championne : étape {best}")
print(f"record {max(scores)}, médiane {np.median(scores):.0f}, minimum {min(scores)}, "
      f"fissures {sum(s.cracks for s in sims)}, explosions {sum(not s.alive for s in sims)}")
