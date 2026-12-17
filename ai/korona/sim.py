"""Portage exact de src/korona/sim.ts, pour des milliers de parties à la fois.
Toute modification là-bas doit être refaite ici : test_parity.py compare les deux."""

import numpy as np
import torch

DURATION = 180 * 60
ISLES = 13
WIDTH = 100
HEIGHT = 140
CAP = (40, 30, 60, 40)
FLEETS = 32  # par camp : les places 0 à 31 au camp 1, 32 à 63 au camp 2
PLAIN, HIVE, FORT, BEACON = range(4)
GROWTH = (1 / 60, 1 / 30, 1 / 75, 1 / 60)
SPEED = 0.22
SWIFT = 1.6
SHIELD = 1.5
MIN_GAP = 21
M = 0xFFFFFFFF


def root(v):
    """Racine carrée arrondie au plus juste. Celle de PyTorch ne l'est pas toujours sur processeur."""
    return torch.sqrt(v) if v.is_cuda else torch.from_numpy(np.sqrt(v.numpy()))


def make_maps(seeds):
    """Renvoie x, y (en 64 bits), kind, owner et troops, chacun de forme (cartes, ISLES)."""
    state = seeds.clone()

    def rng():
        nonlocal state
        state = (state + 0x6D2B79F5) & M
        t = ((state ^ (state >> 15)) * (state | 1)) & M
        t = t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M)
        return (t ^ (t >> 14)).double() / 4294967296

    ones = torch.ones(len(seeds), dtype=torch.float64, device=seeds.device)
    xs, ys, kinds, troops = [], [], [], []

    def add(x, y, kind, t):
        xs.extend([x, WIDTH - x])
        ys.extend([y, HEIGHT - y])
        kinds.extend([kind, kind])
        troops.extend([t, t])

    add(22 + 56 * rng(), 12 * ones, 0 * ones, 20 * ones)
    for k in range(1, 6):
        best, bx, by = -ones, 0 * ones, 0 * ones
        for _ in range(12):
            x = 10 + 80 * rng()
            y = 12 + 56 * rng()
            dx, dy = x - WIDTH / 2, y - HEIGHT / 2
            room = root(dx * dx + dy * dy)
            for ox, oy in zip(xs, ys):
                room = torch.minimum(room, root((ox - x) * (ox - x) + (oy - y) * (oy - y)))
            dx, dy = WIDTH - 2 * x, HEIGHT - 2 * y
            room = torch.minimum(room, root(dx * dx + dy * dy)).clamp(max=MIN_GAP)
            better = room > best
            best, bx, by = torch.where(better, room, best), torch.where(better, x, bx), torch.where(better, y, by)
        a, b = rng(), rng()
        kind = k * ones if k <= 3 else (a < 0.2).double() * HIVE
        add(bx, by, kind, 5 + torch.floor(b * 8) + (kind == HIVE).double() * 4)
    c = rng()
    xs.append(WIDTH / 2 * ones)
    ys.append(HEIGHT / 2 * ones)
    kinds.append(torch.where(c < 0.5, HIVE * ones, FORT * ones))
    troops.append(20 * ones)
    owner = torch.zeros(len(seeds), ISLES, dtype=torch.int64, device=seeds.device)
    owner[:, 0], owner[:, 1] = 1, 2
    return torch.stack(xs, 1), torch.stack(ys, 1), torch.stack(kinds, 1).long(), owner, torch.stack(troops, 1)


