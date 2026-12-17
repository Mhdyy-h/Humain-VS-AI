"""Record de l'IA affiché dans le jeu. À relancer après un entraînement,
puis recopier le nombre dans src/shared/records.json.

Meilleur score de la championne sur 1 000 parties, arrêtées comme pour l'humain à 200 lianes.
"""

from multiprocessing import Pool

import numpy as np

from train import OUT, WORKERS, results

if __name__ == "__main__":
    champion = np.load(OUT / "champion.npy")
    seeds = range(7_000_000, 7_001_000)
    with Pool(WORKERS) as pool:
        games = [g for part in pool.map(results, [(champion, seeds[i::WORKERS]) for i in range(WORKERS)]) for g in part]
    scores = [g[1] for g in games]
    print(f"record {max(scores)}, médiane {np.median(scores):.0f}, minimum {min(scores)}, "
          f"chutes {sum(not g[2] for g in games)}, lianes en moyenne {np.mean([g[0] for g in games]):.0f}")
