// LIANA : affichage et réactions. Les règles du jeu sont toutes dans sim.ts.
import { musicStep, sfxComboLost, sfxTier } from '../shared/audio.ts';
import {
  announce, burst, clamp01, ctx, die, drawCombo, drawFx, end, fx, glow, glowSprite, input, newSeed, offscreen, onTitle,
  playIcon, popup, rand, run, scored, shakeCamera, spiky, stamp, TAU, text, view,
} from '../shared/shell.ts';
import { type Anchor, autopilot, FIRM, FRAGILE, type Plant, REACH, Sim, type SimEvent } from './sim.ts';
import { sfx, theme } from './sound.ts';

const FINISH = 200; // lianes : la partie s'arrête là, pour l'humain comme pour l'IA

const M = 14; // unités de dessin par mètre ; y est retourné (vers le haut dans la simulation)
const MINT = '#7CFFB2';
const AMBER = '#FFB14A';
const FIREFLY = '#FFE45C';
const PLANT = '#FF3D6E';
const BODY = '#EFFFFA';
const WATER = '#2FE6C8';
const TIER_NAMES = ['', 'Plantes carnivores !', 'Lianes fragiles !', 'Grands écarts !'];

let sim: Sim;
let trail: { x: number; y: number }[] = [];
let rings: { x: number; y: number; color: string; age: number }[] = [];
let camera = 0; // mètre affiché au quart gauche de l'écran
let clock = 0; // pas de musique, même quand la simulation attend
let waiting = false; // la partie commence quand le joueur s'accroche
let released = false;
let pressed = 0;

function start(live: boolean) {
  sim = new Sim(newSeed());
  trail = [];
  rings = [];
  camera = 0;
  clock = 0;
  pressed = 0;
  released = false;
  waiting = live;
  if (live) announce('Maintiens pour t’accrocher');
}

function tick(live: boolean) {
  clock++;
  if (live && clock % 8 === 0) musicStep(clock / 8 + 1, sim.tier, theme);
  if (waiting) {
    // Le tap qui lance la partie ne compte pas, sauf si on le garde appuyé.
    if (!input.held) released = true;
    pressed = input.held ? pressed + 1 : 0;
    if (!(input.held && (released || pressed > 12))) return;
    waiting = false;
  }
  const events = sim.step(live ? input.held : autopilot(sim));
  trail.push({ x: sim.x, y: sim.y });
  if (trail.length > 34) trail.shift();
  for (const e of events) react(e, live);
  if (!live && (!sim.alive || sim.passed > 60)) start(false);
  if (live && sim.alive && sim.passed >= FINISH) {
    burst(sim.x * M, -sim.y * M, 60, glowFirefly, 160);
    sfxTier();
    end(true);
  }
}

function react(e: SimEvent, live: boolean) { // live est faux pour la démo de l'écran titre, muette et calme
  const [x, y] = [sim.x * M, -sim.y * M];
  switch (e.type) {
    case 'grab':
      burst(e.anchor.x * M, -e.anchor.y * M, 10, e.anchor.fragile ? glowAmber : glowMint, 40);
      rings.push({ x: e.anchor.x * M, y: -e.anchor.y * M, color: e.anchor.fragile ? AMBER : MINT, age: 0 });
      if (live) sfx.grab(sim.chain);
      break;
    case 'release':
      burst(x, y, 6, glowBody, 25);
      if (live) sfx.release();
      break;
    case 'snap':
      burst(x, y, 16, glowAmber, 60);
      if (!live) break;
      popup('Crac !', x, y - 16, AMBER);
      fx.shake = 0.5;
      sfx.snap();
      break;
    case 'firefly':
      burst(e.firefly.x * M, -e.firefly.y * M, 18, glowFirefly, 60);
      if (live) sfx.firefly();
      break;
    case 'comboLost':
      if (live) sfxComboLost();
      break;
    case 'pass':
      if (!live) break;
      scored(e.points);
      if (e.flown) {
        popup(`Vol libre ! +${e.points}`, x, y - 16);
        burst(x, y, 12, glowMint, 60);
        fx.zoom = 1;
        sfx.flown();
      }
      break;
    case 'tier':
      rings.push({ x, y, color: MINT, age: 0 });
      if (!live) break;
      announce(TIER_NAMES[sim.tier]);
      sfxTier();
      break;
    case 'death':
      if (!live) break;
      burst(x, y, 50, glowBody, 120);
      burst(x, y, 30, e.by === 'water' ? glowWater : glowPlant, 100);
      if (e.by === 'water') {
        rings.push({ x, y: 0, color: WATER, age: 0 });
        sfx.splash();
      }
      die();
  }
}

