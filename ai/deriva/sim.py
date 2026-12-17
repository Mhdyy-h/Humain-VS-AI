"""Portage exact de src/deriva/sim.ts, pour des milliers de voitures à la fois.
Toute modification là-bas doit être refaite ici : test_parity.py compare les deux.

Chaque variable est un tableau PyTorch : une case par voiture. Le même code tourne
sur le processeur (pour la vérification) et sur la carte graphique (pour l'entraînement)."""

import numpy as np
import torch

DURATION = 75 * 60
POINTS = 1000
GAP = 4
TIERS = (125, 250, 400)
CAR = 1
PUDDLE = 2.8
NEAR = 1.8

ACCEL = 0.006
DRAG = 0.0085
BRAKE = 0.012
TURBO = 0.004
TURN = 0.042
WHEEL = 0.12
GRIP = 0.12
SLIDE = 0.045
WET = 0.02
ENTER = 0.28
LEAVE = 0.16
STYLE = 1.5

TIGHT = (22, 16, 13, 12)
WIDTH = (8, 7.5, 7, 6.5)
PUDDLES = (0, 0.07, 0.09, 0.13)
M = 0xFFFFFFFF

def root(v):
    """Racine carrée arrondie au plus juste. Celle de PyTorch ne l'est pas toujours sur processeur."""
    return torch.sqrt(v) if v.is_cuda else torch.from_numpy(np.sqrt(v.numpy()))


X, Y, TX, TY, HALF, POOL = range(6)  # colonnes d'une route


def make_roads(seeds, dtype=torch.float32):
    """seeds : entiers 32 bits. Renvoie (routes, POINTS, 6)."""
    state = seeds.clone()

    def rng():
        nonlocal state
        state = (state + 0x6D2B79F5) & M
        t = ((state ^ (state >> 15)) * (state | 1)) & M
        t = t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M)
        return (t ^ (t >> 14)).double() / 4294967296

    n = len(seeds)
    zero = torch.zeros(n, dtype=torch.float64, device=seeds.device)
    x, y, tx, ty, half, bend = zero, zero, zero, zero + 1, zero + WIDTH[0], zero
    left = zero + 10
    corner = torch.zeros(n, dtype=torch.bool, device=seeds.device)
    rows = []
    for i in range(POINTS):
        a, b, c, d, e = rng(), rng(), rng(), rng(), rng()
        tier = sum(i >= t for t in TIERS)
        new = left <= 0
        corner = corner ^ new
        radius = TIGHT[tier] + b * b * 26
        angle = 0.8 + 1.9 * a
        side = torch.where(tx > 0.25, -1.0, torch.where((tx < -0.25) | (d >= 0.5), 1.0, -1.0))
        bend = torch.where(new, torch.where(corner, (side * GAP) / radius, zero), bend)
        left = torch.where(new, 1 + torch.floor(torch.where(corner, (angle * radius) / GAP, c * (8 - tier))), left)
        left = left - 1
        nx = tx + bend * ty
        ny = ty - bend * tx
        m = root(nx * nx + ny * ny)
        nx, ny = nx / m, ny / m
        flat = ny < 0
        left = torch.where(flat, zero, left)
        tx, ty = torch.where(flat, tx, nx), torch.where(flat, ty, ny)
        half = half + (WIDTH[tier] - half) * 0.2
        p = PUDDLES[tier]
        pool = torch.where(e < p, (e / p * 2 - 1) * (half - 3), 99.0) if p else zero + 99
        rows.append(torch.stack([x, y, tx, ty, half, pool], 1))
        x = x + tx * GAP
        y = y + ty * GAP
    return torch.stack(rows, 1).to(dtype)


