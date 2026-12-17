"""Entraîne l'IA de DERIVA avec SAC (Soft Actor-Critic), écrit à la main, sur la carte graphique.

    python ai/deriva/train.py

Quatre idées :
- le pilote (acteur) ne choisit pas dans une liste : il donne un nombre pour le volant et un pour la pédale ;
- deux juges (critiques) notent ses gestes, et on croit toujours le plus sévère des deux ;
- le pilote est récompensé s'il reste varié (entropie) : il explore sans qu'on ajoute de hasard ;
- la mémoire garde 2 millions de souvenirs, relus plusieurs fois.
Écrit les réseaux et la courbe (sac.json) dans ai/deriva/models/.
"""

import copy
import json
import sys
import time
from pathlib import Path

import torch
import torch.nn as nn
import torch.nn.functional as F

from env import ACTIONS, OBS, Cars, full_speed
from sim import DURATION, make_roads

OUT = Path(__file__).resolve().parent / "models"
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

CARS = 4096  # voitures simulées en même temps : la carte graphique n'en est pas plus lente
STEPS = 6000  # décisions de chaque voiture
MEMORY = 500  # dernières décisions de chaque voiture gardées : 2 millions de souvenirs
BATCH = 2048
UPDATES = 8  # corrections après chaque décision
GAMMA = 0.985
TAU = 0.005  # vitesse à laquelle les juges de référence suivent les vrais
LR = 3e-4
SCALE = 0.1  # les points sont divisés par 10 pour les réseaux
EVAL_SEEDS = range(3_000_000_000, 3_000_000_200)
CHECKPOINTS = [0, 100, 250, 500, 1000, 1500, 2000, 3000, 4000, 5000, 6000]


def mlp(inputs, outputs, hidden=256):
    return nn.Sequential(nn.Linear(inputs, hidden), nn.ReLU(), nn.Linear(hidden, hidden), nn.ReLU(), nn.Linear(hidden, outputs))


