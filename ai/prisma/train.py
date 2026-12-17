"""Entraîne l'IA de PRISMA avec DQN et l'évalue à chaque étape.

    python ai/prisma/train.py

Écrit les modèles et la courbe d'apprentissage (dqn.json) dans ai/prisma/models/.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from stable_baselines3 import DQN
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.env_checker import check_env
from stable_baselines3.common.env_util import make_vec_env

from env import MAX_PASSED, Player, PrismaEnv

OUT = Path(__file__).resolve().parent / "models"
STEPS = [0, 5_000, 10_000, 20_000, 35_000, 50_000, 75_000, 100_000, 125_000, 150_000, 200_000, 250_000, 300_000]
EVAL_SEEDS = range(1_000_000, 1_000_100)  # toujours les 100 mêmes parties


def play(decide, seeds):
    """Joue toutes les parties en parallèle. `decide` : lot d'observations -> lot d'actions."""
    players = [Player(seed) for seed in seeds]
    while live := [p for p in players if p.sim.alive and p.sim.passed < MAX_PASSED]:
        for p, action in zip(live, decide(np.stack([p.observe() for p in live]))):
            p.advance(int(action))
    return [p.sim for p in players]


def evaluate(decide, seeds=EVAL_SEEDS):
    sims = play(decide, seeds)
    return {
        "passed_mean": round(float(np.mean([s.passed for s in sims])), 1),
        "score_median": int(np.median([s.score for s in sims])),
        "score_max": max(s.score for s in sims),
        "cracks_mean": round(float(np.mean([s.cracks for s in sims])), 2),
        "finished_pct": round(100 * float(np.mean([s.alive for s in sims])), 1),
    }


class Checkpoints(BaseCallback):
    def __init__(self):
        super().__init__()
        self.todo = list(STEPS)
        self.curve = []
        self.start = time.time()

    def _on_step(self):
        if self.todo and self.num_timesteps >= self.todo[0]:
            step = self.todo.pop(0)
            self.model.save(OUT / f"dqn_{step}")
            row = {"step": step, "seconds": round(time.time() - self.start),
                   **evaluate(lambda obs: self.model.predict(obs, deterministic=True)[0])}
            self.curve.append(row)
            (OUT / "dqn.json").write_text(json.dumps(self.curve, indent=1))
            print(row, flush=True)
        return True


def main(seed=0, **overrides):
    OUT.mkdir(exist_ok=True)
    torch.set_num_threads(1)
    check_env(PrismaEnv())
    settings = dict(
        policy_kwargs={"net_arch": [128, 128]},
        gamma=0.95,
        learning_rate=lambda left: 2e-4 * left + 1e-5,
        buffer_size=200_000,  # la mémoire où DQN repioche ses anciennes décisions
        learning_starts=5_000,
        batch_size=256,
        train_freq=4, gradient_steps=8,
        target_update_interval=2_000,
        exploration_fraction=0.4, exploration_final_eps=0.02,
    ) | overrides
    model = DQN("MlpPolicy", make_vec_env(PrismaEnv, n_envs=8, seed=seed), seed=seed, device="cpu", **settings)
    model.learn(STEPS[-1], callback=Checkpoints())


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 0)
