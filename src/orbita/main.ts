// ORBITA : affichage et réactions. Les règles du jeu sont toutes dans sim.ts.
import { musicStep, sfxComboLost, sfxTier } from '../shared/audio.ts';
import {
  announce, burst, clamp01, ctx, die, drawCombo, drawFx, end, fx, glow, glowSprite, input, newSeed, offscreen, onTitle,
  playIcon, popup, rand, rgb, run, scored, shakeCamera, spiky, stamp, TAU, text, view,
} from '../shared/shell.ts';
import { autopilot, BEAT, laneAt, type Obstacle, ORBITS, Sim, type SimEvent } from './sim.ts';
import { sfx, theme } from './sound.ts';

const FINISH = 300; // obstacles : la partie s'arrête là, pour l'humain comme pour l'IA

const U = 100; // unités de dessin pour un rayon de simulation de 1
const STAR = 34; // rayon de l'étoile
const COMET = '#3DF5FF';
const DANGER = '#FF3D9A';
const GOLD = '#FFD23F';
const ORBIT = '#7B5CFF';
const TIER_COLORS = [[255, 138, 61], [61, 255, 162], [77, 124, 255], [255, 244, 230]];
const TIER_NAMES = ['', 'Contre-sens !', 'Portes !', 'Pulsars !'];

let sim: Sim;
let trail: { a: number; r: number }[] = [];
let waves: { color: string; age: number }[] = [];
let starColor = [...TIER_COLORS[0]];

function start() {
  sim = new Sim(newSeed());
  trail = [];
  waves = [];
}

function tick(live: boolean) {
  const events = sim.step(live ? input.tap !== 0 : autopilot(sim));
  trail.push({ a: sim.angle, r: sim.radius });
  if (trail.length > 44) trail.shift();
  if (live && sim.tick % 8 === 0) musicStep(sim.tick / 8 + 1, sim.tier, theme);
  for (const e of events) react(e, live);
  if (!live && (!sim.alive || sim.passed > 60)) start();
}

function react(e: SimEvent, live: boolean) { // live est faux pour la démo de l'écran titre, muette et calme
  const [x, y] = polar(sim.angle, sim.radius);
  switch (e.type) {
    case 'jump':
      burst(x, y, 6, glowComet, 25);
      if (live) sfx.jump(sim.chain, sim.lane);
      break;
    case 'dust':
      burst(x, y, 16, glowGold, 60);
      if (live) sfx.dust();
      break;
    case 'pass':
      if (!live) break;
      scored(e.points);
      if (e.grazed) {
        popup(`Frôlé ! +${e.points}`, x * 0.78, y * 0.78);
        burst(x, y, 10, glowDanger, 50);
        fx.zoom = 1;
        sfx.graze();
      }
      if (sim.passed >= FINISH) {
        waves.push({ color: GOLD, age: 0 });
        burst(0, 0, 60, glowGold, 160);
        sfxTier();
        end(true);
      }
      break;
    case 'comboLost':
      if (live) sfxComboLost();
      break;
    case 'tier':
      waves.push({ color: rgb(TIER_COLORS[sim.tier]), age: 0 });
      if (!live) break;
      announce(TIER_NAMES[sim.tier]);
      sfxTier();
      break;
    case 'death':
      if (!live) break;
      burst(x, y, 60, glowComet, 130);
      burst(x, y, 25, glowDanger, 90);
      die();
  }
}

// --- Dessin ---

const polar = (a: number, r: number): [number, number] => [Math.cos(a) * r * U, Math.sin(a) * r * U];

const glowComet = glowSprite(COMET);
const glowDanger = glowSprite(DANGER);
const glowGold = glowSprite(GOLD);
const ROCKS = Array.from({ length: 5 }, () => spiky(7, 0.55, 0.28));
const SPARKLE = spiky(4, 0.3, 0);
const DART = new Path2D('M1.5 0L-.8 .85L-.35 0L-.8 -.85Z');

let sky: HTMLCanvasElement;

