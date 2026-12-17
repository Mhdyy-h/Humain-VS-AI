"""Entraîne l'IA de KORONA par self-play : elle joue contre elle-même, sur la carte graphique.

    python ai/korona/train.py

Le réseau est corrigé par PPO, comme dans ORBITA, mais écrit ici à la main. La nouveauté est
l'adversaire. Sur 4 parties : 2 contre elle-même, 1 contre une ancienne version d'elle-même et
1 contre un robot écrit à la main. Sans le robot, elle devenait imbattable contre son propre
style, et faible contre tous les autres.
Écrit les réseaux et la courbe (selfplay.json) dans ai/korona/models/.
"""

import copy
import json
import random
import sys
import time
from pathlib import Path

import torch
from torch.distributions import Categorical

from env import Net, allowed, full_speed, obey, robot, see, trips_of
from sim import FLEETS, ISLES, Sim, make_maps

OUT = Path(__file__).resolve().parent / "models"
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

GAMES = 4096  # parties en même temps
ROUNDS = 220
LENGTH = 32  # décisions jouées entre deux leçons
EPOCHS = 2
BATCH = 16_384
GAMMA = 0.997
LAMBDA = 0.95
CLIP = 0.2
VARIETY = 0.01  # bonus d'entropie
LR = 5e-4
SNAPSHOT = 10  # une ancienne version est gardée toutes les 10 leçons
CHECKPOINTS = [0, 5, 10, 20, 40, 70, 110, 160, 220]


def choose(net, sim, me, rows=slice(None), heat=1.0):
    """heat : 1 tire l'ordre au sort selon les notes ; plus petit, elle joue plus sûr d'elle."""
    seen, can, trips = see(sim, me)[rows], allowed(sim, me)[rows], trips_of(sim)[rows]
    notes, value = net(seen, trips)
    notes = notes.masked_fill(~can, -1e9) / heat
    d = Categorical(logits=notes, validate_args=False)
    order = d.sample()
    return order, d.log_prob(order), value, seen, can, trips


def lead(sim):
    """Avance du camp 1, entre -1 et 1. Sert de boussole au début : la victoire est trop lointaine."""
    one, two = sim.owner == 1, sim.owner == 2
    p1 = (sim.troops * one).sum(1) + sim.f_troops[:, :FLEETS].sum(1)
    p2 = (sim.troops * two).sum(1) + sim.f_troops[:, FLEETS:].sum(1)
    return 0.5 * (one.sum(1) - two.sum(1)) / ISLES + 0.5 * (p1 - p2) / (p1 + p2 + 1)


@torch.no_grad()
def duel(a, b, maps, games=512):
    """a et b : un réseau, ou le robot. Part de points de `a` contre `b`, chacun jouant la moitié des parties en bas. Égalité : un demi-point."""
    play = lambda who, me: who(sim, me) if who is robot else choose(who, sim, me, heat=0.5)[0]
    sim = Sim(maps, games)
    low = torch.arange(games, device=DEVICE) % 2 == 0
    sim.map = torch.arange(games, device=DEVICE) // 2 % len(maps[0])  # chaque carte est jouée des deux côtés
    sim.reset(torch.ones_like(low), sim.map)
    while (sim.winner < 0).any():
        one = torch.where(low, play(a, 1), play(b, 1))
        two = torch.where(low, play(b, 2), play(a, 2))
        obey(sim, one, two)
    mine = torch.where(low, sim.winner == 1, sim.winner == 2).float()
    return round(float((mine + 0.5 * (sim.winner == 0)).mean()), 3), round(float(sim.tick.float().median()) / 60)


