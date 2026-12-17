"""Record de l'IA affiché dans le jeu. À relancer après un entraînement,
puis recopier le nombre dans src/shared/records.json.

    python ai/deriva/record.py

Meilleur score sur 1 000 routes jamais vues, en 64 bits : exactement les nombres du jeu.
"""

import json
import sys
from pathlib import Path

import torch

from env import full_speed
from sim import make_roads
from train import DEVICE, OUT, Actor, evaluate

if __name__ == "__main__":
    full_speed()
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    last = json.loads((folder / "sac.json").read_text())[-1]["step"]
    actor = Actor().to(DEVICE)
    actor.load_state_dict(torch.load(folder / f"pilote_{last}.pt", map_location=DEVICE, weights_only=True))
    roads = make_roads(torch.arange(3_100_000_000, 3_100_001_000, device=DEVICE), torch.float64)
    print(evaluate(actor, roads)[1])
