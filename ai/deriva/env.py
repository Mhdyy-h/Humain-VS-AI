"""Ce que l'IA de DERIVA voit et peut faire, pour des milliers de voitures à la fois.

Même équité que les autres jeux : 15 décisions par seconde, 6 pas (100 ms) entre ce
qu'elle voit et l'effet de son geste, et une route visible sur 56 mètres seulement.
"""

import ctypes
import sys

import torch

from sim import HALF, POINTS, POOL, TX, TY, X, Y, Sim

ACT_EVERY = 4
SIGHT = (1, 2, 3, 5, 7, 9, 11, 14)  # points de route regardés devant la voiture
POOLS = 12  # points où l'on cherche une flaque
OBS = 15 + 2 * len(SIGHT) + 2 * POOLS + 4
ACTIONS = 2  # volant et pédale, deux nombres entre -1 et 1


def full_speed():
    """Windows 11 range les calculs d'arrière-plan sur les coeurs économes : quatre fois plus lent.
    Ceci demande la pleine vitesse, pour ce programme seulement."""
    if sys.platform != "win32":
        return
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    kernel.SetProcessInformation.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong]
    kernel.SetProcessInformation(kernel.GetCurrentProcess(), 4, (ctypes.c_ulong * 3)(1, 1, 0), 12)


class Cars:
    def __init__(self, roads, n):
        self.sim = Sim(roads, n)
        self.sight = torch.tensor(SIGHT, device=roads.device)
        self.near = torch.arange(1, POOLS + 1, device=roads.device)
        self.old = torch.zeros(n, ACTIONS, device=roads.device)  # décisions encore « dans les nerfs »
        self.new = torch.zeros(n, ACTIONS, device=roads.device)

    def observe(self):
        s = self.sim
        here = s.roads[s.road, s.at]
        front = s.vx * s.hx + s.vy * s.hy
        across = s.vx * s.hy - s.vy * s.hx
        room = here[:, HALF] - 1
        own = [
            front * 1.5, across * 3, s.wheel, s.side / room, (room - s.side) / 5, (room + s.side) / 5,
            s.hx * here[:, TX] + s.hy * here[:, TY], (s.hx * here[:, TY] - s.hy * here[:, TX]) * 2,
            s.pending / 30, s.slide / 60, s.chain.clamp(max=10) / 10, s.turbo / 90,
            s.drifting.float(), s.wet.float(), s.touching.float(),
        ]
        at = (s.at[:, None] + self.sight).clamp(max=POINTS - 1)
        road = s.roads[s.road[:, None], at]
        dx, dy = road[:, :, X] - s.x[:, None], road[:, :, Y] - s.y[:, None]
        ahead = (dx * s.hx[:, None] + dy * s.hy[:, None]) / 30
        right = (dx * s.hy[:, None] - dy * s.hx[:, None]) / 30
        pool = s.roads[s.road[:, None], (s.at[:, None] + self.near).clamp(max=POINTS - 1), POOL]
        there = pool < 50
        return torch.cat([torch.stack(own, 1), ahead, right, there.float(), torch.where(there, pool / 6, 0.0), self.old, self.new], 1).float()

    def step(self, action):
        """Une décision. Renvoie les points gagnés."""
        before = self.sim.far / 2 + self.sim.style
        for t in range(ACT_EVERY):
            a = self.old if t < 2 else self.new  # 4 + 2 pas après l'observation
            self.sim.step(a[:, 0], a[:, 1])
        self.old, self.new = self.new, action
        return (self.sim.far / 2 + self.sim.style - before).float()

    def reset(self, mask, road):
        self.sim.reset(mask, road)
        self.old = self.old * ~mask[:, None]
        self.new = self.new * ~mask[:, None]
