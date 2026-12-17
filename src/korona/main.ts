// KORONA : affichage et commandes. Les règles sont dans sim.ts, le cerveau de l'IA dans brain.ts.
import { musicStep, sfxTier } from '../shared/audio.ts';
import {
  announce, burst, clamp01, ctx, die, down, drawFx, end, fx, glow, glowSprite, input, newSeed, onTitle,
  playIcon, popup, rand, run, shakeCamera, TAU, text, view,
} from '../shared/shell.ts';
import { bestOf } from '../shared/store.ts';
import { ACT_EVERY, Brain, REACTION } from './brain.ts';
import { BEACON, bot, CAP, distance, DURATION, type Fleet, FORT, HEIGHT, HIVE, type Isle, Sim, type SimEvent, WIDTH } from './sim.ts';
import { sfx, theme } from './sound.ts';

const GOLD = '#FFC94A';
const ICE = '#62D2FF';
const NEUTRAL = '#B9A6B8';
const COLORS = [NEUTRAL, GOLD, ICE];
const RADIUS = [5.4, 5.4, 6.4, 5.4]; // rayon d'une île, par type
const NAMES = ['', 'Page', 'Garde', 'Chevalier', 'Général', 'Reine'];
const LAST = 5;
const FX = 2; // textes volants et particules sont pensés pour un repère deux fois plus fin
const files = import.meta.glob<string>('./brains/*.json', { query: '?url', import: 'default', eager: true });

let sim: Sim;
let brain: Brain | null = null; // arrive après la page : le titre s'affiche sans l'attendre
let awake = 0; // niveau du cerveau demandé
let level = 1;
let played = false; // la partie en cours compte
let plan: [number, number] | null = null; // ordre de l'IA, donné après son temps de réaction
let picked = -1; // île d'où l'on tire une flèche
let dragging = false;
let cursor = -1; // île visée au clavier ; -1 : pas de clavier
let rings: { isle: Isle; age: number; color: string }[] = [];
let glows: number[] = []; // éclat de chaque île, de 1 à 0
let swarm = new WeakMap<Fleet, { x: number; y: number; k: number }[]>();
let hold = 0; // fin de partie : on laisse voir la dernière prise

const unlocked = () => Math.min(LAST, bestOf('korona') + 1);

/** Charge le cerveau d'un niveau (150 ko), une seule fois. */
async function wake(n: number) {
  if (awake === n) return;
  awake = n;
  brain = null;
  try {
    const loaded = new Brain(await (await fetch(files[`./brains/${n}.json`])).json());
    if (awake === n) brain = loaded;
  } catch {
    awake = 0; // réseau coupé : on réessaiera à la prochaine partie
  }
}

function start(live: boolean) {
  sim = new Sim(newSeed());
  played = live;
  level = unlocked();
  void wake(level);
  if (live) announce(`Niveau ${level} : ${NAMES[level]}`);
  plan = null;
  picked = cursor = -1;
  dragging = false;
  rings = [];
  glows = sim.isles.map(() => 0);
  hold = 0;
}

function tick(live: boolean) {
  if (hold > 0) {
    if (--hold === 0) finish(live);
    return;
  }
  const t = sim.tick;
  if (live) {
    orders();
    if (t % ACT_EVERY === 0) plan = brain ? brain.order(sim, 2, brain.heat) : bot(sim, 2); // le robot garde la place si le cerveau tarde
    if (t % ACT_EVERY === REACTION && plan) react(sim.send(2, ...plan), live);
    if (t % 8 === 0) musicStep(t / 8 + 1, Math.min(3, Math.floor(t / 2700)), theme);
  } else if (t % 40 === 0) {
    for (const me of [1, 2]) {
      const move = bot(sim, me);
      if (move) sim.send(me, ...move);
    }
  }
  react(sim.step(), live);
}

function finish(live: boolean) {
  if (!live) return start(false);
  if (sim.winner === 2) return die();
  if (sim.winner === 1) sfx.win();
  else sfxTier();
  end(sim.winner === 1);
}

function verdict() {
  if (sim.winner === 0) return 'Égalité ! On recommence ?';
  if (sim.winner === 2) return `${NAMES[level]} gagne. Revanche ?`;
  return level === LAST ? 'Tu bats l’IA la plus forte !' : `Victoire ! Voici le niveau ${level + 1}`;
}

// --- Commandes : glisser d'une île à l'autre, ou toucher l'une puis l'autre ---

