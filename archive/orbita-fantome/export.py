"""Exporte les IA choisies pour le jeu. Lancer après chaque entraînement : python ai/export.py

src/brains.json        poids des réseaux, chargés par src/bot.ts
src/brains.check.json  parties jouées par les modèles d'origine ; bot.test.ts doit retrouver les mêmes
"""

import json

import numpy as np
from stable_baselines3 import PPO

from env import Player
from train import OUT

SRC = OUT.parent.parent / "src"
# Choisis pour leur score médian croissant : 24, 47 et 489 points.
LEVELS = {"debutante": 100_000, "entrainee": 120_000, "championne": 1_000_000}
CHECK_GAMES = 40
CHECK_PASSED = 120

brains, check = {}, {}
for name, step in LEVELS.items():
    model = PPO.load(OUT / f"ppo_{step}", device="cpu")
    hidden = model.policy.mlp_extractor.policy_net
    brains[name] = [
        {"w": [round(v, 4) for v in layer.weight.flatten().tolist()], "b": [round(v, 4) for v in layer.bias.tolist()]}
        for layer in (hidden[0], hidden[2], model.policy.action_net)
    ]

    players = [Player(seed) for seed in range(CHECK_GAMES)]
    while live := [p for p in players if p.sim.alive and p.sim.passed < CHECK_PASSED]:
        for p, action in zip(live, model.predict(np.stack([p.observe() for p in live]), deterministic=True)[0]):
            p.advance(action)
    check[name] = [[p.sim.tick, p.sim.passed, p.sim.score, p.sim.alive] for p in players]

(SRC / "brains.json").write_text(json.dumps(brains, separators=(",", ":")))
(SRC / "brains.check.json").write_text(json.dumps(check, separators=(",", ":")))
print({k: np.mean(v, axis=0).round(2).tolist() for k, v in check.items()})
