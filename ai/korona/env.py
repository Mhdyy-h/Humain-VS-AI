"""Ce que l'IA de KORONA voit et peut faire, et son réseau.

Elle voit ce que voit un humain : les îles, les lucioles, les vols en cours et le temps.
Elle donne au plus 2 ordres par seconde, 12 pas (0,2 s) après avoir regardé.
Chaque camp voit la carte comme s'il jouait en bas : un seul réseau joue les deux côtés.
"""

import ctypes
import sys

import torch
import torch.nn as nn
import torch.nn.functional as F

from sim import DURATION, FLEETS, FORT, HEIGHT, HIVE, ISLES, SHIELD, SPEED, WIDTH, Sim

ACT_EVERY = 30
REACTION = 12
FEATURES = 21
SOON = (90, 240)  # un vol arrive bientôt, plus tard, ou bien plus tard
NOTHING = ISLES * ISLES  # l'ordre « ne rien faire »


def full_speed():
    """Windows 11 range les calculs d'arrière-plan sur les coeurs économes : quatre fois plus lent.
    Ceci demande la pleine vitesse, pour ce programme seulement."""
    if sys.platform != "win32":
        return
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    kernel.SetProcessInformation.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong]
    kernel.SetProcessInformation(kernel.GetCurrentProcess(), 4, (ctypes.c_ulong * 3)(1, 1, 0), 12)


def see(sim: Sim, me):
    """Une ligne de 21 nombres par île, vue par le camp `me` (1 ou 2)."""
    x, y, kind = (m[sim.map] for m in sim.maps[:3])
    flip = 1 if me == 1 else -1
    flying = sim.f_left > 0
    waves = []
    for side in (me, 3 - me):
        part = slice((side - 1) * FLEETS, side * FLEETS)
        left, troops, to = sim.f_left[:, part], sim.f_troops[:, part] * flying[:, part], sim.f_to[:, part]
        for when in (left <= SOON[0], (left > SOON[0]) & (left <= SOON[1]), left > SOON[1]):
            waves.append(torch.zeros_like(sim.troops).scatter_add(1, to, troops * when) / 20)
    mine, foe = sim.owner == me, sim.owner == 3 - me
    air = [(sim.f_troops[:, :FLEETS]).sum(1), (sim.f_troops[:, FLEETS:]).sum(1)]
    whole = [
        1 - sim.tick / DURATION,
        ((sim.troops * mine).sum(1) + air[me - 1]) / 150, ((sim.troops * foe).sum(1) + air[2 - me]) / 150,
        mine.sum(1) / ISLES, foe.sum(1) / ISLES,
    ]
    return torch.cat([
        torch.stack([flip * (x / (WIDTH / 2) - 1), flip * (y / (HEIGHT / 2) - 1)], 2).float(),
        F.one_hot(kind, 4).float(), torch.stack([mine, foe, sim.owner == 0], 2).float(), sim.troops[:, :, None] / 30,
        torch.stack(waves, 2), torch.stack(whole, 1)[:, None].expand(-1, ISLES, -1),
    ], 2).float()


def allowed(sim, me):
    """Ordres possibles : partir d'une île à soi (2 lucioles au moins) vers une autre, ou ne rien faire."""
    start = (sim.owner == me) & (sim.troops >= 2)
    pairs = start[:, :, None] & ~torch.eye(ISLES, dtype=torch.bool, device=sim.device)
    return torch.cat([pairs.flatten(1), torch.ones_like(pairs[:, 0, :1])], 1)


class Block(nn.Module):
    """Attention : chaque île regarde toutes les autres, surtout celles qui comptent pour elle."""

    def __init__(self, size, heads):
        super().__init__()
        self.heads = heads
        self.norm1, self.norm2 = nn.LayerNorm(size), nn.LayerNorm(size)
        self.ask = nn.Linear(size, 3 * size)
        self.out = nn.Linear(size, size)
        self.far = nn.Parameter(-torch.arange(heads).float())  # certaines têtes préfèrent les îles proches
        self.up, self.down = nn.Linear(size, 2 * size), nn.Linear(2 * size, size)

    def forward(self, h, trips):
        n, k, size = h.shape
        q, key, v = self.ask(self.norm1(h)).view(n, k, 3, self.heads, -1).permute(2, 0, 3, 1, 4)
        score = q @ key.transpose(2, 3) / (size / self.heads) ** 0.5 + self.far[None, :, None, None] * trips[:, None]
        h = h + self.out((score.softmax(3) @ v).transpose(1, 2).reshape(n, k, size))
        return h + self.down(F.relu(self.up(self.norm2(h))))


class Net(nn.Module):
    def __init__(self, size=64, heads=4, blocks=2):
        super().__init__()
        self.enter = nn.Linear(FEATURES, size)
        self.blocks = nn.ModuleList(Block(size, heads) for _ in range(blocks))
        self.norm = nn.LayerNorm(size)
        self.start, self.target = nn.Linear(size, size), nn.Linear(size, size)
        self.far = nn.Parameter(torch.zeros(1))
        self.wait = nn.Linear(size, 1)
        self.judge1, self.judge2 = nn.Linear(size, size), nn.Linear(size, 1)

    def forward(self, seen, trips):
        """Notes des 170 ordres, et chances de gagner (de -1 à 1)."""
        h = self.enter(seen)
        for block in self.blocks:
            h = block(h, trips)
        h = self.norm(h)
        pairs = self.start(h) @ self.target(h).transpose(1, 2) / 8 + self.far * trips
        whole = h.mean(1)
        return torch.cat([pairs.flatten(1), self.wait(whole)], 1), torch.tanh(self.judge2(F.relu(self.judge1(whole))))[:, 0]


def robot(sim, me):
    """Le robot de sim.ts (bot) : il attaque l'île la plus rentable qu'il peut prendre à coup sûr."""
    part = slice((me - 1) * FLEETS, me * FLEETS)
    coming = torch.zeros_like(sim.troops).scatter_add(1, sim.f_to[:, part], sim.f_troops[:, part] * (sim.f_left[:, part] > 0))
    kind, far = sim.maps[2][sim.map], sim.dist[sim.map]
    grow = far / SPEED * (sim.growths[sim.map] * (sim.owner > 0))[:, None]
    need = (sim.troops[:, None] + grow) * torch.where(kind == FORT, SHIELD, 1.0)[:, None] + 1 - coming[:, None]
    prize = torch.where(kind == HIVE, 20.0, 10.0) * torch.where(sim.owner > 0, 1.6, 1.0)
    can = ((sim.owner == me) & (sim.troops >= 8))[:, :, None] & (sim.owner != me)[:, None]
    can = can & (need > 0) & (need <= torch.floor(sim.troops / 2)[:, :, None])
    value = torch.where(can, prize[:, None] / (need + far * 0.6), 0.0).flatten(1)
    best, order = value.max(1)
    return torch.where(best > 0.12, order, NOTHING)


def trips_of(sim):
    return sim.trips[sim.map].float() / 300


def obey(sim, one, two):
    """Les deux camps donnent leur ordre, puis le jeu avance jusqu'à la prochaine décision."""
    for t in range(ACT_EVERY):
        if t == REACTION:
            for me, order in ((1, one), (2, two)):
                sim.send(me, order < NOTHING, (order // ISLES).clamp(max=ISLES - 1), order % ISLES)
        sim.step()
