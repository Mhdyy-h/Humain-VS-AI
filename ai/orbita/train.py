"""Entraîne une IA sur ORBITA et l'évalue à chaque étape.

    python ai/orbita/train.py            PPO, 1 million de décisions
    python ai/orbita/train.py dqn        DQN, pour comparer

Écrit les modèles dans ai/orbita/models/ et la courbe d'apprentissage dans ai/orbita/models/<algo>.json.
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from stable_baselines3 import DQN, PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.env_checker import check_env
from stable_baselines3.common.env_util import make_vec_env

from env import MAX_PASSED, OrbitaEnv, Player

OUT = Path(__file__).resolve().parent / "models"
STEPS = [0, 10_000, 20_000, 35_000, 50_000, 75_000, 100_000, 110_000, 120_000, 130_000, 140_000, 150_000,
         200_000, 350_000, 500_000, 750_000, 1_000_000]
EVAL_SEEDS = range(1_000_000, 1_000_200)  # toujours les 200 mêmes parties, pour comparer à niveau égal


def evaluate(decide, seeds=EVAL_SEEDS):
    """Joue toutes les parties en parallèle. `decide` : lot d'observations -> lot d'actions."""
    players = [Player(seed) for seed in seeds]
    score_at_30 = {}  # ce qu'affronte un joueur qui meurt au 30e obstacle
    while live := [p for p in players if p.sim.alive and p.sim.passed < MAX_PASSED]:
        for p, action in zip(live, decide(np.stack([p.observe() for p in live]))):
            p.advance(action)
            if p not in score_at_30 and (p.sim.passed >= 30 or not p.sim.alive):
                score_at_30[p] = p.sim.score
    passed = np.array([p.sim.passed for p in players])
    return {
        "passed_mean": round(float(passed.mean()), 1),
        "passed_p10": int(np.percentile(passed, 10)),
        "passed_median": int(np.median(passed)),
        "passed_p90": int(np.percentile(passed, 90)),
        "score_at_30": round(float(np.mean(list(score_at_30.values()))), 1),
        "score_median": int(np.median([p.sim.score for p in players])),
        "seconds_median": round(float(np.median([p.sim.tick for p in players])) / 60, 1),
        "finished_pct": round(100 * float((passed >= MAX_PASSED).mean()), 1),
    }


class Checkpoints(BaseCallback):
    def __init__(self, algo):
        super().__init__()
        self.algo = algo
        self.todo = list(STEPS)
        self.curve = []
        self.start = time.time()

    def _on_step(self):
        if self.todo and self.num_timesteps >= self.todo[0]:
            self.record(self.todo.pop(0))
        return True

    def record(self, step):
        self.model.save(OUT / f"{self.algo}_{step}")
        row = {"step": step, **evaluate(lambda obs: self.model.predict(obs, deterministic=True)[0])}
        self.curve.append(row)
        (OUT / f"{self.algo}.json").write_text(json.dumps(self.curve, indent=1))
        print(f"{time.time() - self.start:5.0f} s  {row}", flush=True)


def main(algo, seed=2):
    OUT.mkdir(exist_ok=True)
    torch.set_num_threads(1)  # même graine, même résultat ; et pas plus lent pour un si petit réseau
    check_env(OrbitaEnv())
    if algo == "ppo":
        # Pas de bonus d'exploration (ent_coef) : il pousse l'IA à « sauter peut-être » à chaque
        # occasion. En partie, où l'on prend l'action la plus probable, elle ne saute alors jamais.
        # La graine compte : sur 0, 1 et 2, seule la 2 réussit. Les autres se coincent dans une
        # tactique facile (sauter en rythme sans regarder) : ne publier que des modèles évalués.
        env = make_vec_env(OrbitaEnv, n_envs=16, seed=seed)
        model = PPO(
            "MlpPolicy", env, n_steps=256, batch_size=256, gamma=0.98, seed=seed, device="cpu",
            learning_rate=lambda left: 3e-4 * left,
        )
    else:
        env = make_vec_env(OrbitaEnv, n_envs=4, seed=0)
        model = DQN(
            "MlpPolicy", env, gamma=0.98, learning_rate=5e-4, buffer_size=200_000, learning_starts=2_000,
            batch_size=128, train_freq=4, gradient_steps=2, target_update_interval=2_000,
            exploration_fraction=0.1, exploration_final_eps=0.01, seed=0, device="cpu",
        )
    model.learn(STEPS[-1], callback=Checkpoints(algo))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "ppo")
