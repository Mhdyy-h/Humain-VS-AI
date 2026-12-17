"""Portage exact de src/orbita/sim.ts. Toute modification là-bas doit être refaite ici :
test_parity.py compare les deux nombre par nombre."""

BEAT = 32
ORBITS = (0.56, 0.86)
TIERS = (10, 25, 50)

LEAD = 4 * BEAT
JUMP = 1 / 8
BASE_SPEED = 0.0262
HIT = 0.08
GRAZE = 0.18
PASS = 8
PULSAR_LAST_FLIP = 24

KINDS = ("rock", "counter", "gate", "pulsar")
ROCK, COUNTER, GATE, PULSAR = range(4)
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


class Obstacle:
    __slots__ = ("kind", "lane", "at", "closing", "grazed", "passed")

    def __init__(self, kind, lane, at):
        self.kind = kind
        self.lane = lane
        self.at = at
        self.closing = 1.5 if kind == COUNTER else 1
        self.grazed = False
        self.passed = False


class Dust:
    __slots__ = ("lane", "at", "state")

    def __init__(self, lane, at):
        self.lane = lane
        self.at = at
        self.state = FREE


def lane_at(o, tick):
    if o.kind != PULSAR:
        return o.lane
    flips_left = max(0, -((tick - o.at + PULSAR_LAST_FLIP) // BEAT))
    return 1 - o.lane if flips_left % 2 else o.lane


class Sim:
    def __init__(self, seed):
        self.tick = 0
        self.angle = 0.0
        self.speed = BASE_SPEED
        self.lane = 1
        self.pos = 1.0
        self.score = 0
        self.chain = 0
        self.passed = 0
        self.alive = True
        self.obstacles = []
        self.dust = []
        self._rng = mulberry32(seed)
        self._spawned = 0
        self._last_at = 3 * BEAT
        self._last_lane = 0
        self._spawn_due()

    @property
    def combo(self):
        return 3 if self.chain >= 8 else 2 if self.chain >= 3 else 1

    def step(self, jump):
        if not self.alive:
            return
        self.tick += 1
        tick = self.tick
        if jump:
            self.lane = 1 - self.lane
        self.pos += max(-JUMP, min(JUMP, self.lane - self.pos))

        target = BASE_SPEED * (1 + 0.03 * min(15, self.passed // 10))
        self.speed += (target - self.speed) * 0.02
        self.angle += self.speed
        self._spawn_due()

        speed = self.speed
        r = ORBITS[0] + (ORBITS[1] - ORBITS[0]) * self.pos

        for d in self.dust:
            if d.state != FREE:
                continue
            dx = (d.at - tick) * speed * r
            if abs(dx) < 0.07 and abs(r - ORBITS[d.lane]) < 0.08:
                d.state = TAKEN
                self.chain += 1
            elif tick > d.at + PASS:
                d.state = MISSED
                self.chain = 0

        for o in self.obstacles:
            if o.passed:
                continue
            dx = (o.at - tick) * speed * o.closing * r
            dy = r - ORBITS[lane_at(o, tick)]
            dist2 = dx * dx + dy * dy
            if o.kind == GATE:
                hit = abs(dx) < 0.05 and abs(r - ORBITS[1 - o.lane]) > 0.08
            else:
                hit = dist2 < HIT * HIT
            if hit:
                self.alive = False
                return
            if dist2 < GRAZE * GRAZE:
                o.grazed = True
            if tick >= o.at + PASS:
                o.passed = True
                self.passed += 1
                self.score += (2 if o.grazed else 1) * self.combo

        gone = tick - 2 * BEAT
        if self.obstacles and self.obstacles[0].at < gone:
            self.obstacles.pop(0)
        if self.dust and self.dust[0].at < gone:
            self.dust.pop(0)

    def _spawn_due(self):
        while self._last_at - self.tick <= LEAD:
            self._spawn()

    def _spawn(self):
        n = self._spawned
        self._spawned += 1
        tier = tier_of(n)
        rng = self._rng
        a, b, c, d, e = rng(), rng(), rng(), rng(), rng()

        if tier == 0:
            gap = 64
        elif tier == 1:
            gap = 64 if a < 0.4 else 32
        elif tier == 2:
            gap = 64 if a < 0.2 else 32
        else:
            gap = 64 if a < 0.15 else 32 if a < 0.75 else 16

        kind = ROCK
        if n == TIERS[0] or (tier >= 1 and b < 0.3):
            kind = COUNTER
        if n == TIERS[1] or (tier >= 2 and 0.3 <= b < 0.55):
            kind = GATE
        if n == TIERS[2] or (tier >= 3 and 0.55 <= b < 0.75):
            kind = PULSAR

        lane = 1 - self._last_lane if n == 0 or c < 0.65 else self._last_lane
        at = self._last_at + gap
        if n > 0 and gap >= BEAT and d < 0.75:
            self.dust.append(Dust(0 if e < 0.5 else 1, at - gap // 2))
        self.obstacles.append(Obstacle(kind, lane, at))
        self._last_at = at
        self._last_lane = lane