function resize() {
  const size = Math.ceil(Math.hypot(view.W, view.H));
  sky = offscreen(size, (g) => {
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, '#191450');
    grad.addColorStop(0.6, '#0B0E2A');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < size / 5; i++) {
      g.globalAlpha = rand(0.15, 0.8);
      g.fillStyle = i % 6 ? '#DAD4FF' : '#8FEFFF';
      g.beginPath();
      g.arc(rand(0, size), rand(0, size), rand(0.4, 1.4), 0, TAU);
      g.fill();
    }
  });
}
function draw(now: number, dt: number, lag: number) {
  for (const w of waves) w.age += dt * 1.4;
  waves = waves.filter((w) => w.age < 1);
  if (sim.alive && Math.random() < dt * 40) burst(...polar(sim.angle, sim.radius), 1, glowComet, 12);

  const t = sim.tick + lag; // instant affiché, entre deux pas
  const angle = sim.angle + (t - sim.tick) * sim.speed;
  const beat = (1 - (t % BEAT) / BEAT) ** 3; // 1 sur le temps, puis retombe

  ctx.translate(view.W / 2, view.H / 2);
  ctx.save();
  ctx.rotate(-angle * 0.03);
  ctx.globalAlpha = 1;
  ctx.drawImage(sky, -sky.width / 2, -sky.height / 2);
  ctx.restore();

  const s = (view.half / 108) * (1 + fx.zoom * 0.035);
  ctx.scale(s, s);
  shakeCamera();

  drawOrbits(beat);
  ctx.globalCompositeOperation = 'lighter';
  for (const w of waves) {
    ctx.globalAlpha = 1 - w.age;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 4 * (1 - w.age);
    ctx.beginPath();
    ctx.arc(0, 0, STAR + w.age * 110, 0, TAU);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  drawStar(now, dt, beat);

  for (const d of sim.dust) {
    if (d.state !== 'free') continue;
    const rel = (d.at - t) * sim.speed;
    const show = appear(rel, t);
    if (show <= 0) continue;
    const [x, y] = polar(angle + rel, ORBITS[d.lane]);
    glow(glowGold, x, y, 9, show * (0.5 + beat * 0.3));
    ctx.globalAlpha = show;
    stamp(SPARKLE, x, y, 4.2 * show * (1 + beat * 0.2), now / 600, GOLD);
  }
  // Les plus lointains d'abord : le danger immédiat reste au-dessus.
  for (let i = sim.obstacles.length - 1; i >= 0; i--) drawObstacle(sim.obstacles[i], t, angle, beat, now);

  if (sim.alive) drawComet(t, angle);

  drawFx();
}

/** Entrée progressive au loin, sortie derrière la comète. */
function appear(rel: number, t: number) {
  return rel > 0
    ? clamp01((4.6 - rel) / 0.35) * clamp01(t / 20)
    : clamp01(1 + (rel + 0.15) / 0.7);
}

function drawOrbits(beat: number) {
  ctx.strokeStyle = ORBIT;
  for (const r of ORBITS) {
    ctx.beginPath();
    ctx.arc(0, 0, r * U, 0, TAU);
    ctx.globalAlpha = 0.16 + beat * 0.12;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function drawStar(now: number, dt: number, beat: number) {
  const target = TIER_COLORS[sim.tier];
  starColor = starColor.map((c, i) => c + (target[i] - c) * Math.min(1, dt * 5));

  const halo = ctx.createRadialGradient(0, 0, STAR * 0.8, 0, 0, STAR * 1.9);
  halo.addColorStop(0, rgb(starColor, 0.55 + beat * 0.25));
  halo.addColorStop(1, rgb(starColor, 0));
  ctx.globalAlpha = 1;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, STAR * 1.9, 0, TAU);
  ctx.fill();

  // Couronne qui ondule
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * TAU;
    const wob = Math.sin(a * 7 + now / 500) + Math.sin(a * 11 - now / 370) + Math.sin(a * 4 + now / 900);
    const r = STAR + 1.5 + beat * 1.5 + wob * 0.8;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = rgb(starColor);
  ctx.fill();

  // Coeur sombre, comme une éclipse : le score doré y reste toujours lisible
  ctx.beginPath();
  ctx.arc(0, 0, STAR - 1.5, 0, TAU);
  ctx.fillStyle = '#0B0E2A';
  ctx.fill();

  if (onTitle()) return playIcon(0, 0, COMET);
  const digits = String(sim.score);
  text(digits, 0, -1, [34, 34, 34, 27, 20][Math.min(4, digits.length)] * (1 + fx.bump * 0.12), GOLD);

  drawCombo(sim.combo, sim.chain, [3, 8], GOLD);
}

function drawObstacle(o: Obstacle, t: number, angle: number, beat: number, now: number) {
  const rel = (o.at - t) * sim.speed * o.closing;
  const show = appear(rel, t);
  if (show <= 0) return;
  const a = angle + rel;
  const r = ORBITS[o.lane];
  const [x, y] = polar(a, r);

  if (o.kind === 'gate') {
    ctx.save();
    ctx.rotate(a);
    ctx.globalAlpha = show;
    // Un mur de l'étoile jusqu'au bord, ouvert seulement autour de l'orbite libre
    const open = ORBITS[1 - o.lane] * U;
    for (const [from, to] of [[STAR + 4, open - 11], [open + 11, 104]]) {
      if (to <= from) continue;
      ctx.globalAlpha = show * 0.3;
      ctx.fillStyle = DANGER;
      ctx.fillRect(from, -4, to - from, 8);
      ctx.globalAlpha = show;
      ctx.beginPath();
      const teeth = Math.max(1, Math.round((to - from) / 6));
      const w = (to - from) / teeth;
      for (let i = 0; i < teeth; i++) {
        ctx.moveTo(from + i * w, 0);
        ctx.lineTo(from + (i + 0.5) * w, -5);
        ctx.lineTo(from + (i + 1) * w, 0);
        ctx.lineTo(from + (i + 0.5) * w, 5);
      }
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (o.kind === 'counter') {
    // Traînée derrière la flèche : on voit qu'elle arrive en face
    ctx.strokeStyle = DANGER;
    ctx.lineWidth = 5;
    ctx.globalAlpha = show * 0.3;
    ctx.beginPath();
    ctx.arc(0, 0, r * U, a, a + 0.35);
    ctx.stroke();
    glow(glowDanger, x, y, 14, show * 0.6);
    ctx.globalAlpha = show;
    stamp(DART, x, y, 6.2 * show, a - Math.PI / 2, DANGER, '#FFC2DE');
    return;
  }

  if (o.kind === 'pulsar') {
    // Glisse d'une orbite à l'autre ; le contour vide montre où il sera ensuite
    const lane = laneAt(o, t);
    const other = laneAt(o, t - 6);
    const since = lane === other ? 1 : clamp01((t - flipTick(o, t)) / 6);
    const radius = ORBITS[other] + (ORBITS[lane] - ORBITS[other]) * since;
    const [px, py] = polar(a, radius);
    const next = laneAt(o, t + BEAT);
    if (next !== lane) {
      const [nx, ny] = polar(a, ORBITS[next]);
      ctx.globalAlpha = show * 0.8;
      ctx.strokeStyle = DANGER;
      ctx.lineWidth = 0.9;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(nx, ny, 6, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    glow(glowDanger, px, py, 16 + beat * 4, show * 0.8);
    ctx.globalAlpha = show;
    stamp(SPARKLE, px, py, 9.5 * show, now / 250, DANGER, '#FFFFFF');
    return;
  }

  glow(glowDanger, x, y, 13, show * 0.6);
  ctx.globalAlpha = show;
  stamp(ROCKS[(o.at / 16) % ROCKS.length], x, y, 7 * show, o.at + now / 900, '#A3145C', DANGER);
}

/** Dernier changement d'orbite du pulsar avant t (il bascule tous les temps, jusqu'à 24 pas de l'arrivée). */
function flipTick(o: Obstacle, t: number) {
  const lastFlip = o.at - 24;
  return Math.min(lastFlip, lastFlip + Math.floor((t - lastFlip) / BEAT) * BEAT);
}

function drawComet(t: number, angle: number) {
  // Suite du saut entre deux pas, pour rester fluide à 144 Hz
  const toward = sim.lane - sim.pos;
  const pos = sim.pos + Math.sign(toward) * Math.min(Math.abs(toward), (t - sim.tick) / 8);
  const r = ORBITS[0] + (ORBITS[1] - ORBITS[0]) * pos;
  const [x, y] = polar(angle, r);

  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = COMET;
  const pts = [...trail, { a: angle, r }];
  for (let i = 1; i < pts.length; i++) {
    const k = i / pts.length;
    ctx.globalAlpha = k * k * 0.75;
    ctx.lineWidth = 6.5 * k;
    ctx.beginPath();
    ctx.moveTo(...polar(pts[i - 1].a, pts[i - 1].r));
    ctx.lineTo(...polar(pts[i].a, pts[i].r));
    ctx.stroke();
  }
  glow(glowComet, x, y, 15);
  ctx.globalCompositeOperation = 'source-over';

  // Étirée dans le sens du saut
  const stretch = toward ? 1.4 : 1;
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#E8FEFF';
  ctx.beginPath();
  ctx.ellipse(x, y, 4 * stretch, 4 / stretch, angle, 0, TAU);
  ctx.fill();
}

run({
  id: 'orbita',
  title: 'ORBITA',
  help: ['Évite les pointes magenta, attrape l’or.', 'Espace, clic ou tap pour sauter.'],
  touch: 'Touche l’écran pour changer d’orbite.',
  tip: 'Saute juste avant la pointe !',
  danger: DANGER,
  start, tick, draw, resize,
  score: () => sim.score,
});

// Accès à la partie en cours pour les tests dans le navigateur (absent de la version publiée).
if (import.meta.env.DEV) Object.assign(window, { jeu: { get sim() { return sim; }, pilote: () => autopilot(sim) } });
