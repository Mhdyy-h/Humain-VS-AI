// Ce que les jeux partagent : écran, boucle à 60 pas par seconde, entrées,
// records, bouton son, particules et secousses. Chaque jeu n'apporte que ses règles,
// son dessin et ses sons, et appelle run().
import { hush, musicStart, musicStop, setMuted, sfxDeath, unlock } from './audio.ts';
import aiRecords from './records.json' with { type: 'json' };
import { bestOf, load, save } from './store.ts';

export interface Game {
  id: keyof typeof aiRecords;
  title: string;
  help: [string, string]; // deux lignes de 40 signes au plus, pour tenir sur un téléphone
  touch?: string; // deuxième ligne sur un écran tactile, si `help` parle du clavier
  tip: string; // conseil affiché après une partie à 0 point
  danger: string; // couleur de l'éclair à la mort
  /** Nouvelle partie. `live` est faux pour la démo de l'écran titre. */
  start(live: boolean): void;
  /** Un pas de 1/60 s. */
  tick(live: boolean): void;
  /** `lag` : part du pas suivant déjà écoulée, entre 0 et 1, pour rester fluide à 144 Hz. */
  draw(now: number, dt: number, lag: number): void;
  score(): number;
  /** Touches propres au jeu, en plus des flèches et d'Espace : codes de KeyboardEvent. */
  keys?: string[];
  /** Phrase de fin, si les phrases communes (record, écart) ne conviennent pas. */
  verdict?(): string;
  /** Titres des deux nombres de l'écran titre, si « Ton record » et « Record de l'IA » ne conviennent pas. */
  labels?: [string, string];
  resize?(): void;
}

type Mode = 'title' | 'play' | 'dying' | 'over'; // dying : ralenti après le choc, les taps de panique sont ignorés

// --- Outils ---

export const TAU = Math.PI * 2;
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const newSeed = () => Math.floor(Math.random() * 2 ** 32);
export const rgb = (c: number[], a = 1) => `rgba(${c.map(Math.round).join()},${a})`;

// --- Page ---

document.body.insertAdjacentHTML('beforeend', `
  <canvas id="game" aria-hidden="true"></canvas>
  <header><h1></h1><p id="msg" role="status"></p></header>
  <footer>
    <dl>
      <div><dt>Ton record</dt><dd id="best"></dd></div>
      <div><dt>Record de l’IA</dt><dd id="ai"></dd></div>
    </dl>
    <button id="go" type="button">Jouer</button>
  </footer>
  <a id="home" class="icon" href="./" aria-label="Retour à l’arène">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
  </a>
  <button id="mute" class="icon" type="button" aria-pressed="false" aria-label="Couper le son">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10v4h4l5 4V6L8 10z"/><path class="on" d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/><path class="off" d="M17 10l4 4M21 10l-4 4"/>
    </svg>
  </button>`);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
export const ctx = canvas.getContext('2d')!;
const msg = $('msg');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Téléphone ou tablette : on joue au doigt. */
export const finger = matchMedia('(pointer: coarse)').matches;

export const view = { W: 0, H: 0, half: 0 };
let sharp = 2; // pixels par point, au plus

function resize() {
  const dpr = Math.min(sharp, devicePixelRatio || 1);
  view.W = innerWidth;
  view.H = innerHeight;
  canvas.width = view.W * dpr;
  canvas.height = view.H * dpr;
  // Même seuil que le @media de style.css : textes sur les côtés, ou 120 px en haut et en bas.
  const { W, H } = view;
  view.half = Math.max(40, W / H >= 1.5 ? H / 2 : Math.min(W / 2, H / 2 - 120));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.resize?.();
}

// --- État ---

let game: Game;
let mode: Mode = 'title';
let best = 0;
let endedAt = -Infinity;
let acc = 0;
let last = performance.now();
let paused = false;

/** tap : -1 à gauche, 1 à droite, remis à 0 après chaque pas. held : doigt ou touche maintenus.
 *  x, y : dernière position du doigt ou de la souris. key : touche du dernier appui, vide si c'était un doigt. */
export const input = { tap: 0, held: false, x: 0, y: 0, key: '' };
/** Effets en cours, de 1 à 0. tilt : rotation de la caméra, pour garder les textes droits. */
export const fx = { shake: 0, zoom: 0, flash: 0, bump: 0, tilt: 0 };

function setMode(m: Mode) {
  mode = m;
  document.body.dataset.mode = m;
}

function start() {
  particles = [];
  popups = [];
  acc = 0;
  input.tap = 0;
  msg.textContent = '';
  game.start(true);
  setMode('play');
  musicStart();
}

/** Doigts posés (nombres) et touches enfoncées (codes). */
export const down = new Set<number | string>();

function press(side: number, by: number | string) {
  unlock();
  down.add(by);
  if (paused) {
    paused = false; // ce premier appui ne fait que reprendre
    msg.textContent = '';
    return;
  }
  input.held = true;
  input.key = typeof by === 'string' ? by : '';
  if (mode === 'play') input.tap = side;
  else if (mode !== 'dying') start();
}

