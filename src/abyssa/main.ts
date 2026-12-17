// ABYSSA : affichage et réactions. Les règles du jeu sont toutes dans sim.ts.
import { musicStep, sfxTier } from '../shared/audio.ts';
import {
  announce, burst, clamp01, ctx, die, drawFx, end, fx, glowSprite, input, newSeed, offscreen, onTitle,
  playIcon, popup, rand, run, scored, shakeCamera, TAU, text, view,
} from '../shared/shell.ts';
import { CREATURES, paintBubbles } from './creatures.ts';
import { autopilot, COLS, ROWS, Sim, URCHIN, type Wave, WHALE } from './sim.ts';
import { sfx, theme } from './sound.ts';

const FINISH = 200; // bulles : la partie s'arrête là, pour l'humain comme pour l'IA

const CELL = 36;
const SURFACE = -2.62 * CELL;
const LAUNCH_Y = SURFACE + (ROWS + 0.72) * CELL;
const RISE = 10; // pas entre le lancer et l'arrivée
const WAVE = 16; // pas entre deux fusions : une croche, la chaîne tombe en rythme
const ACCENT = '#FFB37A';
const WHITE = '#F2F8FF';
const TIER_NAMES = ['', 'Gare aux oursins !', 'Les oursins arrivent !', 'Grands fonds !'];

const xOf = (c: number) => (c - (COLS - 1) / 2) * CELL;
const yOf = (r: number) => SURFACE + (r + 0.5) * CELL;

interface Bubble { level: number; x: number; y: number; pop: number; phase: number }
const bubble = (level: number, x: number, y: number): Bubble => ({ level, x, y, pop: 0, phase: rand(0, TAU) });

let sim: Sim;
let board: Bubble[][] = []; // même forme que sim.cols, en retard d'une animation
let leaving: (Bubble & { tx: number; ty: number; age: number })[] = []; // avalées par une fusion
let rings: { x: number; y: number; color: string; age: number }[] = [];
let waves: Wave[] = []; // encore à montrer
let wait = 0; // pas avant la prochaine étape de l'animation
let chain = 0;
let ticks = 0;
let score = 0; // celui qu'on voit : il monte avec les fusions
let biggest = 0; // plus grande créature de la partie
let col = 2; // colonne visée
let pending = -1; // coup demandé pendant que la dernière bulle se pose
let hand: Bubble; // la bulle à lancer
let next: Bubble;
let lastX = 0;
let nudge = 0; // refus : la colonne est pleine

function start() {
  sim = new Sim(newSeed());
  board = Array.from({ length: COLS }, () => []);
  leaving = [];
  rings = [];
  waves = [];
  wait = chain = ticks = score = 0;
  biggest = 4; // celles qui arrivent toutes seules au début
  pending = -1;
  hand = bubble(sim.queue[0], xOf(col), LAUNCH_Y + CELL);
  next = bubble(sim.queue[1], xOf(col), LAUNCH_Y + CELL * 1.5);
}

function tick(live: boolean) {
  ticks++;
  if (live && ticks % 8 === 0) musicStep(ticks / 8 + 1, sim.tier, theme);

  let want = -1;
  if (!live) {
    if (ticks % 45 === 0) want = autopilot(sim);
  } else if (input.tap) {
    if (!input.key) want = columnAt(input.x);
    else if (/^(Arrow(Left|Right)|Key[ADQ])$/.test(input.key)) col = Math.max(0, Math.min(COLS - 1, col + input.tap));
    else want = col;
  }

  if (wait > 0) {
    if (want >= 0 && !waves.length) pending = want;
    if (--wait > 0) return;
    if (waves.length) return show(waves.shift()!, live);
    if (!chain && live) sfx.settle();
    if (!sim.alive) return live ? die() : start();
    if (live && sim.drops >= FINISH) return finish();
    if (!live && sim.drops > 60) return start();
    want = want >= 0 ? want : pending;
  }
  pending = -1;
  if (want >= 0) launch(want, live);
}

