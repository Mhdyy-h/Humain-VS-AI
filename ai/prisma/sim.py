"""Portage exact de src/prisma/sim.ts. Toute modification là-bas doit être refaite ici :
test_parity.py compare les deux nombre par nombre."""

BEAT = 32
LIVES = 3
TURN = 6
SPAWN = 4 * BEAT
JUST = 10

FLYING, CAUGHT, MISSED = range(3)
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


class Beam:
    __slots__ = ("dir", "color", "origin", "at", "lead", "state")

    def __init__(self, dir, color, origin, at, lead):
        self.dir = dir
        self.color = color
        self.origin = origin  # `from` côté TypeScript, mot réservé ici
        self.at = at
        self.lead = lead
        self.state = FLYING


class Sim:
    def __init__(self, seed):
        self.tick = 0
        self.rot = 0
        self.rot6 = 0
        self.facing = 0
        self.turned_at = -999
        self.score = 0
        self.chain = 0
        self.passed = 0
        self.cracks = 0
        self.alive = True
        self.beams = []
        self._rng = mulberry32(seed)
        self._spawned = 0
        self._introduced = 0
        self._last_at = 3 * BEAT
        self._need = 0
        self._spawn_due()

    @property
    def combo(self):
        return 3 if self.chain >= 20 else 2 if self.chain >= 8 else 1

    def step(self, side):
        if not self.alive:
            return
        self.tick += 1
        tick = self.tick
        self.rot += side
        aim = self.rot * TURN
        if self.rot6 != aim:
            self.rot6 += 1 if aim > self.rot6 else -1
            facing = (self.rot6 + TURN // 2) // TURN
            if facing != self.facing:
                self.facing = facing
                self.turned_at = tick
        self._spawn_due()

        for b in self.beams:
            if b.at != tick:
                if b.at > tick:
                    break
                continue
            self.passed += 1
            if (b.dir - self.facing) % 3 == b.color:
                b.state = CAUGHT
                self.chain += 1
                self.score += (2 if tick - self.turned_at <= JUST else 1) * self.combo
            else:
                b.state = MISSED
                self.chain = 0
                self.cracks += 1
                if self.cracks >= LIVES:
                    self.alive = False
                    return

        while self.beams and self.beams[0].at < tick - BEAT:
            self.beams.pop(0)

    def _spawn_due(self):
        while self._last_at - self.tick <= SPAWN:
            self._spawn()

    def _spawn(self):
        tier = tier_of(self._spawned)
        fresh = tier > self._introduced
        self._introduced = tier
        rng = self._rng
        a, b, c, d, e, f = rng(), rng(), rng(), rng(), rng(), rng()

        if tier == 0:
            gap = 64
        elif tier == 1:
            gap = 64 if a < 0.4 else 32
        elif tier == 2:
            gap = 64 if a < 0.2 else 32
        else:
            gap = 64 if a < 0.1 else 32 if a < 0.7 else 16

        if self._spawned == 0:
            self._need = 1 if b < 0.5 else 2
        elif b >= 0.25:
            self._need = (self._need + (1 if b < 0.625 else 2)) % 3

        at = self._last_at + gap
        lead = max(72, SPAWN - 4 * (self._spawned // 10))
        first = int(c * 6)
        double = tier >= 1 and (True if tier == 1 and fresh else d < 0.25)
        chameleon = tier >= 2 and (True if tier == 2 and fresh else e < 0.3)
        for to in (first, (first + 1 + int(f * 5)) % 6) if double else (first,):
            color = (to - self._need) % 3
            origin = (color + (1 if f < 0.5 else 2)) % 3 if chameleon else color
            self.beams.append(Beam(to, color, origin, at, lead))
            self._spawned += 1
        self._last_at = at