// --- Décor ---

const glowMint = glowSprite(MINT);
const glowAmber = glowSprite(AMBER);
const glowFirefly = glowSprite(FIREFLY);
const glowPlant = glowSprite(PLANT);
const glowBody = glowSprite('#9CFFF0');
const glowWater = glowSprite(WATER);
const PETALS = spiky(6, 0.45, 0);

let scale = 1; // pixels par unité
let shore = 0; // pixel de la surface de l'eau
let left = 0; // pixel où se tient la caméra
let sky: CanvasGradient;
let layers: { tile: HTMLCanvasElement; speed: number }[] = [];

function resize() {
  const { W, H } = view;
  const room = W / H >= 1.5 ? H : H - 240;
  const metre = Math.max(12, Math.min(W / 15, room / 12.5));
  scale = metre / M;
  shore = H / 2 + metre * 5.2;
  left = W * 0.24;

  sky = ctx.createLinearGradient(0, 0, 0, shore);
  sky.addColorStop(0, '#03101A');
  sky.addColorStop(0.55, '#0A3540');
  sky.addColorStop(1, '#17695F');
  // Trois plans d'arbres qui défilent à des vitesses différentes.
  layers = [['#0C3B43', 0.12, 9, 0.03], ['#082A33', 0.3, 7, 0.045], ['#051B23', 0.55, 4, 0.07]].map(([color, speed, count, width]) => ({
    speed: speed as number,
    tile: jungle(color as string, count as number, width as number),
  }));
}

/** Un pan de jungle qui se répète : troncs, lianes pendantes et feuillage. */
function jungle(color: string, count: number, width: number) {
  const size = Math.ceil(Math.max(view.H, 700));
  return offscreen(size, (g) => {
    g.fillStyle = g.strokeStyle = color;
    const twice = (x: number, paint: (x: number) => void) => { paint(x); paint(x - size); paint(x + size); };
    for (let i = 0; i < count; i++) {
      const w = size * width * rand(0.6, 1.3);
      const lean = rand(-0.06, 0.06) * size;
      twice(((i + rand(0.2, 0.8)) / count) * size, (x) => {
        g.beginPath();
        g.moveTo(x - w / 2, 0);
        g.quadraticCurveTo(x - w / 3 + lean, size * 0.5, x - w, size);
        g.lineTo(x + w, size);
        g.quadraticCurveTo(x + w / 3 + lean, size * 0.5, x + w / 2, 0);
        g.fill();
      });
    }
    for (let i = 0; i < count * 5; i++) { // feuillage du haut
      const r = size * rand(0.05, 0.11);
      const y = size * rand(-0.04, 0.07);
      twice(rand(0, size), (x) => {
        g.beginPath();
        g.ellipse(x, y, r * 1.5, r, 0, 0, TAU);
        g.fill();
      });
    }
    g.lineWidth = Math.max(1, size * 0.003);
    for (let i = 0; i < count * 3; i++) {
      const len = size * rand(0.15, 0.45);
      const sway = rand(-20, 20);
      twice(rand(0, size), (x) => {
        g.beginPath();
        g.moveTo(x, 0);
        g.quadraticCurveTo(x + sway, len / 2, x, len);
        g.stroke();
      });
    }
    for (let i = 0; i < count * 6; i++) { // champignons et spores lumineux
      g.globalAlpha = rand(0.15, 0.5);
      g.fillStyle = i % 4 ? MINT : '#C98BFF';
      g.beginPath();
      g.arc(rand(0, size), size * rand(0.15, 0.95), rand(0.8, 2.2), 0, TAU);
      g.fill();
    }
  });
}

// --- Dessin ---

