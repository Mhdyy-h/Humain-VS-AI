"""Environnement Gymnasium de PRISMA.

Équité avec l'humain, comme dans ORBITA : 100 ms de réaction, 15 décisions par seconde,
et pas plus vite qu'un doigt rapide. L'IA ne voit que les rayons proches.
"""

from collections import deque

import gymnasium as gym
import numpy as np

from sim import LIVES, TURN, Sim

ACT_EVERY = 4  # pas de simulation entre deux décisions
REACTION = 6  # pas entre la décision et le mouvement : 100 ms
TAP = 8  # pas minimum entre deux mouvements
SIGHT = 60  # pas d'avance vus par l'IA (1 s) ; l'écran en montre au moins 72
MAX_PASSED = 300  # fin de partie, comme pour l'humain
SIDES = (0, -1, 1)  # les trois actions : attendre, tourner à gauche, tourner à droite


class Player:
    """Une partie jouée par l'IA."""

    def __init__(self, seed, reaction=REACTION):
        self.sim = Sim(seed)
        self.pending = deque([0] * reaction)
        self.since_tap = TAP
        self.locked = (0, 0)  # dernier rayon dont le sort est joué : (arrivée, 1 reçu / -1 raté)

    def advance(self, action):
        for i in range(ACT_EVERY):
            side = SIDES[action] if i == 0 and self.since_tap >= TAP else 0
            self.since_tap = 1 if side else self.since_tap + 1
            self.pending.append(side)
            self.sim.step(self.pending.popleft())
        for b in self.sim.beams:
            if b.at >= self.reach:
                break
            if b.at > max(self.sim.tick, self.locked[0]):
                self.locked = (b.at, 1 if (b.dir - b.color - self.aim) % 3 == 0 else -1)

    @property
    def aim(self):
        """Orientation visée, mouvements déjà décidés compris."""
        return self.sim.rot + sum(self.pending)

    @property
    def reach(self):
        """Avant ce pas, plus aucune décision ne peut changer quoi que ce soit."""
        return self.sim.tick + len(self.pending) + TURN // 2

    def observe(self):
        """18 nombres entre -1 et 1 : rotation en cours, trois rayons (distance, déjà bon ?, à gauche ?,
        à droite ?), fissures, combo, temps depuis la dernière rotation, sort du rayon déjà joué,
        droit de bouger."""
        s = self.sim
        rot, reach = self.aim, self.reach
        obs = [(rot * TURN - s.rot6) / (2 * TURN)]
        for b in s.beams:
            if b.at < reach:
                continue
            distance = (b.at - s.tick) / SIGHT
            if distance > 1:
                break
            need = (b.dir - b.color - rot) % 3  # 0 : bonne face ; 1 : à droite ; 2 : à gauche
            obs += [distance, 2 * (need == 0) - 1, 2 * (need == 2) - 1, 2 * (need == 1) - 1]
            if len(obs) == 13:
                break
        obs += [1, 0, 0, 0] * ((13 - len(obs)) // 4)
        obs += [2 * s.cracks / LIVES - 1, s.chain / 10 - 1, (s.tick - s.turned_at) / 16 - 1,
                self.locked[1] if self.locked[0] > s.tick else 0, 1 if self.since_tap >= TAP else -1]
        return np.clip(np.array(obs, dtype=np.float32), -1, 1)


class PrismaEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self):
        self.action_space = gym.spaces.Discrete(3)
        self.observation_space = gym.spaces.Box(-1, 1, (18,), np.float32)

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        self.player = Player(int(self.np_random.integers(2**32)))
        return self.player.observe(), {}

    def step(self, action):
        s = self.player.sim
        score, cracks = s.score, s.cracks
        self.player.advance(int(action))
        reward = (s.score - score) / 3 - (s.cracks - cracks)
        return self.player.observe(), reward, not s.alive, s.passed >= MAX_PASSED, {}
