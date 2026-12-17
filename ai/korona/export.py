"""Prépare les cinq niveaux pour le jeu, et vérifie que le navigateur calculera les mêmes ordres.

    python ai/korona/export.py

Écrit src/korona/brains/1.json à 5.json : le jeu ne charge que le niveau affronté. Les poids passent de 32 à 16 bits : quatre fois moins lourd à charger en texte.
"""

import base64
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch

from env import Net, allowed, see, trips_of
from sim import ISLES, Sim, make_maps

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "models"
# Réseau (numéro de leçon) et part de hasard de chaque niveau : voir record.py pour leur force.
LEVELS = [("Page", 5, 1.0), ("Garde", 20, 1.0), ("Chevalier", 70, 1.0), ("Général", 160, 1.5), ("Reine", 220, 0.25)]

NODE = """
import { readFileSync } from 'node:fs';
import { Brain } from './src/korona/brain.ts';
import { Sim } from './src/korona/sim.ts';
const levels = [1, 2, 3, 4, 5].map((n) => JSON.parse(readFileSync(`./src/korona/brains/${n}.json`, 'utf8')));
const s = new Sim(5);
const [orders, notes] = [[], []];
const brains = levels.map((l) => new Brain(l));
// Le dernier niveau joue les deux camps ; chaque niveau donne son avis sur chaque position.
for (let t = 0; t < 5400 && s.alive; t++) {
  if (t % 30 === 0) {
    notes.push(brains.map((b) => [...b.notes(s, 2)].map((v) => (v === -Infinity ? null : v))));
    const pair = [1, 2].map((me) => brains.at(-1).order(s, me) ?? [0, 0]);
    pair.forEach((o, k) => s.send(k + 1, ...o));
    orders.push(pair);
  }
  s.step();
}
console.log(JSON.stringify({ orders, notes }));
"""


def pack(state):
    scales, chunks = [], []
    for name, v in state.items():
        if name.startswith("judge"):  # seul l'entraînement a besoin du juge
            continue
        v = v.cpu().numpy().ravel()
        scale = float(np.abs(v).max()) / 32767 or 1.0
        scales.append(scale)
        chunks.append(np.round(v / scale).astype("<i2"))
    return scales, [len(c) for c in chunks], base64.b64encode(np.concatenate(chunks).tobytes()).decode()


def main(folder=OUT, levels=LEVELS):
    nets, brains = [], ROOT / "src/korona/brains"
    brains.mkdir(exist_ok=True)
    for n, (name, step, heat) in enumerate(levels, 1):
        state = torch.load(folder / f"reine_{step}.pt", map_location="cpu", weights_only=True)
        scales, sizes, blob = pack(state)
        (brains / f"{n}.json").write_text(json.dumps({"name": name, "heat": heat, "sizes": sizes, "scales": scales, "data": blob}))
        net = Net()
        net.load_state_dict(state)
        nets.append(net)

    said = json.loads(subprocess.run(["node", "--input-type=module", "-e", NODE], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
    sim, gap, same, total = Sim(make_maps(torch.tensor([5])), 1, torch.float64), 0.0, 0, 0
    yes = torch.ones(1, dtype=torch.bool)
    for pair, notes in zip(said["orders"], said["notes"]):
        for net, row in zip(nets, notes):
            with torch.no_grad():
                mine = net(see(sim, 2), trips_of(sim))[0].masked_fill(~allowed(sim, 2), -1e9)[0].double()
            theirs = torch.tensor([-1e9 if v is None else v for v in row], dtype=torch.float64)
            gap = max(gap, float((mine - theirs).abs().max()))
            same += int(mine.argmax() == theirs.argmax())
            total += 1
        for me, (start, to) in enumerate(pair, 1):
            sim.send(me, yes, torch.tensor([start]), torch.tensor([to]))
        for _ in range(30):
            sim.step()
    assert gap < 0.05 and same >= 0.98 * total, (gap, same, total)
    print(f"OK : {len(levels)} niveaux, {same}/{total} ordres identiques, écart maximal des notes {gap:.4f}")


if __name__ == "__main__":
    if len(sys.argv) > 1:  # essai : un autre dossier, et les numéros de leçon
        main(Path(sys.argv[1]), [(n, int(s), h) for (n, _, h), s in zip(LEVELS, sys.argv[2:])])
    else:
        main()