function draw(now: number, dt: number, lag: number) {
  const { W, H } = view;
  for (const r of rings) r.age += dt * 1.8;
  rings = rings.filter((r) => r.age < 1);
  const move = sim.alive && !waiting ? lag : 0;
  const x = sim.x + sim.vx * move;
  const y = sim.y + sim.vy * move + (waiting ? Math.sin(now / 350) * 0.12 : 0);
  camera += (x + sim.vx * 10 - camera) * Math.min(1, dt * 5);

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const moon = Math.min(W, H) * 0.5;
  glow(glowBody, W * 0.72, H * 0.24, moon, 0.2);
  ctx.globalAlpha = 1;
  for (const { tile, speed } of layers) {
    const size = tile.width;
    const from = -((camera * M * scale * speed) % size);
    for (let at = from - size; at < W; at += size) if (at + size > 0) ctx.drawImage(tile, at, shore - size);
  }

  ctx.save();
  ctx.translate(left, shore);
  const s = scale * (1 + fx.zoom * 0.02);
  ctx.scale(s, s);
  shakeCamera();
  ctx.translate(-camera * M, 0);
  const [from, to] = [camera - left / scale / M - 2, camera + (W - left) / scale / M + 2];

  for (const p of sim.plants) if (p.x > from && p.x < to) drawPlant(p, now, x, y);
  drawWater(now, from, to, H);
  for (const a of sim.anchors) if (a.x > from && a.x < to) drawFlower(a, now, x, y);
  for (const f of sim.fireflies) {
    if (f.state !== 'free' || f.x < from || f.x > to) continue;
    const fy = -f.y * M + Math.sin(now / 300 + f.x) * 1.5;
    glow(glowFirefly, f.x * M, fy, 13 + Math.sin(now / 130 + f.x * 3) * 2, 0.75);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFFBE0';
    ctx.beginPath();
    ctx.arc(f.x * M, fy, 2.4, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const r of rings) {
    ctx.globalAlpha = 1 - r.age;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3 * (1 - r.age);
    ctx.beginPath();
    ctx.arc(r.x, r.y, 6 + r.age * 40, 0, TAU);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  if (sim.alive) drawCreature(x, y, now);
  drawFx();
  ctx.restore();

  // Score, en grand et en retrait, en haut de l'écran
  ctx.save();
  const wide = W / H >= 1.5;
  const unit = Math.max(1.4, Math.min(W, H) / 250);
  ctx.translate(W / 2, onTitle() ? H / 2 : wide ? unit * 26 : 112 + unit * 14);
  ctx.scale(unit, unit);
  if (onTitle()) playIcon(0, 0, MINT);
  else {
    ctx.globalAlpha = 0.95;
    text(String(sim.score), 0, 0, 30 * (1 + fx.bump * 0.12), BODY);
    drawCombo(sim.combo, sim.chain, [3, 8], FIREFLY);
  }
  ctx.restore();
}

function drawWater(now: number, from: number, to: number, H: number) {
  const depth = (H - shore) / scale + 20;
  const deep = ctx.createLinearGradient(0, 0, 0, depth);
  deep.addColorStop(0, '#1FA898');
  deep.addColorStop(0.25, '#0B4A4C');
  deep.addColorStop(1, '#03141A');
  const wave = (x: number) => Math.sin(x * 0.9 + now / 500) * 1.3 + Math.sin(x * 2.3 - now / 340) * 0.7;
  ctx.beginPath();
  for (let x = from; x <= to + 0.5; x += 0.5) ctx.lineTo(x * M, wave(x));
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = WATER;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.lineTo(to * M + M, depth);
  ctx.lineTo(from * M, depth);
  ctx.closePath();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = deep;
  ctx.fill();
}

function drawFlower(a: Anchor, now: number, x: number, y: number) {
  const [ax, ay] = [a.x * M, -a.y * M];
  const color = a.fragile ? AMBER : MINT;
  const held = a === sim.held;
  const fade = a.passed && !held ? 0.35 : 1;

  // La tige descend de la canopée, hors de l'écran
  ctx.strokeStyle = color;
  ctx.globalAlpha = fade * 0.35;
  ctx.lineWidth = 1.6;
  if (a.fragile) ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.moveTo(ax + 8, ay - 400);
  ctx.bezierCurveTo(ax - 14, ay - 90, ax + 10, ay - 40, ax, ay);
  ctx.stroke();

  if (held) {
    const left = 1 - sim.hang / (a.fragile ? FRAGILE : FIRM);
    const shiver = left < 0.4 ? rand(-1, 1) * (0.4 - left) * 4 : 0; // tremble avant de casser
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + x * M) / 2 + shiver, (ay - y * M) / 2, x * M, -y * M);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.6; // temps restant avant la cassure
    ctx.strokeStyle = left < 0.4 ? PLANT : color;
    ctx.beginPath();
    ctx.arc(ax, ay, 10.5, -TAU / 4, -TAU / 4 + TAU * Math.max(0, left));
    ctx.stroke();
  } else if (a === sim.target && sim.alive) {
    const [dx, dy] = [x - a.x, y - a.y];
    if (dx * dx + dy * dy <= REACH * REACH) { // à portée : c'est elle qu'on attrapera
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 4]);
      ctx.lineDashOffset = now / 50;
      ctx.beginPath();
      ctx.moveTo(x * M, -y * M);
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(ax, ay, 10.5 + Math.sin(now / 120), 0, TAU);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  glow(a.fragile ? glowAmber : glowMint, ax, ay, held ? 22 : 16, fade * 0.6);
  ctx.globalAlpha = fade;
  stamp(PETALS, ax, ay, 6.5, now / 1500 + a.x, color);
  ctx.fillStyle = BODY;
  ctx.beginPath();
  ctx.arc(ax, ay, 2, 0, TAU);
  ctx.fill();
}