function orders() {
  if (picked >= 0 && sim.isles[picked].owner !== 1) picked = -1; // prise pendant qu'on visait
  if (input.tap && input.key) keyboard();
  else if (input.tap) {
    cursor = -1;
    const i = isleAt(input.x, input.y);
    if (picked >= 0 && i >= 0 && i !== picked) {
      give(picked, i);
      picked = -1;
    } else if (i >= 0 && sim.isles[i].owner === 1) {
      picked = i;
      dragging = true;
      sfx.pick();
    } else {
      picked = -1;
      if (i >= 0) sfx.no();
    }
  }
  if (dragging && ![...down].some((d) => typeof d === 'number')) {
    dragging = false;
    const i = isleAt(input.x, input.y);
    if (i >= 0 && i !== picked && picked >= 0) {
      give(picked, i);
      picked = -1;
    } else if (i !== picked) picked = -1; // relâché dans l'eau ; sur la même île, elle reste choisie
  }
}

function keyboard() {
  if (cursor < 0) cursor = sim.isles.findIndex((i) => i.owner === 1);
  if (input.key === 'Space') {
    if (picked >= 0 && picked !== cursor) {
      give(picked, cursor);
      picked = -1;
    } else if (picked < 0 && sim.isles[cursor]?.owner === 1) {
      picked = cursor;
      sfx.pick();
    } else picked = -1;
    return;
  }
  const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[input.key];
  if (!way) return;
  const [x0, y0] = place(sim.isles[cursor] ?? sim.isles[0]);
  let best = Infinity;
  const from = cursor;
  sim.isles.forEach((isle, i) => {
    const [x, y] = place(isle);
    const along = (x - x0) * way[0] + (y - y0) * way[1];
    const beside = Math.abs((x - x0) * way[1]) + Math.abs((y - y0) * way[0]);
    if (i === from || along <= 1 || along + beside * 2 >= best) return;
    best = along + beside * 2;
    cursor = i;
  });
}

function give(from: number, to: number) {
  const events = sim.send(1, from, to);
  if (events.length) react(events, true);
  else sfx.no();
}

function isleAt(px: number, py: number) {
  const [x, y] = [(px - view.W / 2) / scale, (py - middle) / scale];
  let best = 11; // un doigt est large : on prend l'île la plus proche
  let found = -1;
  sim.isles.forEach((isle, i) => {
    const [ix, iy] = place(isle);
    const d = Math.hypot(ix - x, iy - y);
    if (d < best) [best, found] = [d, i];
  });
  return found;
}

function react(events: SimEvent[], live: boolean) {
  for (const e of events) {
    if (e.type === 'send') {
      swarm.set(e.fleet, Array.from({ length: Math.min(26, e.fleet.troops) }, () => ({ x: rand(-3.4, 3.4), y: rand(-2.4, 2.4), k: rand(0, TAU) })));
      if (live && e.fleet.owner === 1) sfx.send(e.fleet.troops);
      continue;
    }
    if (e.type === 'end') {
      hold = 50;
      picked = -1;
      continue;
    }
    const isle = sim.isles[e.to];
    const [x, y] = place(isle);
    glows[e.to] = 1;
    if (e.type === 'land') continue;
    burst(x * FX, y * FX, e.type === 'take' ? 22 : 9, GLOWS[e.owner], e.type === 'take' ? 60 : 36);
    if (e.type === 'fight') {
      if (live && (e.owner === 1 || isle.owner === 1)) sfx.fight();
      continue;
    }
    rings.push({ isle, age: 0, color: COLORS[e.owner] });
    if (!live) continue;
    if (e.owner === 1) {
      sfx.take();
      popup('Prise !', x * FX, (y - 7) * FX, GOLD);
    } else if (e.from === 1) {
      sfx.lose();
      fx.shake = 0.35;
      popup('Perdue', x * FX, (y - 7) * FX, '#FF8A8A');
    }
  }
}

// --- Dessin ---

const GLOWS = COLORS.map(glowSprite);
const warm = glowSprite('#FFE9B8');
let scale = 1;
let middle = 0;
let turned = false; // écran large : la carte est couchée, ton château à gauche
const waves = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), w: rand(8, 34), k: rand(0, TAU) }));

function resize() {
  const { W, H } = view;
  turned = W / H >= 1.25;
  middle = turned ? H / 2 + 12 : H / 2;
  scale = turned ? Math.min(W / (HEIGHT + 6), (H - 34) / (WIDTH + 2)) : Math.min(W / (WIDTH + 2), (H - 190) / (HEIGHT + 2));
}

/** Position à l'écran, depuis le centre. Ton château est en bas, ou à gauche sur un écran large. */
const spot = (x: number, y: number): [number, number] => (turned ? [y - HEIGHT / 2, x - WIDTH / 2] : [x - WIDTH / 2, HEIGHT / 2 - y]);
const place = (isle: Isle) => spot(isle.x, isle.y);

