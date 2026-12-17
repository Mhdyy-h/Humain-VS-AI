"""Portage exact de src/abyssa/sim.ts. Toute modification là-bas doit être refaite ici :
test_parity.py compare les deux coup par coup.

Ici la grille est un tuple de tuples, jamais modifié : la recherche essaie des milliers
de coups par seconde, et deux grilles peuvent partager leurs colonnes inchangées."""

from functools import lru_cache

COLS = 5
ROWS = 5
URCHIN = 0
WHALE = 10
TIERS = (10, 25, 50)
KINDS = (4, 5, 5, 6)
URCHINS = (0, 0.12, 0.18, 0.22)

EMPTY = ((),) * COLS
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


def spawn(n, rng):
    """La n-ième bulle de la partie."""
    tier = tier_of(n)
    a = rng()
    b = rng()
    if n == 10 or a < URCHINS[tier]:
        return URCHIN
    return 1 + int(b * KINDS[tier])


def legal(cols, piece):
    """Colonnes où la bulle peut partir."""
    return [c for c in range(COLS) if len(cols[c]) < ROWS or (piece and cols[c][4] == piece)]


@lru_cache(maxsize=50_000)  # la recherche repasse sans cesse par les mêmes coups
def launch(cols, col, piece):
    """Renvoie (grille, points, longueur de la chaîne)."""
    column = cols[col]
    r = len(column)
    cols = cols[:col] + (column + (piece,),) + cols[col + 1:]
    # Le cas le plus fréquent, réglé tout de suite : la bulle ne touche aucune jumelle.
    if not (piece and ((r and column[r - 1] == piece)
                       or (col and len(cols[col - 1]) > r and cols[col - 1][r] == piece)
                       or (col < 4 and len(cols[col + 1]) > r and cols[col + 1][r] == piece))):
        return cols, 0, 0
    points = chain = 0
    while True:
        wave = merge(cols, col, chain + 1)
        if wave is None:
            return cols, points, chain
        cols, gained = wave
        points += gained
        chain += 1


def merge(cols, home, chain):
    grid = {(c, r): v for c, column in enumerate(cols) for r, v in enumerate(column)}
    seen = set()
    popped = set()
    gone = set()
    changed = {}
    points = 0
    for cell, level in grid.items():
        if not level or cell in seen:
            continue
        cells = [cell]
        urchins = []
        seen.add(cell)
        for x, y in cells:  # la liste grandit pendant qu'on la parcourt
            for near in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                other = grid.get(near)
                if other == URCHIN:
                    urchins.append(near)
                elif other == level and near not in seen:
                    seen.add(near)
                    cells.append(near)
        if len(cells) < 2:
            continue
        popped.update(urchins)
        up = level + len(cells) - 1
        points += up * chain
        gone.update(cells)
        if up <= WHALE:
            into = min(cells, key=lambda p: abs(p[0] - home) * 8 + p[1])
            gone.discard(into)
            changed[into] = up
    if not gone:
        return None
    gone |= popped
    grid.update(changed)
    cols = tuple(tuple(grid[c, r] for r in range(len(column)) if (c, r) not in gone) for c, column in enumerate(cols))
    return cols, points + len(popped) * chain


class Sim:
    def __init__(self, seed):
        self._rng = mulberry32(seed)
        self.cols = EMPTY
        self.queue = [spawn(0, self._rng), spawn(1, self._rng)]
        self.score = 0
        self.drops = 0
        self.alive = True

    def step(self, col):
        """Renvoie les points gagnés."""
        piece = self.queue[0]
        if not self.alive or col not in legal(self.cols, piece):
            return 0
        self.cols, points, self.chain = launch(self.cols, col, piece)
        self.score += points
        self.drops += 1
        self.queue = [self.queue[1], spawn(self.drops + 1, self._rng)]
        self.alive = bool(legal(self.cols, self.queue[0]))
        return points
