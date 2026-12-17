"""Ce que l'IA d'ABYSSA voit, et le réseau de neurones qui lui sert d'intuition.

Elle voit exactement ce que voit un humain : la grille, la bulle à lancer, la suivante
et le palier. Ni la graine, ni les bulles d'après, ni le nombre de coups restants.
"""

import ctypes
import sys

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from sim import COLS, ROWS, tier_of

GAMMA = 0.99  # un point dans 70 coups vaut moitié moins qu'un point tout de suite
SCALE = 100  # le réseau compte en centaines de points

CELLS = COLS * ROWS
KINDS = 12  # vide, oursin, dix créatures
BLANK = [(-1,) * (ROWS - n) for n in range(ROWS + 1)]


def full_speed():
    """Windows 11 range les calculs d'arrière-plan sur les coeurs économes : quatre fois plus lent.
    Ceci demande la pleine vitesse, pour ce programme seulement."""
    if sys.platform != "win32":
        return
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    kernel.SetProcessInformation.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong]
    kernel.SetProcessInformation(kernel.GetCurrentProcess(), 4, (ctypes.c_ulong * 3)(1, 1, 0), 12)


def see(cols, queue, drops):
    """28 petits nombres entiers : 25 cases, 2 bulles, 1 palier."""
    view = []
    for column in cols:
        view += column
        view += BLANK[len(column)]
    view += queue
    view.append(tier_of(drops) - 1)
    return view  # tout est décalé de 1 dans encode(), d'où le -1


def encode(views):
    return torch.from_numpy(np.array(views, np.int64) + 1)


class Net(nn.Module):
    """Une grille entre, deux réponses sortent : où jouer (5 notes) et combien de points espérer."""

    def __init__(self, width=32, hidden=128):
        super().__init__()
        self.first = nn.Conv2d(KINDS, width, 3, padding=1)
        self.now = nn.Embedding(KINDS, width)
        self.next = nn.Embedding(KINDS, width)
        self.tier = nn.Embedding(4, width)
        self.second = nn.Conv2d(width, width, 3, padding=1)
        self.body = nn.Linear(width * CELLS, hidden)
        self.policy = nn.Linear(hidden, COLS)
        self.value = nn.Linear(hidden, 1)

    def forward(self, x):
        grid = F.one_hot(x[:, :CELLS], KINDS).float().view(-1, COLS, ROWS, KINDS).permute(0, 3, 1, 2)
        hand = self.now(x[:, CELLS]) + self.next(x[:, CELLS + 1]) + self.tier(x[:, CELLS + 2])
        h = F.relu(self.first(grid) + hand[:, :, None, None])
        h = F.relu(self.second(h))
        h = F.relu(self.body(h.flatten(1)))
        return self.policy(h), self.value(h)[:, 0]

    @torch.inference_mode()
    def guess(self, views):
        """Intuition sur plusieurs grilles à la fois : probabilités des 5 colonnes, points espérés."""
        logits, value = self(encode(views))
        return logits.softmax(1).tolist(), value.tolist()
