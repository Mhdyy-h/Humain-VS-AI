// Les habitants d'ABYSSA, dessinés une fois puis recopiés. Chacun est une liste de tracés
// dans un cercle de rayon 100 : [tracé, couleur, épaisseur si c'est un trait].
import { offscreen } from '../shared/shell.ts';

type Layer = [d: string, color: string, width?: number];
interface Creature { name: string; color: string; layers: Layer[]; eyes: [x: number, y: number, r: number][] }

const INK = '#0A1730';
const disc = (x: number, y: number, r: number) => `M${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}Z`;
const star = (n: number, outer: number, inner: number) =>
  `M${Array.from({ length: n * 2 }, (_, i) => {
    const a = (i / n) * Math.PI - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }).join('L')}Z`;

/** 0 : l'oursin. 1 à 10 : du plancton à la baleine. */
export const CREATURES: Creature[] = [
  {
    name: 'Oursin', color: '#8C5A8F',
    layers: [
      [star(13, 88, 40), '#1D0B26'], [star(13, 88, 40), '#8C5A8F', 4], [disc(0, 0, 42), '#34163F'],
      ['M-27-20L-8-11M27-20L8-11', '#FF6B6B', 7], ['M-12 21Q0 12 12 21', '#FF6B6B', 6],
    ],
    eyes: [[-16, 0, 9], [16, 0, 9]],
  },
  {
    name: 'Plancton', color: '#C8F560',
    layers: [
      ['M0-66V-40M47-47L28-28M66 0H40M47 47L28 28M0 66V40M-47 47L-28 28M-66 0H-40M-47-47L-28-28', '#C8F560', 8],
      [disc(0, 0, 42), '#C8F560'], [disc(14, 17, 11), '#8FC52E'], ['M-9 11Q0 20 9 11', INK, 5],
    ],
    eyes: [[-14, -5, 10], [14, -5, 10]],
  },
  {
    name: 'Crevette', color: '#FF8466',
    layers: [
      ['M34-42Q62-70 70-40M28-46Q44-82 62-66', '#FFC3AE', 5],
      ['M18 6L30 28M2 0L10 26M-12 4L-12 28', '#FFC3AE', 6],
      ['M-34 38L-66 42L-54 62L-26 58L-16 74L-4 46Z', '#E45B42'],
      ['M-34 52C-66 12-44-52 14-54C48-54 64-28 52-10C40 4 22-6 8-8C-12-8-20 14-6 44Z', '#FF8466'],
      ['M-46-2Q-30-4-18 8M-34-32Q-20-26-12-8M-8-50Q0-34 2-10', '#E45B42', 5],
    ],
    eyes: [[34, -30, 11]],
  },
  {
    name: 'Étoile de mer', color: '#FFD447',
    layers: [
      [star(5, 60, 30), '#FFD447'], [star(5, 60, 30), '#FFD447', 22],
      [disc(0, -46, 5) + disc(44, -14, 5) + disc(-44, -14, 5) + disc(27, 38, 5) + disc(-27, 38, 5), '#E29A16'],
      ['M-10 10Q0 22 10 10', INK, 5],
    ],
    eyes: [[-15, -5, 10], [15, -5, 10]],
  },
  {
    name: 'Hippocampe', color: '#2FE0B5',
    layers: [
      ['M26-12Q52-10 46 14Q34 20 24 12Z', '#14A587'],
      ['M8-66L22-80L24-62L40-64L32-46', '#14A587', 9],
      ['M6-14C28 0 26 24 6 36', '#2FE0B5', 36],
      ['M2 38C-18 48-14 72 6 72C22 70 20 54 8 56', '#2FE0B5', 13],
      [disc(6, -38, 25), '#2FE0B5'], ['M-6-34L-46-22', '#2FE0B5', 15],
      ['M4-4H22M8 10H28M4 24H22', '#14A587', 5],
    ],
    eyes: [[2, -42, 11]],
  },
  {
    name: 'Méduse', color: '#B592FF',
    layers: [
      ['M-34 12Q-48 34-34 50T-36 78M-12 16Q-22 38-10 54T-12 84M12 16Q2 38 14 54T12 84M34 12Q24 34 36 50T34 78', '#8E62F0', 8],
      ['M-60 12C-62-76 62-76 60 12C48 24 34 8 20 18C8 26-8 26-20 18C-34 8-48 24-60 12Z', '#B592FF'],
      ['M-34-30Q-20-50 2-50', '#E6DAFF', 8], ['M-9 2Q0 10 9 2', INK, 5],
    ],
    eyes: [[-20, -10, 11], [20, -10, 11]],
  },
  {
    name: 'Tortue', color: '#62D35B',
    layers: [
      ['M-30 24Q-48 64-66 54Q-58 36-46 14ZM22 26Q22 66 44 68Q50 44 42 16Z', '#8BEA7D'],
      [disc(56, -8, 23), '#8BEA7D'], ['M-58 16L-76 22', '#8BEA7D', 12],
      ['M-62 22C-58-62 40-62 46 22Q-8 38-62 22Z', '#2E9950'],
      ['M-40-14L-18-30L6-30L26-12M-18-30L-22 24M6-30L10 24', '#62D35B', 6],
      ['M58 2Q66 6 72 0', INK, 4],
    ],
    eyes: [[62, -13, 9]],
  },
  {
    name: 'Pieuvre', color: '#FF5FA8',
    layers: [
      ['M-36 12Q-44 52-70 40M-18 24Q-20 66-44 68M18 24Q20 66 44 68M36 12Q44 52 70 40M0 24V66', '#E33C87', 17],
      ['M-48 14C-70-84 70-84 48 14C32 36-32 36-48 14Z', '#FF5FA8'],
      [disc(-26, -46, 6) + disc(-10, -56, 4), '#FFB5D6'], ['M-9 12Q0 21 9 12', INK, 5],
    ],
    eyes: [[-19, -8, 14], [19, -8, 14]],
  },
  {
    name: 'Raie', color: '#4FB4FF',
    layers: [
      ['M0 30Q12 54-2 82', '#2B83D6', 7],
      ['M-14-44L-20-66M14-44L20-66', '#4FB4FF', 11],
      ['M0-52C34-52 34-18 82 2C50 6 32 34 0 40C-32 34-50 6-82 2C-34-18-34-52 0-52Z', '#4FB4FF'],
      [disc(-34, -2, 6) + disc(34, -2, 6) + disc(-22, 14, 4) + disc(22, 14, 4) + disc(0, 22, 5), '#D6EDFF'],
      ['M-8-14Q0-7 8-14', INK, 5],
    ],
    eyes: [[-16, -29, 10], [16, -29, 10]],
  },
  {
    name: 'Requin', color: '#C2CEE2',
    layers: [
      ['M-8-30L4-70L28-26Z', '#8FA0BE'], ['M-48 2L-84-30L-74 2L-84 34Z', '#8FA0BE'],
      ['M-60 2C-34-46 42-46 78-4C64 34-12 48-60 2Z', '#C2CEE2'],
      ['M-44 10C-10 26 40 22 72 6C50 36-14 42-44 10Z', '#F6FAFF'], ['M4 18L-8 56L30 24Z', '#8FA0BE'],
      ['M8-14V8M-2-12V6', '#8FA0BE', 5], ['M40 10L46 18L52 9L58 15L64 5', INK, 4],
    ],
    eyes: [[46, -10, 9]],
  },
  {
    name: 'Baleine', color: '#4C74FF',
    layers: [
      ['M24-40Q22-64 6-66M24-40Q28-66 46-62', '#BFE6FF', 8],
      ['M-46 8C-64 2-62-18-60-26C-76-24-86-36-86-48C-70-50-60-44-56-36C-50-46-38-50-28-46C-30-32-38-24-44-22C-42-10-34-8-26-12Z', '#4C74FF'],
      ['M-50 4C-36-24 2-42 36-36C74-30 86 2 72 28C54 54-36 54-50 4Z', '#4C74FF'],
      ['M-32 28C0 34 46 26 76 14C76 52-8 58-32 28Z', '#EAF2FF'],
      ['M-4 34L0 44M16 33L20 44M36 30L40 40M55 24L59 33', '#A9BDF5', 4],
      ['M6 20Q-6 44-26 46Q-24 26-10 14Z', '#2F52D0'], [disc(64, 10, 6), '#FF9FB0'],
    ],
    eyes: [[46, -2, 9]],
  },
];