function launch(c: number, live: boolean) {
  col = c;
  if (!sim.can(c)) {
    nudge = 1;
    if (live) sfx.full();
    return;
  }
  const tier = sim.tier;
  waves = sim.step(c);
  chain = 0;
  wait = RISE;
  hand.x = xOf(c);
  board[c].push(hand);
  hand = next;
  next = bubble(sim.queue[1], hand.x, LAUNCH_Y + CELL);
  if (!live) return;
  sfx.launch();
  if (sim.tier > tier) {
    announce(TIER_NAMES[sim.tier]);
    sfxTier();
  }
}

/** Montre une vague de fusions, puis laisse les bulles remonter. */
function show(wave: Wave, live: boolean) {
  chain++;
  wait = WAVE;
  const gone = new Set<Bubble>();
  let top = 0;
  for (const { into: [c, r], level, cells, points } of wave.merges) {
    const target = board[c][r];
    const [x, y] = [xOf(c), yOf(r)];
    for (const [a, b] of cells) {
      const eaten = board[a][b];
      if (eaten === target && level <= WHALE) continue;
      gone.add(eaten);
      leaving.push({ ...eaten, tx: x, ty: level > WHALE ? SURFACE - CELL * 4 : y, age: 0 });
    }
    target.level = Math.min(level, WHALE);
    target.pop = 1;
    top = Math.max(top, level);
    rings.push({ x, y, color: CREATURES[target.level].color, age: 0 });
    burst(x, y, 8 + level * 2, GLOWS[target.level], 40 + level * 5);
    if (live) popup(chain > 1 ? `+${points} x${chain}` : `+${points}`, x, y - CELL * 0.4, chain > 1 ? ACCENT : WHITE);
  }
  for (const [c, r] of wave.popped) {
    gone.add(board[c][r]);
    burst(xOf(c), yOf(r), 16, GLOWS[URCHIN], 70);
  }
  board = board.map((column) => column.filter((b) => !gone.has(b)));
  if (!live) return;
  score += wave.points;
  scored(wave.points);
  sfx.merge(top, chain);
  if (wave.popped.length) sfx.urchin();
  fx.zoom = Math.min(1, chain * 0.35);
  if (chain > 2) fx.shake = Math.min(0.8, chain * 0.15);
  if (chain > 2) announce(`Réaction en chaîne x${chain} !`);
  if (top <= biggest) return;
  biggest = top;
  announce(top > WHALE ? 'Deux baleines au large !' : `${CREATURES[top].name} !`);
  sfx.discover(top);
}

function finish() {
  for (const column of board) for (const b of column) burst(b.x, b.y, 8, GLOWS[b.level], 90);
  sfxTier();
  end(true);
}

// --- Dessin ---

const GLOWS = CREATURES.map((c) => glowSprite(c.color));
let sprites: HTMLCanvasElement[] = [];
let sea: HTMLCanvasElement;
let scale = 1;
let midY = 0;
const rays = Array.from({ length: 6 }, () => ({ x: rand(-0.1, 1.1), w: rand(0.04, 0.14), speed: rand(0.1, 0.3), phase: rand(0, TAU) }));
const motes = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.5, 2.2), v: rand(0.006, 0.03), phase: rand(0, TAU) }));

const columnAt = (x: number) => Math.max(0, Math.min(COLS - 1, Math.floor((x - view.W / 2) / scale / CELL + COLS / 2)));

function resize() {
  const { W, H } = view;
  // Écran étroit : 120 px de texte en haut et en bas. Écran large : le texte est sur les côtés.
  const cell = W / H >= 1.5 ? H / 7.3 : Math.min(W / 5.35, (H - 232) / 6.75);
  scale = cell / CELL;
  midY = H / 2;
  sprites = paintBubbles(Math.ceil(cell * 1.15 * Math.min(2, devicePixelRatio || 1)));
  sea = offscreen(512, (g) => {
    const depth = g.createLinearGradient(0, 0, 0, 512);
    depth.addColorStop(0, '#0D5C9C');
    depth.addColorStop(0.2, '#093F7A');
    depth.addColorStop(0.6, '#06265A');
    depth.addColorStop(1, '#020C26');
    g.fillStyle = depth;
    g.fillRect(0, 0, 512, 512);
  });
}