class Sim:
    """n parties. `maps` vient de make_maps ; chaque partie utilise la carte de son numéro."""

    def __init__(self, maps, n, dtype=torch.float32):
        x, y, kind, owner, troops = maps
        self.device = x.device
        self.maps = maps
        self.dtype = dtype
        f = lambda v: torch.tensor(v, dtype=dtype, device=self.device)
        dist = root((x[:, :, None] - x[:, None]) ** 2 + (y[:, :, None] - y[:, None]) ** 2)
        self.dist = dist.to(dtype)
        speed = torch.where(kind == BEACON, torch.tensor(SPEED * SWIFT, dtype=torch.float64, device=self.device),
                            torch.tensor(SPEED, dtype=torch.float64, device=self.device))
        self.trips = torch.ceil(dist / speed[:, :, None]).long()  # durée de vol de chaque île à chaque autre
        self.growths = f(GROWTH)[kind]
        self.caps = f(CAP)[kind]
        self.armors = torch.where(kind == FORT, f(SHIELD), f(1))
        self.row = torch.arange(n, device=self.device)
        self.side = torch.arange(2 * FLEETS, device=self.device) // FLEETS  # 0 : camp 1, 1 : camp 2
        self.map = self.row % len(x)
        self.owner = torch.zeros(n, ISLES, dtype=torch.int64, device=self.device)
        self.troops = torch.zeros(n, ISLES, dtype=dtype, device=self.device)
        self.f_to = torch.zeros(n, 2 * FLEETS, dtype=torch.int64, device=self.device)
        self.f_from = torch.zeros_like(self.f_to)
        self.f_left = torch.zeros_like(self.f_to)  # pas de vol restants ; 0 : place libre
        self.f_troops = torch.zeros(n, 2 * FLEETS, dtype=dtype, device=self.device)
        self.tick = torch.zeros(n, dtype=torch.int64, device=self.device)
        self.winner = torch.zeros(n, dtype=torch.int64, device=self.device)
        self.reset(torch.ones(n, dtype=torch.bool, device=self.device), self.map)

    def reset(self, mask, map):
        self.map = torch.where(mask, map, self.map)
        wide = mask[:, None]
        self.owner = torch.where(wide, self.maps[3][self.map], self.owner)
        self.troops = torch.where(wide, self.maps[4][self.map].to(self.dtype), self.troops)
        self.f_left = self.f_left * ~wide
        self.f_troops = self.f_troops * ~wide
        self.tick = self.tick * ~mask
        self.winner = torch.where(mask, -1, self.winner)

    def send(self, owner, go, start, to):
        """owner : 1 ou 2. go : quelles parties envoient. start, to : îles, par partie."""
        troops = torch.floor(self.troops[self.row, start] / 2)
        mine = slice((owner - 1) * FLEETS, owner * FLEETS)
        free = self.f_left[:, mine] == 0
        go = go & (self.winner < 0) & (start != to) & (self.owner[self.row, start] == owner) & (troops >= 1) & free.any(1)
        slot = free.long().argmax(1) + (owner - 1) * FLEETS
        troops = troops * go
        self.troops[self.row, start] -= troops
        self.f_troops[self.row, slot] = torch.where(go, troops, self.f_troops[self.row, slot])
        self.f_to[self.row, slot] = torch.where(go, to, self.f_to[self.row, slot])
        self.f_from[self.row, slot] = torch.where(go, start, self.f_from[self.row, slot])
        self.f_left[self.row, slot] = torch.where(go, self.trips[self.map, start, to], self.f_left[self.row, slot])
        return go

    def step(self):
        on = self.winner < 0
        wide = on[:, None]
        self.tick = self.tick + on
        owned = self.owner > 0
        grow = wide & owned & (self.troops < self.caps[self.map])
        self.troops = self.troops + self.growths[self.map] * grow

        lands = wide & (self.f_left == 1)
        self.f_left = self.f_left - (wide & (self.f_left > 0)).long()
        force = self.f_troops * lands
        self.f_troops = self.f_troops * ~lands
        zero = torch.zeros_like(self.troops)
        one = zero.scatter_add(1, self.f_to[:, :FLEETS], force[:, :FLEETS])
        two = zero.scatter_add(1, self.f_to[:, FLEETS:], force[:, FLEETS:])

        troops = self.troops + torch.where(self.owner == 1, one, torch.where(self.owner == 2, two, zero))
        foe = torch.where(owned, 3 - self.owner, torch.where(one >= two, 1, 2))
        attack = torch.where(owned, torch.where(foe == 1, one, two), (one - two).abs())
        armor = self.armors[self.map]
        left = torch.where(attack > 0, troops - attack / armor, troops)
        taken = left < 0
        self.owner = torch.where(taken, foe, self.owner)
        self.troops = torch.where(taken, -left * armor, left)

        a = (self.owner == 1).any(1) | (self.f_left[:, :FLEETS] > 0).any(1)
        b = (self.owner == 2).any(1) | (self.f_left[:, FLEETS:] > 0).any(1)
        late = self.tick == DURATION
        ended = on & (~a | ~b | late)
        self.winner = torch.where(ended, torch.where(a & b, -2, torch.where(a, 1, torch.where(b, 2, 0))), self.winner)
        # -2 : fin du temps, à départager. La plupart des pas n'en ont pas besoin.
        if late.any():
            self.winner = torch.where(self.winner == -2, self.judge(), self.winner)

    def judge(self):
        """Au bout du temps : le plus d'îles, puis le plus de lucioles."""
        n1, n2 = (self.owner == 1).sum(1), (self.owner == 2).sum(1)
        sums = []
        for me, mine in ((1, slice(0, FLEETS)), (2, slice(FLEETS, 2 * FLEETS))):
            total = torch.zeros_like(self.troops[:, 0])
            for i in range(ISLES):  # dans le même ordre que TypeScript, pour le même arrondi
                total = torch.where(self.owner[:, i] == me, total + (self.troops[:, i] + 0.001), total)
            sums.append(total + self.f_troops[:, mine].sum(1))
        p1, p2 = sums
        lead = torch.where(p1 > p2, 1, torch.where(p2 > p1, 2, 0))
        return torch.where(n1 > n2, 1, torch.where(n2 > n1, 2, lead))
