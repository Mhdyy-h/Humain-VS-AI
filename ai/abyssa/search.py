"""La réflexion : une recherche arborescente Monte-Carlo (MCTS).

Avant chaque coup, l'IA imagine SIMS suites possibles. Chaque suite descend dans l'arbre
des coups en suivant les plus prometteurs, s'arrête sur une position jamais vue, demande
l'avis du réseau, puis remonte la note à tous les coups qui y ont mené.
Les bulles encore inconnues sont tirées au sort à chaque suite : l'IA ne les connaît pas.
"""

from math import sqrt
from random import random

import numpy as np

from env import GAMMA, SCALE, see
from sim import COLS, ROWS, launch, legal, spawn

CURIOSITY = 1.5  # envie d'essayer les coups peu explorés


class Node:
    """Une position de l'arbre. Pour chaque colonne : intuition, nombre d'essais, total des notes."""

    __slots__ = ("prior", "visits", "total", "kids", "n", "sum")

    def __init__(self, prior, value):
        self.prior = prior
        self.visits = [0] * COLS
        self.total = [0.0] * COLS
        self.kids = [None] * COLS
        self.n = 1
        self.sum = value


class Tree:
    def __init__(self, cols, queue, drops):
        self.start = (cols, queue[0], queue[1], drops)
        self.root = None
        self.low = float("inf")  # plus petite et plus grande note vues, pour les ramener entre 0 et 1
        self.high = -float("inf")

    def dive(self):
        """Une suite imaginée. Renvoie la position à évaluer, ou None si la partie y est perdue."""
        cols, now, after, drops = self.start
        node, path = self.root, []
        low, scale = (self.low, 1 / (self.high - self.low)) if self.high > self.low else (0.0, 0.0)
        while True:
            wish = CURIOSITY * sqrt(node.n)
            average = node.sum / node.n
            best, top = -1, -1e9
            for c in range(COLS):
                column = cols[c]
                if len(column) == ROWS and (not now or column[4] != now):
                    continue
                n = node.visits[c]
                q = node.total[c] / n if n else average
                score = (q - low) * scale + (node.prior[c] + 0.01) * wish / (1 + n)
                if score > top:
                    best, top = c, score
            cols, points, _ = launch(cols, best, now)
            drops += 1
            now, after = after, spawn(drops + 1, random)
            path.append((node, best, points))
            if not legal(cols, now):
                self.climb(path, 0.0)  # plus de place : plus aucun point à espérer
                return None
            child = node.kids[best]
            if child is None:
                self.path = path
                return see(cols, (now, after), drops)
            node = child

    def grow(self, prior, value):
        """Ajoute la position évaluée à l'arbre, et remonte sa note."""
        child = Node(prior, value)
        if self.root is None:
            self.root = child
            return
        node, c, _ = self.path[-1]
        node.kids[c] = child
        self.climb(self.path, value)

    def climb(self, path, value):
        for node, c, points in reversed(path):
            value = points / SCALE + GAMMA * value
            node.visits[c] += 1
            node.total[c] += value
            node.n += 1
            node.sum += value
            q = node.total[c] / node.visits[c]
            if q < self.low:
                self.low = q
            if q > self.high:
                self.high = q


def think(net, states, sims, noise=None):
    """Réfléchit à plusieurs parties en même temps : le réseau est plus rapide par paquets.
    Renvoie, par partie, les essais par colonne et la note de la position."""
    trees = [Tree(*s) for s in states]
    for tree, prior, value in zip(trees, *net.guess([see(*s) for s in states])):
        if noise is not None:  # à l'entraînement seulement : un peu de hasard pour découvrir d'autres coups
            prior = (0.75 * np.array(prior) + 0.25 * noise.dirichlet([1.0] * COLS)).tolist()
        tree.grow(prior, value)
    for _ in range(sims):
        waiting = [(tree, view) for tree in trees if (view := tree.dive()) is not None]
        if waiting:
            for (tree, _), prior, value in zip(waiting, *net.guess([view for _, view in waiting])):
                tree.grow(prior, value)
    return [tree.root.visits for tree in trees], [tree.root.sum / tree.root.n for tree in trees]