class Sim:
    """n voitures. `road` : numéro de la route de chacune, dans `roads`."""

    FLOATS = ("x", "y", "hx", "hy", "vx", "vy", "wheel", "along", "side", "far", "pending", "style")
    INTS = ("at", "slide", "chain", "turbo", "tick")
    BOOLS = ("drifting", "wet", "touching")

    def __init__(self, roads, n):
        self.roads = roads
        self.device = roads.device
        for names, dtype in ((self.FLOATS, roads.dtype), (self.INTS, torch.int64), (self.BOOLS, torch.bool)):
            for name in names:
                setattr(self, name, torch.zeros(n, dtype=dtype, device=self.device))
        # Constantes au format des voitures : torch.where arrondirait sinon 0.045 sur 32 bits
        self.k = {v: torch.tensor(v, dtype=roads.dtype, device=self.device) for v in (TURBO, WET, SLIDE, GRIP, GRIP * 0.5)}
        self.road = torch.zeros(n, dtype=torch.int64, device=self.device)
        self.reset(torch.ones(n, dtype=torch.bool, device=self.device), torch.arange(n, device=self.device) % len(roads))

    def reset(self, mask, road):
        """Nouvelle partie pour les voitures choisies."""
        self.road = torch.where(mask, road, self.road)
        for name in self.FLOATS + self.INTS + self.BOOLS:
            old = getattr(self, name)
            setattr(self, name, torch.where(mask, torch.zeros_like(old), old))
        start = self.roads[self.road, 2]
        self.x = torch.where(mask, start[:, X], self.x)
        self.y = torch.where(mask, start[:, Y], self.y)
        self.hy = torch.where(mask, 1.0, self.hy)
        self.vy = torch.where(mask, 0.3, self.vy)
        self.at = torch.where(mask, 2, self.at)

    @property
    def combo(self):
        return 1 + (self.chain >= 4).long() + (self.chain >= 10).long()

    @property
    def score(self):
        return torch.floor(self.far / 2 + self.style)

    @property
    def speed(self):
        return root(self.vx * self.vx + self.vy * self.vy)

    def _bank(self, ended):
        worth = ended & (self.pending >= 5)
        self.style = torch.where(worth, self.style + torch.floor(self.pending) * self.combo, self.style)
        self.chain = self.chain + worth.long()
        self.turbo = torch.where(worth & (self.slide >= 30), self.slide.clamp(max=90), self.turbo)
        self.pending = torch.where(ended, 0.0, self.pending)

    def _puddle(self, p):
        dx = self.x - p[:, X] - p[:, POOL] * p[:, TY]
        dy = self.y - p[:, Y] + p[:, POOL] * p[:, TX]
        return dx * dx + dy * dy < PUDDLE * PUDDLE

    def step(self, steer, gas):
        where = torch.where
        self.tick = self.tick + 1
        self.wheel = self.wheel + (steer.clamp(-1, 1) - self.wheel).clamp(-WHEEL, WHEEL)
        before = self.speed
        turn = self.wheel * TURN * (before * 5).clamp(max=1)
        hx = self.hx + turn * self.hy
        hy = self.hy - turn * self.hx
        n = root(hx * hx + hy * hy)
        hx, hy = hx / n, hy / n

        pedal = gas.clamp(-1, 1)
        front = self.vx * hx + self.vy * hy
        across = self.vx * hy - self.vy * hx
        slip = across.abs() / (before + 0.01)
        enter = ~self.drifting & (slip > ENTER) & (before > 0.2)
        leave = self.drifting & ((slip < LEAVE) | (before < 0.15))
        self.slide = where(enter, 0, self.slide)
        self._bank(leave)
        drifting = (self.drifting | enter) & ~leave
        push = where(pedal > 0, pedal * ACCEL, pedal * BRAKE)
        front = front + (push + where(self.turbo > 0, self.k[TURBO], 0.0) - front * DRAG)
        front = where(front < 0, 0.0, front)
        self.turbo = (self.turbo - 1).clamp(min=0)
        grip = where(self.wet, self.k[WET], where(drifting, self.k[SLIDE], where(pedal < -0.3, self.k[GRIP * 0.5], self.k[GRIP])))
        across = across * (1 - grip)
        self.vx = front * hx + across * hy
        self.vy = front * hy - across * hx
        self.x = self.x + self.vx
        self.y = self.y + self.vy

        i = self.at
        a = self.roads[self.road, i]
        f = ((self.x - a[:, X]) * a[:, TX] + (self.y - a[:, Y]) * a[:, TY]) / GAP
        i = i + ((f >= 1) & (i < POINTS - 3)).long() - ((f < 0) & (i > 0)).long()
        a, b = self.roads[self.road, i], self.roads[self.road, i + 1]
        f = (((self.x - a[:, X]) * a[:, TX] + (self.y - a[:, Y]) * a[:, TY]) / GAP).clamp(0, 1)
        tx = a[:, TX] + (b[:, TX] - a[:, TX]) * f
        ty = a[:, TY] + (b[:, TY] - a[:, TY]) * f
        m = root(tx * tx + ty * ty)
        tx, ty = tx / m, ty / m
        cx = a[:, X] + (b[:, X] - a[:, X]) * f
        cy = a[:, Y] + (b[:, Y] - a[:, Y]) * f
        side = (self.x - cx) * ty - (self.y - cy) * tx

        room = a[:, HALF] + (b[:, HALF] - a[:, HALF]) * f - CAR
        wall = where(side > room, 1.0, where(side < -room, -1.0, 0.0))
        hit = wall != 0
        out = (self.vx * ty - self.vy * tx) * wall
        self.x = where(hit, self.x + (wall * room - side) * ty, self.x)
        self.y = where(hit, self.y - (wall * room - side) * tx, self.y)
        side = where(hit, wall * room, side)
        along = (self.vx * tx + self.vy * ty) * (1 - 0.02 - out * 0.8)
        bounce = hit & (out > 0)
        self.vx = where(bounce, along * tx - wall * out * 0.35 * ty, self.vx)
        self.vy = where(bounce, along * ty + wall * out * 0.35 * tx, self.vy)
        gx = hx + (tx - hx) * 0.08
        gy = hy + (ty - hy) * 0.08
        k = root(gx * gx + gy * gy)
        self.hx = where(hit, gx / k, hx)
        self.hy = where(hit, gy / k, hy)
        self.pending = where(hit, 0.0, self.pending)
        self.chain = where(hit, 0, self.chain)
        self.drifting = drifting & ~hit
        self.touching = hit

        self.at = i
        self.along = f
        self.side = side
        self.far = torch.maximum(self.far, (i + f) * GAP - 2 * GAP)
        self.slide = self.slide + self.drifting.long()
        close = room - side.abs() < NEAR - CAR
        gain = slip.clamp(max=0.8) * self.speed * STYLE * where(close, 2, 1)
        self.pending = where(self.drifting, self.pending + gain, self.pending)
        self.wet = self._puddle(a) | self._puddle(b)
        self._bank(self.tick == DURATION)