/** À appeler après chaque gain de points. */
export function scored(points: number) {
  fx.bump = 1;
  const score = game.score();
  if (best > 0 && score > best && score - points <= best) announce('Nouveau record !');
}

/** Défaite : choc, puis fin de partie. */
export function die() {
  fx.shake = fx.flash = 1;
  sfxDeath();
  navigator.vibrate?.(60);
  end(false);
}

/** Fin de partie. `finished` : arrivé au bout, comme l'IA. */
export function end(finished: boolean) {
  endedAt = performance.now();
  musicStop();
  const score = game.score();
  const gap = best - score;
  const record = score > best;
  const verdict = game.verdict?.() ?? (
    record && score > aiRecords[game.id] ? 'Tu bats l’IA !'
    : finished ? 'Parcours terminé !'
    : score === 0 ? game.tip
    : record ? 'Nouveau record !'
    : gap === 0 ? 'Record égalé !'
    : `À ${gap} point${gap > 1 ? 's' : ''} de ton record`);
  if (record) save(`${game.id}.best`, String((best = score)));
  mode = 'dying'; // sans setMode : l'habillage de la partie reste affiché pendant le ralenti
  setTimeout(() => {
    $('go').textContent = 'Rejouer';
    msg.textContent = verdict;
    $('best').textContent = String(best);
    setMode('over');
  }, 350);
}

let announceTimer = 0;
export function announce(text: string) {
  msg.textContent = text;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => mode === 'play' && (msg.textContent = ''), 2000);
}

export const onTitle = () => mode === 'title';

// --- Entrées ---

const KEYS: Record<string, number> = {
  Space: 1, ArrowUp: 1, ArrowRight: 1, KeyD: 1, ArrowLeft: -1, KeyA: -1, KeyQ: -1,
};

addEventListener('pointermove', (e) => {
  input.x = e.clientX;
  input.y = e.clientY;
});
addEventListener('pointerdown', (e) => {
  input.x = e.clientX;
  input.y = e.clientY;
  if (e.button === 0 && !(e.target as Element).closest('.icon')) press(e.clientX < view.W / 2 ? -1 : 1, e.pointerId);
});
addEventListener('keydown', (e) => {
  const side = KEYS[e.code] ?? (game.keys?.includes(e.code) ? 1 : 0);
  if (!side || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space' && (e.target as Element).closest?.('.icon')) return;
  e.preventDefault();
  if (!e.repeat) press(side, e.code);
});
const letGo = (by: number | string) => { input.held = down.delete(by) ? down.size > 0 : input.held; };
addEventListener('pointerup', (e) => {
  unlock(); // au doigt, les navigateurs n'autorisent le son qu'au relâchement
  letGo(e.pointerId);
});
addEventListener('pointercancel', (e) => letGo(e.pointerId));
addEventListener('keyup', (e) => letGo(e.code));
addEventListener('blur', () => {
  down.clear();
  input.held = false;
});
// Appel, message, changement d'onglet : la partie attend le prochain appui.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  hush();
  down.clear();
  input.held = false;
  if (mode !== 'play') return;
  paused = true;
  clearTimeout(announceTimer);
  msg.textContent = 'Pause : touche pour reprendre';
});
addEventListener('contextmenu', (e) => e.preventDefault()); // un appui long doit rester un appui
// Le clic souris est déjà traité par pointerdown ; detail === 0 veut dire Entrée ou lecteur d'écran.
$('go').addEventListener('click', (e) => {
  if (e.detail) return;
  press(1, 'go');
  letGo('go');
});

const mute = $('mute');
function applyMute(muted: boolean) {
  mute.setAttribute('aria-pressed', String(muted));
  setMuted(muted);
}
mute.addEventListener('click', () => {
  const muted = mute.getAttribute('aria-pressed') !== 'true';
  applyMute(muted);
  save('orbita.muted', muted ? '1' : ''); // réglage commun à tous les jeux
  mute.blur(); // sinon Espace couperait le son au lieu de jouer
});
applyMute(load('orbita.muted') === '1');

// --- Dessin ---

export function offscreen(size: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d')!);
  return c;
}

/** Halo préparé une fois : bien plus rapide que shadowBlur sur téléphone. */
export const glowSprite = (color: string) =>
  offscreen(64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, color);
    grad.addColorStop(0.3, color + '77');
    grad.addColorStop(1, color + '00');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });

export function glow(sprite: HTMLCanvasElement, x: number, y: number, r: number, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
}

export function spiky(points: number, inner: number, jitter: number) {
  const p = new Path2D();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : 1 - Math.random() * jitter;
    p.lineTo(Math.cos((i / points) * Math.PI) * r, Math.sin((i / points) * Math.PI) * r);
  }
  p.closePath();
  return p;
}

/** Dessine une forme de rayon 1 à l'endroit voulu. */
export function stamp(path: Path2D, x: number, y: number, size: number, rot: number, fill: string, stroke?: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(size, size);
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.3 / size;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  }
  ctx.restore();
}

