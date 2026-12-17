"""Fait évoluer l'IA de LIANA avec un algorithme génétique, écrit à la main.

    python ai/liana/train.py

Chaque individu est un petit réseau de neurones, décrit par 205 nombres : ses gènes.
À chaque génération : tout le monde joue, les meilleurs se reproduisent, les autres
disparaissent. Aucun gradient, aucune correction calculée : seulement la sélection.
Écrit les champions et la courbe (evolution.json) dans ai/liana/models/.
"""

import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from env import INPUTS, Player

OUT = Path(__file__).resolve().parent / "models"
HIDDEN = 12
GENES = INPUTS * HIDDEN + HIDDEN + HIDDEN + 1  # poids et biais des deux couches

POPULATION = 240
GENERATIONS = 150
GAMES = 6  # parties jouées par individu à chaque génération
ELITE = 12  # copiés tels quels
PARENTS = 48  # les seuls à se reproduire
MUTATION = 0.25  # part des gènes modifiés chez un enfant
EVAL_SEEDS = range(1_000_000, 1_000_100)  # toujours les 100 mêmes parties
WORKERS = 10


def decide(genes, obs):
    """genes : (individus, GENES), obs : (individus, parties, INPUTS) -> tenir ou lâcher."""
    n = len(genes)
    a = INPUTS * HIDDEN
    w1 = genes[:, :a].reshape(n, INPUTS, HIDDEN)
    b1 = genes[:, None, a:a + HIDDEN]
    w2 = genes[:, a + HIDDEN:a + 2 * HIDDEN, None]
    b2 = genes[:, None, -1:]
    return (np.tanh(obs @ w1 + b1) @ w2 + b2)[:, :, 0] > 0


def play(genes, seeds):
    """Chaque individu joue toutes les graines. Renvoie les simulations terminées, [individu][partie]."""
    players = [[Player(seed) for seed in seeds] for _ in genes]
    obs = np.zeros((len(genes), len(seeds), INPUTS))
    live = [(i, j, p) for i, row in enumerate(players) for j, p in enumerate(row)]
    while live:
        for i, j, p in live:
            obs[i, j] = p.observe()
        holds = decide(genes, obs).tolist()
        for i, j, p in live:
            p.advance(holds[i][j])
        live = [entry for entry in live if not entry[2].over]
    return [[p.sim for p in row] for row in players]


def fitness(job):
    """La note : les points, plus les lianes passées, plus un peu de distance pour départager les débutants."""
    genes, seeds = job
    return [float(np.mean([s.score + s.passed + s.x / 50 for s in sims])) for sims in play(genes, seeds)]


def results(job):
    genes, seeds = job
    return [(s.passed, s.score, s.alive) for s in play(genes[None], seeds)[0]]


def evaluate(pool, genes, seeds=EVAL_SEEDS):
    jobs = [(genes, list(seeds)[i::WORKERS]) for i in range(WORKERS)]
    games = [g for part in pool.map(results, jobs) for g in part]
    return {
        "passed_mean": round(float(np.mean([g[0] for g in games])), 1),
        "score_median": int(np.median([g[1] for g in games])),
        "score_max": max(g[1] for g in games),
        "finished_pct": round(100 * float(np.mean([g[2] for g in games])), 1),
    }


def breed(rng, ranked, sigma):
    """La génération suivante : l'élite, puis des enfants de deux parents, légèrement mutés."""
    children = [ranked[:ELITE]]
    n = POPULATION - ELITE
    # Les mieux classés sont choisis plus souvent (le meilleur de deux tirages)
    mom = ranked[rng.integers(PARENTS, size=(n, 2)).min(axis=1)]
    dad = ranked[rng.integers(PARENTS, size=(n, 2)).min(axis=1)]
    child = np.where(rng.random((n, GENES)) < 0.5, mom, dad)
    mutated = rng.random((n, GENES)) < MUTATION
    children.append(child + mutated * rng.normal(0, sigma, (n, GENES)))
    return np.concatenate(children)


def main(seed=0, out=OUT):
    out.mkdir(exist_ok=True)
    rng = np.random.default_rng(seed)
    population = rng.normal(0, 1, (POPULATION, GENES))
    curve, best, start = [], -1, time.time()
    with Pool(WORKERS) as pool:
        for generation in range(GENERATIONS + 1):
            seeds = [int(x) for x in rng.integers(2**32, size=GAMES)]  # nouvelles parties : pas de par coeur
            notes = np.concatenate(pool.map(fitness, [(part, seeds) for part in np.array_split(population, WORKERS * 3)]))
            ranked = population[np.argsort(-notes)]
            if generation % 5 == 0 or generation < 5:
                # Le premier du classement a pu avoir de la chance : on revérifie les 5 premiers
                checks = [evaluate(pool, g) for g in ranked[:5]]
                k = max(range(5), key=lambda i: checks[i]["score_median"])
                row = {"generation": generation, "seconds": round(time.time() - start), **checks[k]}
                curve.append(row)
                np.save(out / f"generation_{generation}.npy", ranked[k])
                if row["score_median"] > best:
                    best = row["score_median"]
                    np.save(out / "champion.npy", ranked[k])
                (out / "evolution.json").write_text(json.dumps(curve, indent=1))
                print(row, flush=True)
            sigma = 0.5 * (1 - generation / GENERATIONS) + 0.04  # mutations fortes au début, fines à la fin
            population = breed(rng, ranked, sigma)


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 0)
