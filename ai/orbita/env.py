"""Environnement Gymnasium d'ORBITA.

Équité avec l'humain :
- l'IA ne voit que ce qui est à l'écran, et moins loin que l'humain ;
- ses sauts arrivent 100 ms après sa décision (temps de réaction) ;
- elle décide 15 fois par seconde et ne peut pas sauter de nouveau avant d'avoir
  atterri. Sans cela, elle flotterait entre les deux orbites, là où rien ne la touche.
"""

from collections import deque

import gymnasium as gym
import numpy as np

from sim import BASE_SPEED, FREE, Sim, lane_at

ACT_EVERY = 4  # pas de simulation entre deux décisions
REACTION = 6  # pas entre la décision et le saut : 100 ms
LANDING = 8  # pas minimum entre deux sauts : la durée d'un saut
SIGHT = 1.2  # angle (radians) vu par l'IA, soit 0,8 s d'avance ; l'écran en montre 4,6.
# Quelques pas d'écart décident de la vie ou de la mort : avec une vue de 4,6, cet écart est
# minuscule dans l'observation, et l'apprentissage est plus lent et s'effondre par moments.
MAX_PASSED = 300  # une partie d'entraînement s'arrête là : environ 2 min 30


class Player:
    """Une partie jouée par l'IA. `decide` reçoit l'observation et renvoie 0 ou 1."""

    def __init__(self, seed, reaction=REACTION):
        self.sim = Sim(seed)
        self.pending = deque([False] * reaction)
        self.since_jump = LANDING

    def advance(self, action):
        for i in range(ACT_EVERY):
            jump = i == 0 and action == 1 and self.since_jump >= LANDING
            self.since_jump = 0 if jump else self.since_jump
            self.since_jump += 1
            self.pending.append(jump)
            self.sim.step(self.pending.popleft())

    def observe(self):
        """15 nombres entre -1 et 1 : orbite visée, position, vitesse, 3 obstacles (distance, orbite,
        type), la prochaine poussière (distance, orbite) et le combo.

        Seuls comptent les obstacles qu'un saut décidé maintenant peut encore éviter. Si on
        laisse aussi celui qu'on est en train de croiser, l'IA attend qu'il disparaisse pour
        regarder le suivant, et meurt dès que deux obstacles se suivent à un demi-temps.
        """
        s = self.sim
        reach = s.tick + len(self.pending)  # premier pas qu'une décision prise maintenant peut changer
        lane = s.lane ^ (sum(self.pending) & 1)  # compte les sauts déjà décidés
        obs = [2 * lane - 1, 2 * s.pos - 1, (s.speed / BASE_SPEED - 1) / 0.225 - 1]
        for o in s.obstacles:
            if o.at + 1 < reach:
                continue
            distance = (o.at - s.tick) * s.speed * o.closing / SIGHT
            if distance < 1:
                obs += [distance, 2 * lane_at(o, s.tick) - 1, o.kind / 1.5 - 1]
            else:
                obs += [1, 0, 0]
            if len(obs) == 12:
                break
        obs += [1, 0, 0] * ((12 - len(obs)) // 3)
        dust = next((d for d in s.dust if d.state == FREE and d.at >= reach), None)
        distance = (dust.at - s.tick) * s.speed / SIGHT if dust else 1
        obs += [distance, 2 * dust.lane - 1] if distance < 1 else [1, 0]
        obs.append(s.chain / 4 - 1)  # 3 poussières d'affilée : x2 ; 8 : x3
        return np.clip(np.array(obs, dtype=np.float32), -1, 1)


class OrbitaEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, reaction=REACTION):
        self.reaction = reaction
        self.action_space = gym.spaces.Discrete(2)
        self.observation_space = gym.spaces.Box(-1, 1, (15,), np.float32)

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        self.player = Player(int(self.np_random.integers(2**32)), self.reaction)
        return self.player.observe(), {}

    def step(self, action):
        s = self.player.sim
        before = s.score
        self.player.advance(int(action))
        # Les points, et non les obstacles : c'est le score que le duel compare. Récompensée à la
        # survie, l'IA devient immortelle mais marque si peu qu'on la bat en mourant tout de suite.
        reward = (s.score - before) / 2 + (0.01 if s.alive else -1.0)
        return self.player.observe(), reward, not s.alive, s.passed >= MAX_PASSED, {}
