"""Portage exact de src/liana/sim.ts. Toute modification là-bas doit être refaite ici :
test_parity.py compare les deux nombre par nombre."""

from math import sqrt

REACH = 5.2
FIRM = 150
FRAGILE = 45
PLANT = 0.55

GRAVITY = 0.0042
REEL = 0.012
SHORTEST = 2.2
PUSH = 0.0012
START_SPEED = 0.14
TOP_SPEED = 0.2
CATCH = 0.85
AHEAD = 30

FREE, TAKEN, MISSED = range(3)
M = 0xFFFFFFFF


def mulberry32(seed):
    a = seed & M

    def rng():
        nonlocal a
        a = (a + 0x6D2B79F5) & M
        t = ((a ^ (a >> 15)) * (a | 1)) & M
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M
        return (t ^ (t >> 14)) / 4294967296

    return rng


def tier_of(n):
    return (n >= 10) + (n >= 25) + (n >= 50)


class Anchor:
    __slots__ = ("x", "y", "fragile", "used", "passed")

    def __init__(self, x, y, fragile):
        self.x = x
        self.y = y
        self.fragile = fragile
        self.used = False
        self.passed = False


class Plant:
    __slots__ = ("x", "h")

    def __init__(self, x, h):
        self.x = x
        self.h = h


class Firefly:
    __slots__ = ("x", "y", "state")

    def __init__(self, x, y):
        self.x = x
        self.y = y
        self.state = FREE


class Sim:
    def __init__(self, seed):
        self.tick = 0
        self.x = 0.0
        self.y = 6.0
        self.vx = 0.11
        self.vy = 0.06
        self.held = None
        self.length = 0.0
        self.hang = 0
        self.score = 0
        self.chain = 0
        self.passed = 0
        self.alive = True
        self.anchors = []
        self.plants = []
        self.fireflies = []
        self._rng = mulberry32(seed)
        self._spawned = 0
        self._last_x = -1.5
        self._last_y = 8.0
        self._locked = False
        self._spawn_due()

    @property
    def combo(self):
        return 3 if self.chain >= 8 else 2 if self.chain >= 3 else 1

    @property
    def target(self):
        for a in self.anchors:
            if a.x > self.x:
                return a
        return None

    def step(self, hold):
        if not self.alive:
            return
        self.tick += 1

        if not hold:
            self._locked = False
            self.held = None
        elif self.held is None and not self._locked:
            a = self.target
            if a is not None:
                dx = self.x - a.x
                dy = self.y - a.y
                d = sqrt(dx * dx + dy * dy)
                if d <= REACH:
                    self.held = a
                    self.length = d
                    self.hang = 0
                    a.used = True

        self.vy -= GRAVITY
        vx, vy = self.vx, self.vy
        nx = self.x + vx
        ny = self.y + vy
        a = self.held
        if a is not None:
            self.hang += 1
            if self.length > SHORTEST:
                self.length -= REEL
            if vx > 0:
                v = sqrt(vx * vx + vy * vy)
                nx += (vx / v) * PUSH
                ny += (vy / v) * PUSH
            dx = nx - a.x
            dy = ny - a.y
            d = sqrt(dx * dx + dy * dy)
            if d > self.length:
                nx = a.x + (dx * self.length) / d
                ny = a.y + (dy * self.length) / d
            vx = nx - self.x
            vy = ny - self.y
            if self.hang >= (FRAGILE if a.fragile else FIRM):
                self.held = None
                self._locked = True
        v = sqrt(vx * vx + vy * vy)
        top = min(TOP_SPEED, START_SPEED + 0.0005 * self.passed)
        if v > top:
            vx = (vx * top) / v
            vy = (vy * top) / v
        self.vx, self.vy = vx, vy
        self.x, self.y = nx, ny
        self._spawn_due()

        for f in self.fireflies:
            if f.state != FREE:
                continue
            dx = f.x - nx
            if dx > CATCH:
                break
            dy = f.y - ny
            if dx * dx + dy * dy < CATCH * CATCH:
                f.state = TAKEN
                self.chain += 1
            elif dx < -1:
                f.state = MISSED
                self.chain = 0

        if ny <= 0.3:
            self.alive = False
            return
        for p in self.plants:
            dx = p.x - nx
            if dx > PLANT:
                break
            dy = p.h - ny if ny > p.h else 0
            if dx * dx + dy * dy < PLANT * PLANT:
                self.alive = False
                return

        for a in self.anchors:
            if nx <= a.x:
                break
            if a.passed:
                continue
            a.passed = True
            self.passed += 1
            self.score += (1 if a.used else 2) * self.combo

        gone = nx - 12
        if self.anchors[0].x < gone:
            self.anchors.pop(0)
        if self.plants and self.plants[0].x < gone:
            self.plants.pop(0)
        if self.fireflies and self.fireflies[0].x < gone:
            self.fireflies.pop(0)

    def _spawn_due(self):
        while self._last_x - self.x < AHEAD:
            self._spawn()

    def _spawn(self):
        n = self._spawned
        self._spawned += 1
        tier = tier_of(n)
        rng = self._rng
        a, b, c, d, e, f = rng(), rng(), rng(), rng(), rng(), rng()

        gap = 5 if n == 0 else 5.5 + 2 * a if tier == 3 else 4.5 + 1.5 * a
        x = self._last_x + gap
        y = 8 if n == 0 else max(6.8, min(9.2, self._last_y + (b - 0.5) * (2.4 if tier >= 1 else 1.2)))
        fragile = tier >= 2 and (n == 25 or c < 0.3)

        middle = self._last_x + gap / 2
        if n > 0 and d < 0.75:
            self.fireflies.append(Firefly(middle, 4.2 + 2.6 * e))
        if n == 10 or (tier >= 1 and f < 0.35):
            self.plants.append(Plant(middle, 1.2 + 1.4 * (f / 0.35 if f < 0.35 else 0.5)))
        self.anchors.append(Anchor(x, y, fragile))
        self._last_x = x
        self._last_y = y