function draw(now: number, dt: number) {
  const { W, H } = view;
  const playing = document.body.dataset.mode === 'play';
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#5A2446');
  sky.addColorStop(0.45, '#33183B');
  sky.addColorStop(1, '#170B20');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#FFB58A'; // reflets du couchant
  for (const w of waves) {
    ctx.globalAlpha = 0.1 + 0.08 * Math.sin(now / 900 + w.k);
    ctx.fillRect(w.x * W + Math.sin(now / 2600 + w.k) * 8, w.y * H, w.w, 1.5);
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(W / 2, middle);
  ctx.scale(scale, scale);
  shakeCamera();
  if (!playing) ctx.globalAlpha = 0.5;

  drawAim(now, playing);
  for (const isle of sim.isles) drawShore(isle, now);
  for (const f of sim.fleets) drawFleet(f, now);
  sim.isles.forEach((isle, i) => drawIsle(isle, i, now, dt));
  ctx.globalCompositeOperation = 'lighter';
  for (const r of rings) {
    r.age += dt * 1.6;
    const [x, y] = place(r.isle);
    ctx.globalAlpha = clamp01(1 - r.age);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 1.4 * clamp01(1 - r.age);
    ctx.beginPath();
    ctx.arc(x, y, 7 + r.age * 11, 0, TAU);
    ctx.stroke();
  }
  rings = rings.filter((r) => r.age < 1);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.scale(1 / FX, 1 / FX);
  drawFx();
  ctx.restore();

  if (!playing) {
    ctx.fillStyle = '#170B2088';
    ctx.fillRect(0, 0, W, H);
  }
  if (onTitle()) playIcon(W / 2, middle, GOLD);
  else if (playing) drawBoard();
}

/** Flèche de l'ordre qu'on prépare. */
function drawAim(now: number, playing: boolean) {
  if (!playing) return;
  if (cursor >= 0) {
    const [x, y] = place(sim.isles[cursor]);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 0.7;
    ctx.setLineDash([2, 1.6]);
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (picked < 0) return;
  const isle = sim.isles[picked];
  const [x, y] = place(isle);
  glow(GLOWS[1], x, y, 14, 0.7);
  ctx.globalAlpha = 1;
  const over = cursor >= 0 ? cursor : isleAt(input.x, input.y);
  const aimed = over >= 0 && over !== picked;
  if (!dragging && !aimed) return;
  const [tx, ty] = aimed ? place(sim.isles[over]) : [(input.x - view.W / 2) / scale, (input.y - middle) / scale];
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 2]);
  ctx.lineDashOffset = -now / 60;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  if (aimed) {
    ctx.beginPath();
    ctx.arc(tx, ty, 9, 0, TAU);
    ctx.stroke();
    text(String(Math.floor(isle.troops / 2)), (x + tx) / 2, (y + ty) / 2 - 3, 5, '#FFFFFF');
  }
}

/** Contour irrégulier, fixe pour chaque île. */
function coast(isle: Isle, r: number) {
  const [x, y] = place(isle);
  ctx.beginPath();
  for (let a = 0; a < 18; a++) {
    const k = (a / 18) * TAU;
    const rr = r * (1 + 0.07 * Math.sin(k * 3 + isle.x) + 0.05 * Math.sin(k * 5 + isle.y));
    ctx.lineTo(x + Math.cos(k) * rr, y + Math.sin(k) * rr);
  }
  ctx.closePath();
}

function drawShore(isle: Isle, now: number) {
  const r = RADIUS[isle.kind];
  const [x, y] = place(isle);
  const shade = ctx.globalAlpha;
  if (isle.owner) glow(GLOWS[isle.owner], x, y, r * 2.5, 0.42 * shade);
  ctx.globalAlpha = shade * 0.3;
  ctx.fillStyle = '#FFD9B0';
  coast(isle, r + 1.5 + Math.sin(now / 800 + isle.x) * 0.35); // écume
  ctx.fill();
  ctx.globalAlpha = shade;
}