export function text(s: string, x: number, y: number, size: number, color: string) {
  ctx.font = `700 ${size}px Comfortaa, ui-rounded, 'Trebuchet MS', sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y + size * 0.35);
}

/** Triangle « lecture » de l'écran titre. */
export function playIcon(x: number, y: number, color: string) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 12);
  ctx.lineTo(x + 13, y);
  ctx.lineTo(x - 8, y + 12);
  ctx.closePath();
  ctx.fill();
}

/** Combo et points restants avant le suivant. */
export function drawCombo(combo: number, chain: number, levels: [number, number], color: string) {
  const [from, to] = combo === 1 ? [0, levels[0]] : combo === 2 ? levels : [0, 0];
  const gap = Math.min(4, 36 / Math.max(1, to - from));
  if (combo > 1) text(`x${combo}`, 0, 19, 9, color);
  ctx.fillStyle = color;
  for (let i = from; i < to; i++) {
    ctx.beginPath();
    ctx.arc((i - (from + to - 1) / 2) * gap, combo === 1 ? 20 : 26, 1.1, 0, TAU);
    ctx.globalAlpha = i < chain ? 1 : 0.25;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Décalage de la secousse, à ajouter à la caméra. */
export function shakeCamera() {
  const kick = fx.shake * fx.shake * 7;
  ctx.translate(rand(-kick, kick), rand(-kick, kick));
}

// --- Particules et textes volants, dans le repère du jeu ---

interface Particle { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; sprite: HTMLCanvasElement }
let particles: Particle[] = [];
let popups: { text: string; x: number; y: number; age: number; color: string }[] = [];

export function burst(x: number, y: number, n: number, sprite: HTMLCanvasElement, speed: number) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    const v = speed * rand(0.2, 1);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rand(0.25, 0.8), size: rand(1.5, 4), sprite });
  }
}

export function popup(s: string, x: number, y: number, color = '#FFFFFF') {
  popups.push({ text: s, x, y, age: 0, color });
}

/** Dessine autour de (x, y) sans subir la rotation de la caméra. */
export function upright(x: number, y: number, paint: () => void) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-fx.tilt);
  paint();
  ctx.restore();
}

export function drawFx() {
  ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    const k = 1 - p.age / p.life;
    glow(p.sprite, p.x, p.y, p.size * (0.4 + k), k);
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const p of popups) {
    ctx.globalAlpha = clamp01((0.9 - p.age) * 3);
    upright(p.x, p.y, () => text(p.text, 0, -p.age * 10, 7.5 * Math.min(1, 0.5 + p.age * 5), p.color));
  }
  ctx.globalAlpha = 1;
}

// --- Boucle ---

let slow = 0; // images en retard, récemment

/** Un téléphone qui ne suit pas dessine deux fois moins de pixels, une fois pour toutes. */
function adapt(dt: number) {
  slow = dt > 0.022 && dt < 0.1 ? slow + 1 : Math.max(0, slow - 0.25);
  if (slow < 45 || sharp < 2) return;
  sharp = 1.4;
  resize();
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  adapt(dt);
  if (!paused && (mode === 'title' || mode === 'play')) {
    acc += dt * 60;
    while (acc >= 1 && (mode === 'title' || mode === 'play')) {
      acc--;
      game.tick(mode === 'play');
      input.tap = 0;
    }
  }

  const age = paused ? 0 : dt * (now - endedAt < 300 ? 0.15 : 1); // ralenti à la fin
  for (const p of particles) {
    p.age += age;
    p.x += p.vx * age;
    p.y += p.vy * age;
  }
  for (const p of popups) p.age += age;
  particles = particles.filter((p) => p.age < p.life);
  popups = popups.filter((p) => p.age < 0.9);
  if (calm) fx.shake = fx.zoom = fx.flash = 0;
  fx.shake = Math.max(0, fx.shake - dt * 2.2);
  fx.flash = Math.max(0, fx.flash - dt * 4);
  fx.zoom = Math.max(0, fx.zoom - dt * 4);
  fx.bump = Math.max(0, fx.bump - dt * 6);

  ctx.save();
  ctx.globalAlpha = 1;
  game.draw(now, age, mode === 'title' || mode === 'play' ? acc : 0);
  ctx.restore();
  if (fx.flash > 0) {
    ctx.globalAlpha = fx.flash * 0.45;
    ctx.fillStyle = game.danger;
    ctx.fillRect(0, 0, view.W, view.H);
    ctx.globalAlpha = 1;
  }
}

export function run(g: Game) {
  game = g;
  best = bestOf(g.id);
  document.querySelector('h1')!.textContent = g.title;
  msg.replaceChildren(g.help[0], document.createElement('br'), (finger && g.touch) || g.help[1]);
  $('best').textContent = String(best);
  $('ai').textContent = String(aiRecords[g.id]);
  g.labels?.forEach((label, i) => (document.querySelectorAll('dt')[i].textContent = label));
  document.body.dataset.game = g.id;
  setMode('title');
  g.start(false);
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
}