class Actor(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = mlp(OBS, 2 * ACTIONS)

    def forward(self, obs):
        """Un geste tiré au sort autour du geste préféré, et sa (log-)probabilité."""
        mean, spread = self.net(obs).chunk(2, 1)
        std = spread.clamp(-5, 2).exp()
        noise = torch.randn_like(mean)
        raw = mean + std * noise
        action = torch.tanh(raw)  # ramené entre -1 et 1
        log = -0.5 * noise**2 - std.log() - 0.919 - 2 * (0.6931 - raw - F.softplus(-2 * raw))
        return action, log.sum(1)

    def best(self, obs):
        return torch.tanh(self.net(obs).chunk(2, 1)[0])


class Critics(nn.Module):
    def __init__(self):
        super().__init__()
        self.a = mlp(OBS + ACTIONS, 1)
        self.b = mlp(OBS + ACTIONS, 1)

    def forward(self, obs, action):
        x = torch.cat([obs, action], 1)
        return self.a(x)[:, 0], self.b(x)[:, 0]


@torch.no_grad()
def evaluate(actor, roads):
    """Parties complètes, sans hasard. Renvoie les scores et quelques mesures de style."""
    cars = Cars(roads, len(roads))
    drift = hits = 0
    for _ in range(DURATION // 4):
        cars.step(actor.best(cars.observe()))
        drift = drift + cars.sim.drifting.float().mean()
        hits = hits + cars.sim.touching.float()
    score = cars.sim.score
    return score, {"max": int(score.max()), "median": int(score.median()), "min": int(score.min()),
                   "meters": int(cars.sim.far.median()), "style": int(cars.sim.style.median()),
                   "drift_pct": round(100 * float(drift) / (DURATION // 4)), "clean_pct": round(100 * float((hits == 0).float().mean()))}


def main(out=OUT, steps=STEPS, seed=0):
    full_speed()
    out.mkdir(exist_ok=True)
    torch.manual_seed(seed)
    roads = make_roads(torch.randint(2**31, (8192,), device=DEVICE))
    exam = make_roads(torch.tensor(list(EVAL_SEEDS), device=DEVICE))
    cars = Cars(roads, CARS)
    cars.sim.tick = torch.randint(DURATION // 4, (CARS,), device=DEVICE) * 4  # les parties ne finissent pas toutes ensemble

    actor, critics = Actor().to(DEVICE), Critics().to(DEVICE)
    reference = copy.deepcopy(critics)
    log_alpha = torch.tensor(-2.3, device=DEVICE, requires_grad=True)  # prix de la variété, réglé tout seul
    learn_actor = torch.optim.Adam(actor.parameters(), LR)
    learn_critics = torch.optim.Adam(critics.parameters(), LR)
    learn_alpha = torch.optim.Adam([log_alpha], LR)

    seen = torch.zeros(MEMORY + 1, CARS, OBS, device=DEVICE)
    done = torch.zeros(MEMORY + 1, CARS, ACTIONS, device=DEVICE)
    gain = torch.zeros(MEMORY + 1, CARS, device=DEVICE)
    cut = torch.zeros(MEMORY + 1, CARS, device=DEVICE)  # 1 : la partie s'est arrêtée là, la suite n'a rien à voir

    curve, start = [], time.time()
    obs = cars.observe()
    for step in range(steps + 1):
        if step in CHECKPOINTS:
            row = {"step": step, "decisions": step * CARS, "seconds": round(time.time() - start),
                   "alpha": round(log_alpha.exp().item(), 4), **evaluate(actor, exam)[1]}
            curve.append(row)
            torch.save(actor.state_dict(), out / f"pilote_{step}.pt")
            (out / "sac.json").write_text(json.dumps(curve, indent=1))
            print(row, flush=True)

        with torch.no_grad():
            action = actor(obs)[0] if step > 50 else torch.rand(CARS, ACTIONS, device=DEVICE) * 2 - 1
            at = step % (MEMORY + 1)
            seen[at], done[at] = obs, action
            gain[at] = cars.step(action) * SCALE
            over = cars.sim.tick >= DURATION
            cut[at] = over.float()
            cars.reset(over, torch.randint(len(roads), (CARS,), device=DEVICE))
            obs = cars.observe()
        if step < 50:
            continue

        for _ in range(UPDATES):
            # Un souvenir et celui d'après ; jamais à cheval sur la case qu'on vient d'écrire.
            back = torch.randint(1, min(step, MEMORY), (BATCH,), device=DEVICE)
            t = (at - back) % (MEMORY + 1)
            n = torch.randint(CARS, (BATCH,), device=DEVICE)
            s, a, r, keep, after = seen[t, n], done[t, n], gain[t, n], 1 - cut[t, n], seen[(t + 1) % (MEMORY + 1), n]
            alpha = log_alpha.exp().detach()
            with torch.no_grad():
                move, log = actor(after)
                target = r + GAMMA * (torch.min(*reference(after, move)) - alpha * log)
            q1, q2 = critics(s, a)
            loss = (keep * ((q1 - target) ** 2 + (q2 - target) ** 2)).mean()
            learn_critics.zero_grad(set_to_none=True)
            loss.backward()
            learn_critics.step()

            move, log = actor(s)
            loss = (alpha * log - torch.min(*critics(s, move))).mean()
            learn_actor.zero_grad(set_to_none=True)
            loss.backward()
            learn_actor.step()

            loss = -(log_alpha * (log.detach().mean() - ACTIONS))  # entropie visée : -2
            learn_alpha.zero_grad(set_to_none=True)
            loss.backward()
            learn_alpha.step()
            with torch.no_grad():
                for old, new in zip(reference.parameters(), critics.parameters()):
                    old.lerp_(new, TAU)


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else OUT, int(sys.argv[2]) if len(sys.argv) > 2 else STEPS, int(sys.argv[3]) if len(sys.argv) > 3 else 0)