def main(out=OUT, rounds=ROUNDS, seed=0):
    full_speed()
    out.mkdir(exist_ok=True)
    torch.manual_seed(seed)
    random.seed(seed)
    maps = make_maps(torch.randint(2**31, (4096,), device=DEVICE))
    exam = make_maps(torch.arange(3_000_000_000, 3_000_000_256, device=DEVICE))
    sim = Sim(maps, GAMES)
    net = Net().to(DEVICE)
    adam = torch.optim.Adam(net.parameters(), LR, eps=1e-5)
    past = [copy.deepcopy(net)]
    row = torch.arange(GAMES, device=DEVICE)
    # Sur 8 parties : 1 ancienne version en bas, 1 en haut, 1 robot en bas, 1 en haut, 4 contre elle-même
    old1, old2, bot1, bot2 = (row[row % 8 == k] for k in range(4))
    real = torch.stack([(row % 8 != 0) & (row % 8 != 2), (row % 8 != 1) & (row % 8 != 3)])  # places qu'elle joue vraiment
    curve, start, kept, played, mood = [], time.time(), {}, 0, None

    for step in range(rounds + 1):
        if step in CHECKPOINTS:
            before = kept.get(CHECKPOINTS[max(0, CHECKPOINTS.index(step) - 1)], net)
            (vs_before, length), (vs_robot, _) = duel(net, before, exam), duel(net, robot, exam)
            kept[step] = copy.deepcopy(net)
            torch.save(net.state_dict(), out / f"reine_{step}.pt")
            curve.append({"round": step, "decisions": step * LENGTH * GAMES * 2, "games": played, "seconds": round(time.time() - start),
                          "vs_previous": vs_before, "vs_robot": vs_robot, "game_seconds": length, "entropy": mood})
            (out / "selfplay.json").write_text(json.dumps(curve, indent=1))
            print(curve[-1], flush=True)
        if step == rounds:
            break

        # --- Jouer ---
        rival = random.choice(past)
        log = {k: [] for k in ("seen", "can", "map", "order", "logp", "value", "reward", "over")}
        with torch.no_grad():
            for _ in range(LENGTH):
                a, b = choose(net, sim, 1), choose(net, sim, 2)
                one, two = a[0].clone(), b[0].clone()
                one[old1], two[old2] = choose(rival, sim, 1, old1)[0], choose(rival, sim, 2, old2)[0]
                one[bot1], two[bot2] = robot(sim, 1)[bot1], robot(sim, 2)[bot2]
                was = lead(sim)
                obey(sim, one, two)
                over = sim.winner >= 0
                final = (sim.winner == 1).float() - (sim.winner == 2).float()
                reward = torch.where(over, final - was, lead(sim) - was)
                for k, i in (("order", 0), ("logp", 1), ("value", 2), ("seen", 3), ("can", 4)):
                    log[k].append(torch.stack([a[i], b[i]]))
                log["map"].append(sim.map.expand(2, -1))
                log["reward"].append(torch.stack([reward, -reward]))
                log["over"].append(over.float().expand(2, -1))
                played += int(over.sum())
                sim.reset(over, torch.randint(4096, (GAMES,), device=DEVICE))
            after = torch.stack([choose(net, sim, 1)[2], choose(net, sim, 2)[2]])
            data = {k: torch.stack(log.pop(k)) for k in list(log)}
            # Avantage : ce coup a-t-il donné mieux que prévu ? (GAE)
            edge = torch.zeros_like(data["value"])
            run = torch.zeros_like(after)
            for t in reversed(range(LENGTH)):
                follow = after if t == LENGTH - 1 else data["value"][t + 1]
                alive = 1 - data["over"][t]
                run = data["reward"][t] + GAMMA * follow * alive - data["value"][t] + GAMMA * LAMBDA * alive * run
                edge[t] = run
            data["goal"] = edge + data["value"]
            data["edge"] = edge
            keep = real.expand(LENGTH, -1, -1).flatten()
            flat = {k: data.pop(k).flatten(0, 2)[keep] for k in list(data)}  # pop : la carte n'a que 4 Go

        # --- Apprendre ---
        for group in adam.param_groups:
            group["lr"] = LR * max(0.1, 1 - step / rounds)
        n = len(flat["edge"])
        for _ in range(EPOCHS):
            for pick in torch.randperm(n, device=DEVICE).split(BATCH):
                notes, value = net(flat["seen"][pick], sim.trips[flat["map"][pick]].float() / 300)
                d = Categorical(logits=notes.masked_fill(~flat["can"][pick], -1e9), validate_args=False)
                ratio = (d.log_prob(flat["order"][pick]) - flat["logp"][pick]).exp()
                gain = flat["edge"][pick]
                gain = (gain - gain.mean()) / (gain.std() + 1e-6)
                policy = -torch.min(ratio * gain, ratio.clamp(1 - CLIP, 1 + CLIP) * gain).mean()
                loss = policy + 0.5 * (value - flat["goal"][pick]).square().mean() - VARIETY * d.entropy().mean()
                adam.zero_grad(set_to_none=True)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 0.5)
                adam.step()
        mood = round(d.entropy().mean().item(), 2)  # à quel point elle hésite encore
        if (step + 1) % SNAPSHOT == 0:
            past.append(copy.deepcopy(net))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else OUT, int(sys.argv[2]) if len(sys.argv) > 2 else ROUNDS, int(sys.argv[3]) if len(sys.argv) > 3 else 0)