function drawIsle(isle: Isle, i: number, now: number, dt: number) {
  const [x, y] = place(isle);
  const r = RADIUS[isle.kind];
  const color = COLORS[isle.owner];
  glows[i] = Math.max(0, glows[i] - dt * 3);
  const shade = ctx.globalAlpha;

  if (isle.kind === BEACON) { // faisceau du phare
    const a = now / 1400 + isle.x;
    ctx.globalAlpha = shade * 0.2;
    ctx.fillStyle = '#FFF3C9';
    for (const k of [a, a + Math.PI]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, 16, k - 0.16, k + 0.16);
      ctx.fill();
    }
    ctx.globalAlpha = shade;
  }

  coast(isle, r);
  ctx.fillStyle = isle.owner === 1 ? '#5E4415' : isle.owner === 2 ? '#164A66' : '#4A3A4C';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.9 + glows[i];
  ctx.stroke();

  ctx.strokeStyle = ctx.fillStyle = color;
  if (isle.kind === FORT) { // créneaux
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((k / 8) * TAU + 0.39);
      ctx.fillRect(r - 0.9, -1.3, 2.4, 2.6);
      ctx.restore();
    }
  } else if (isle.kind === HIVE) { // alvéoles
    ctx.lineWidth = 0.55;
    ctx.globalAlpha = shade * 0.75;
    for (const [hx, hy] of [[-2.1, -3.3], [2.1, -3.3], [0, -4.5], [0, 4], [-2.1, 2.9], [2.1, 2.9]]) {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) ctx.lineTo(x + hx + Math.cos((k / 6) * TAU) * 1.2, y + hy + Math.sin((k / 6) * TAU) * 1.2);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.globalAlpha = shade;
  } else if (isle.kind === BEACON) {
    ctx.fillRect(x - 0.7, y - r - 2.2, 1.4, 3);
    glow(warm, x, y - r - 2.4, 2.6, shade);
    ctx.globalAlpha = shade;
  }

  // Les lucioles tournent autour : on voit la force d'une île sans lire le nombre
  if (isle.owner) {
    const n = Math.min(22, Math.floor(isle.troops / 2));
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + now / 2200 + Math.sin(now / 900 + k) * 0.3; // 2,4 radians : bien répartis quel que soit leur nombre
      const d = r + 2 + (k % 4) * 0.9 + Math.sin(now / 420 + k) * 0.4;
      glow(GLOWS[isle.owner], x + Math.cos(a) * d, y + Math.sin(a) * d, 1.5, shade);
    }
    ctx.globalAlpha = shade;
    if (isle.troops >= CAP[isle.kind]) { // pleine : elle ne produit plus
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(x, y, r - 1, 0, TAU);
      ctx.stroke();
    }
  }
  text(String(Math.floor(isle.troops)), x, y, 5.2 * (1 + glows[i] * 0.25), '#FFFFFF');
}

function drawFleet(f: Fleet, now: number) {
  const [a, b] = [sim.isles[f.from], sim.isles[f.to]];
  const [x0, y0] = place(a);
  const [x1, y1] = place(b);
  const k = f.t / f.length;
  const [x, y] = [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
  const shade = ctx.globalAlpha;
  const tight = Math.min(1, Math.min(f.t, f.length - f.t) / 25); // l'essaim sort d'un point et se resserre à l'arrivée
  for (const s of swarm.get(f) ?? []) {
    glow(GLOWS[f.owner], x + s.x * tight + Math.sin(now / 160 + s.k) * 0.6, y + s.y * tight + Math.cos(now / 190 + s.k) * 0.6, 1.7, shade);
  }
  ctx.globalAlpha = shade;
  text(String(f.troops), x, y - 4.6, 3.8, COLORS[f.owner]);
}

/** Temps restant, et part de chaque camp. */
function drawBoard() {
  const { W, H } = view;
  const [, a, b] = sim.power();
  const [, n, m] = sim.count();
  const left = Math.ceil((DURATION - sim.tick) / 60);
  const wide = Math.min(260, W * 0.56);
  const y = turned ? 24 : Math.max(96, H / 2 - (HEIGHT / 2) * scale - 34);
  const x = W / 2 - wide / 2;
  ctx.globalAlpha = 1;
  ctx.fillStyle = ICE;
  ctx.fillRect(x, y, wide, 8);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x, y, (wide * a) / (a + b || 1), 8);
  text(String(n), x - 18, y + 4, 19, GOLD);
  text(String(m), x + wide + 18, y + 4, 19, ICE);
  text(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W / 2, y - 12, 15, left <= 20 ? '#FF8A8A' : '#F3E4EE');
}

run({
  id: 'korona',
  title: 'KORONA',
  help: ['Glisse d’une île à l’autre pour', 'envoyer la moitié de tes lucioles.'],
  labels: ['Niveau battu', 'Niveaux'],
  tip: '',
  danger: ICE,
  keys: ['ArrowDown'],
  start, tick, draw, resize, verdict,
  score: () => (played && sim.winner === 1 ? Math.max(level, bestOf('korona')) : 0),
});

// Accès à la partie en cours pour les tests dans le navigateur (absent de la version publiée).
if (import.meta.env.DEV) Object.assign(window, { jeu: { get sim() { return sim; }, place: (i: number) => { const [x, y] = place(sim.isles[i]); return [view.W / 2 + x * scale, middle + y * scale]; }, bot, distance, get niveau() { return level; } } });