function drawBubble(level: number, x: number, y: number, size = 1, alpha = 1) {
  const d = CELL * 1.02 * size;
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprites[level], x - d / 2, y - d / 2, d, d);
}

function drawSea(now: number, dt: number) {
  const { W, H } = view;
  ctx.drawImage(sea, 0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  for (const r of rays) {
    const x = (r.x + Math.sin(now / 1000 * r.speed + r.phase) * 0.05) * W;
    const beam = ctx.createLinearGradient(0, 0, 0, H * 0.85);
    beam.addColorStop(0, '#9FE0FF1C');
    beam.addColorStop(1, '#9FE0FF00');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - r.w * W * 0.4, 0);
    ctx.lineTo(x + r.w * W * 0.4, 0);
    ctx.lineTo(x + r.w * W * 1.6 - W * 0.08, H);
    ctx.lineTo(x - r.w * W * 1.2 - W * 0.08, H);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = ctx.fillStyle = '#BFE6FF';
  ctx.lineWidth = 1;
  for (const m of motes) { // petites bulles qui montent
    m.y = m.y < -0.02 ? 1.02 : m.y - m.v * dt;
    ctx.globalAlpha = 0.16 + 0.2 * m.y;
    ctx.beginPath();
    ctx.arc((m.x + Math.sin(now / 1800 + m.phase) * 0.008) * W, m.y * H, m.r * 1.6, 0, TAU);
    if (m.r > 1.4) ctx.stroke();
    else ctx.fill();
  }
}

function draw(now: number, dt: number) {
  const ease = 1 - Math.exp(-dt * 20);
  nudge = Math.max(0, nudge - dt * 4);
  const playing = document.body.dataset.mode === 'play';
  if (playing && !wait && input.x !== lastX) col = columnAt((lastX = input.x)); // la visée suit la souris quand elle bouge

  drawSea(now, dt);
  ctx.save();
  ctx.translate(view.W / 2, midY);
  const s = scale * (1 + fx.zoom * 0.02);
  ctx.scale(s, s);
  shakeCamera();

  drawTank(now, playing);

  board.forEach((column, c) => column.forEach((b, r) => {
    b.x += (xOf(c) - b.x) * ease;
    b.y += (yOf(r) - b.y) * ease;
    b.pop = Math.max(0, b.pop - dt * 4);
    const sway = Math.sin(now / 700 + b.phase);
    drawBubble(b.level, b.x + sway * 0.5, b.y + Math.cos(now / 900 + b.phase) * 0.5, 0.97 + Math.sin(b.pop * Math.PI) * 0.22);
  }));

  for (const l of leaving) {
    l.age += dt * 5;
    l.x += (l.tx - l.x) * ease;
    l.y += (l.ty - l.y) * (l.level === WHALE ? ease * 0.15 : ease);
    drawBubble(l.level, l.x, l.y, 0.97, clamp01(l.level === WHALE ? 1.5 - l.age * 0.3 : 1 - l.age));
  }
  leaving = leaving.filter((l) => l.age < (l.level === WHALE ? 5 : 1));

  ctx.globalCompositeOperation = 'lighter';
  for (const r of rings) {
    r.age += dt * 2.2;
    ctx.globalAlpha = clamp01(1 - r.age);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3 * clamp01(1 - r.age);
    ctx.beginPath();
    ctx.arc(r.x, r.y, CELL * (0.45 + r.age * 0.9), 0, TAU);
    ctx.stroke();
  }
  rings = rings.filter((r) => r.age < 1);
  ctx.globalCompositeOperation = 'source-over';

  if (sim.alive) drawHand(now, ease);
  if (onTitle()) playIcon(0, LAUNCH_Y, ACCENT);
  else {
    ctx.globalAlpha = 1;
    text(String(score), 0, SURFACE - CELL * 0.42, 22 * (1 + fx.bump * 0.15), WHITE);
  }
  drawFx();
  ctx.restore();
  if (playing) drawFamily();
}

/** La surface de l'eau, les colonnes, et la lumière de celle qu'on vise. */
function drawTank(now: number, playing: boolean) {
  const half = (COLS / 2) * CELL;
  const full = board.reduce((sum, c) => sum + c.length, 0) / (COLS * ROWS);
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#02102E';
  ctx.beginPath();
  ctx.roundRect(-half - 3, SURFACE - 2, half * 2 + 6, ROWS * CELL + 5, [4, 4, 16, 16]);
  ctx.fill();

  if (playing && sim.alive) {
    const ok = sim.can(col);
    const beam = ctx.createLinearGradient(0, SURFACE, 0, LAUNCH_Y);
    beam.addColorStop(0, ok ? '#BFE6FF0A' : '#FF5A6E0A');
    beam.addColorStop(1, ok ? '#BFE6FF4D' : '#FF5A6E66');
    ctx.globalAlpha = 1;
    ctx.fillStyle = beam;
    ctx.fillRect(xOf(col) - CELL / 2, SURFACE, CELL, LAUNCH_Y - SURFACE - CELL * 0.5);
    const r = board[col].length;
    if (ok && !wait && r < ROWS) { // où elle va s'arrêter
      ctx.strokeStyle = ACCENT;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(xOf(col), yOf(r), CELL * 0.44, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Surface : elle rougit quand il ne reste presque plus de place.
  const alarm = full > 0.8 ? 0.5 + 0.5 * Math.sin(now / 160) : 0;
  for (const [w, a] of [[5, 0.2], [1.6, 0.9]]) {
    ctx.globalAlpha = a;
    ctx.strokeStyle = alarm > 0.5 ? '#FF5A6E' : '#BFE6FF';
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let x = -half - 3; x <= half + 3; x += 4) ctx.lineTo(x, SURFACE - 2 + Math.sin(x / 11 + now / 500) * 1.6);
    ctx.stroke();
  }
}

/** La bulle à lancer, et la suivante qui attend à côté. */
function drawHand(now: number, ease: number) {
  const side = col === COLS - 1 ? -1 : 1;
  const shiver = Math.sin(now / 18) * nudge * 3;
  hand.x += (xOf(col) - hand.x) * ease;
  hand.y += (LAUNCH_Y - hand.y) * ease;
  next.x += (xOf(col) + side * CELL * 0.82 - next.x) * ease;
  next.y += (LAUNCH_Y + CELL * 0.18 - next.y) * ease;
  if (onTitle()) return;
  drawBubble(next.level, next.x, next.y, 0.5, 0.85);
  drawBubble(hand.level, hand.x + shiver, hand.y + Math.sin(now / 400) * 1.2, 1.04);
}

/** Toute la famille, du plancton à la baleine : celles qu'on n'a pas encore faites restent dans l'ombre. */
function drawFamily() {
  const { W, H } = view;
  const wide = W / H >= 1.5;
  const step = wide ? Math.min(58, H / 11) : Math.min(44, W / 10.6);
  const d = step * 0.92;
  for (let i = 1; i <= WHALE; i++) {
    const along = (i - 5.5) * step;
    const x = wide ? W / 2 + CELL * scale * 3.5 : W / 2 + along;
    const y = wide ? H / 2 - along : H - 46;
    ctx.globalAlpha = i <= biggest ? 1 : 0.16;
    ctx.drawImage(sprites[i], x - d / 2, y - d / 2, d, d);
  }
  ctx.globalAlpha = 1;
}

run({
  id: 'abyssa',
  title: 'ABYSSA',
  help: ['Deux bulles pareilles fusionnent.', 'Touche une colonne pour lancer.'],
  tip: 'Lance chaque bulle sous sa jumelle !',
  danger: '#FF5A6E',
  start, tick, draw, resize,
  score: () => score,
});

// Accès à la partie en cours pour les tests dans le navigateur (absent de la version publiée).
if (import.meta.env.DEV) Object.assign(window, { jeu: { get sim() { return sim; }, pilote: () => autopilot(sim), get attend() { return wait > 0; } } });
