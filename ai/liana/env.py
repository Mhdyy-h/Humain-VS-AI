"""Ce que l'IA de LIANA voit et peut faire.

Pas besoin de Gymnasium ici : un algorithme génétique ne demande ni récompense à chaque
pas ni gradient, seulement une note à la fin de la partie.
Équité avec l'humain, comme dans ORBITA : 100 ms de réaction et 15 décisions par seconde.
"""

from collections import deque

from sim import FIRM, FRAGILE, FREE, Sim

ACT_EVERY = 4  # pas de simulation entre deux décisions
REACTION = 6  # pas entre la décision et le geste : 100 ms
MAX_PASSED = 200  # fin de partie, comme pour l'humain
INPUTS = 15


class Player:
    """Une partie jouée par l'IA. L'action est « tenir » (vrai) ou « lâcher » (faux)."""

    def __init__(self, seed):
        self.sim = Sim(seed)
        self.pending = deque([False] * REACTION)
        self.progress = (0, 0)  # (lianes passées, pas où la dernière l'a été)

    @property
    def over(self):
        s = self.sim
        if s.passed != self.progress[0]:
            self.progress = (s.passed, s.tick)
        stuck = s.tick - self.progress[1] > 600  # se balance sur place depuis 10 s
        return not s.alive or s.passed >= MAX_PASSED or stuck

    def advance(self, hold):
        for _ in range(ACT_EVERY):
            self.pending.append(hold)
            self.sim.step(self.pending.popleft())

    def observe(self):
        """15 nombres, entre -1 et 1 environ."""
        s = self.sim
        x, y = s.x, s.y
        ahead = [a for a in s.anchors[:8] if a.x > x and a is not s.held][:2]
        near, after = (s.held, ahead[0]) if s.held else ahead
        plant = next((p for p in s.plants if p.x > x - 0.6), None)
        fly = next((f for f in s.fireflies if f.state == FREE and f.x > x - 0.6), None)
        return [
            y / 5 - 1, s.vx * 5, s.vy * 5,
            1 if s.held else -1, 1 if self.pending[-1] else -1,
            (near.x - x) / 5, (near.y - y) / 5,
            s.hang / (FRAGILE if near.fragile else FIRM) if s.held else 0, 1 if near.fragile else -1,
            (after.x - x) / 10, (after.y - y) / 5,
            min(1, (plant.x - x) / 8) if plant else 1, plant.h / 3 if plant else 0,
            min(1, (fly.x - x) / 8) if fly else 1, (fly.y - y) / 5 if fly else 0,
        ]