function drawPlant(p: Plant, now: number, x: number, y: number) {
  const [px, py] = [p.x * M, -p.h * M];
  const near = clamp01(1 - Math.hypot(p.x - x, p.h - y) / 4);
  const jaw = 0.35 + 0.35 * Math.abs(Math.sin(now / 350 + p.x)) + near * 0.35; // s'ouvre à l'approche
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#1E7A5A';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(px, 14);
  ctx.quadraticCurveTo(px + 5 * Math.sin(now / 900 + p.x), py / 2, px, py);
  ctx.stroke();
  glow(glowPlant, px, py, 20, 0.5 + near * 0.4);
  ctx.globalAlpha = 1;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(px, py + 2);
    ctx.rotate(-TAU / 4 + side * jaw);
    ctx.fillStyle = PLANT;
    ctx.beginPath();
    ctx.ellipse(5, side * 2.2, 8, 4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FFE3EA'; // dents
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(i * 3.2, -side * 1.4);
      ctx.lineTo(1.4 + i * 3.2, -side * 4.2);
      ctx.lineTo(2.8 + i * 3.2, -side * 1.4);
    }
    ctx.fill();
    ctx.restore();
  }
}

function drawCreature(x: number, y: number, now: number) {
  const [cx, cy] = [x * M, -y * M];
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#4FF0D8';
  ctx.lineCap = 'round';
  for (let i = 1; i < trail.length; i++) {
    const k = i / trail.length;
    ctx.globalAlpha = k * k * 0.5;
    ctx.lineWidth = 7 * k;
    ctx.beginPath();
    ctx.moveTo(trail[i - 1].x * M, -trail[i - 1].y * M);
    ctx.lineTo(trail[i].x * M, -trail[i].y * M);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  glow(glowBody, cx, cy, 24, 0.8);
  ctx.globalCompositeOperation = 'source-over';

  const speed = Math.hypot(sim.vx, sim.vy);
  const way = Math.atan2(-sim.vy, sim.vx);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(way);
  const stretch = 1 + speed * 1.1;
  ctx.scale(stretch, 1 / stretch);
  ctx.fillStyle = MINT; // deux oreilles en feuille, couchées par le vent
  for (const side of [-1, 1]) {
    const flap = side * (0.55 + 0.12 * Math.sin(now / 90));
    ctx.beginPath();
    ctx.ellipse(-5, side * 4.2, 5.5, 1.9, flap, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = BODY;
  ctx.beginPath();
  ctx.arc(0, 0, 5.6, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Les yeux regardent vers l'avant, et restent toujours à l'endroit
  const [ex, ey] = [cx + Math.cos(way) * 1.3, cy + Math.sin(way) * 1.5 - 0.4];
  const blink = now % 3100 < 110 ? 0.15 : 1;
  ctx.fillStyle = '#06262B';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(ex + side * 1.9, ey, 1, 1.5 * blink, 0, 0, TAU);
    ctx.fill();
  }
}

run({
  id: 'liana',
  title: 'LIANA',
  help: ['Maintiens pour t’accrocher,', 'relâche pour voler (Espace ou doigt).'],
  touch: 'relâche pour voler.',
  tip: 'Maintiens pour attraper une fleur !',
  danger: WATER,
  start, tick, draw, resize,
  score: () => sim.score,
});

// Accès à la partie en cours pour les tests dans le navigateur (absent de la version publiée).
if (import.meta.env.DEV) Object.assign(window, { jeu: { get sim() { return sim; }, pilote: () => autopilot(sim), get attend() { return waiting; } } });