/** Les onze bulles, en images carrées de `px` pixels. */
export const paintBubbles = (px: number) =>
  CREATURES.map(({ color, layers, eyes }, i) =>
    offscreen(px, (g) => {
      g.translate(px / 2, px / 2);
      g.scale(px / 208, px / 208);
      g.lineCap = g.lineJoin = 'round';
      if (i) { // un oursin n'a pas de bulle : il les crève
        const film = g.createRadialGradient(0, 0, 30, 0, 0, 98);
        film.addColorStop(0, color + '26');
        film.addColorStop(0.75, color + '4D');
        film.addColorStop(1, color + 'B0');
        for (const fill of ['#0A2A5CB0', film]) {
          g.fillStyle = fill;
          g.fill(new Path2D(disc(0, 0, 98)));
        }
        g.lineWidth = 5;
        g.strokeStyle = i === 10 ? '#FFD447' : color; // la baleine, le but du jeu, est cerclée d'or
        g.stroke(new Path2D(disc(0, 0, 97)));
      }
      for (const [d, paint, width] of layers) {
        const path = new Path2D(d);
        g.fillStyle = g.strokeStyle = paint;
        if (width) {
          g.lineWidth = width;
          g.stroke(path);
        } else g.fill(path);
      }
      for (const [x, y, r] of eyes) {
        g.fillStyle = '#FFFFFF';
        g.fill(new Path2D(disc(x, y, r)));
        g.fillStyle = INK;
        g.fill(new Path2D(disc(x + r * 0.15, y + r * 0.1, r * 0.62)));
        g.fillStyle = '#FFFFFF';
        g.fill(new Path2D(disc(x - r * 0.1, y - r * 0.2, r * 0.22)));
      }
      if (!i) return;
      g.strokeStyle = '#FFFFFFCC'; // reflets
      g.lineWidth = 8;
      g.stroke(new Path2D('M-80-22A83 83 0 0 1-44-70M-28-79L-25-80'));
    }));
