// PRISMA : affichage et réactions. Les règles du jeu sont toutes dans sim.ts.
import { musicStep, sfxTier } from '../shared/audio.ts';
import {
  announce, burst, clamp01, ctx, die, down, drawCombo, drawFx, end, finger, fx, glow, glowSprite, input, newSeed, offscreen, onTitle,
  playIcon, popup, rand, run, scored, shakeCamera, stamp, TAU, text, view,
} from '../shared/shell.ts';
import { autopilot, BEAT, type Beam, LIVES, REVEAL, Sim, type SimEvent, TURN } from './sim.ts';
import { sfx, theme } from './sound.ts';

const FINISH = 300; // rayons : la partie s'arrête là, pour l'humain comme pour l'IA

const HEX = 36; // du centre à un sommet
const FACE = HEX * Math.sqrt(3) / 2; // du centre à une face
const BAND = 7; // épaisseur des faces colorées
const FAR = 112; // d'où partent les rayons
const WHITE = '#FFF6FB';
const ACCENT = '#FF8FB1';
// Trois couleurs que même un daltonien sépare, et une forme chacune.
const COLORS = ['#FF4F64', '#FFD23F', '#35BDFF'];
const SHAPES = [
  new Path2D('M1 0A1 1 0 1 1-1 0A1 1 0 1 1 1 0Z'),
  new Path2D('M0-1.15L1.1 .8H-1.1Z'),
  new Path2D('M-.9-.9H.9V.9H-.9Z'),
];
const RAINBOW = ['#FF4F64', '#FF9F45', '#FFD23F', '#5CFFB0', '#35BDFF', '#9A7BFF'];
const TIER_NAMES = ['', 'Rayons doubles !', 'Caméléons !', 'Contretemps !'];

let sim: Sim;
let fans: { dir: number; color: string; age: number }[] = []; // lumière qui ressort du prisme
let waves: { color: string; age: number }[] = [];
let cracks: [number, number][][] = []; // dans le repère du prisme : elles tournent avec lui
let shards: { a: number; v: number; spin: number; color: string }[] = [];
let shardAge = 0;
let wobble = 0;
let grip = { x: 0, side: 0 }; // où le doigt s'est posé, et le côté où l'on a tourné ; 0 : geste terminé
let queue: number[] = []; // rotations encore à faire
let pressed = [0, 0]; // éclat des boutons gauche et droit

function start() {
  sim = new Sim(newSeed());
  fans = [];
  waves = [];
  cracks = [];
  shards = [];
  queue = [];
  grip.side = 0;
}

/** Toucher à gauche ou à droite tourne tout de suite. Glisser tourne dans le sens du geste, d'où qu'il parte. */
function controls() {
  if (input.tap) {
    queue.push(input.tap);
    grip = { x: input.x, side: input.key ? 0 : input.tap };
  } else if (grip.side && ![...down].some((d) => typeof d === 'number')) grip.side = 0;
  const slid = input.x - grip.x;
  if (grip.side && Math.abs(slid) > 26) {
    // Parti du mauvais côté : on annule la première rotation, puis on tourne dans le bon sens.
    if (Math.sign(slid) !== grip.side) queue.push(-grip.side, -grip.side);
    grip.side = 0;
  }
  const side = queue.shift() ?? 0;
  if (side) pressed[side < 0 ? 0 : 1] = 1;
  return side;
}

function tick(live: boolean) {
  const events = sim.step(live ? controls() : autopilot(sim));
  if (live && sim.tick % 8 === 0) musicStep(sim.tick / 8 + 1, sim.tier, theme);
  for (const e of events) react(e, live);
  for (const b of sim.beams) {
    if (b.from === b.color || b.at - sim.tick !== REVEAL) continue;
    burst(...beamAt(b, sim.tick), 8, GLOWS[b.color], 40);
    if (live) sfx.reveal();
  }
  if (!live && (!sim.alive || sim.passed > 60)) start();
  if (live && sim.alive && sim.passed >= FINISH) {
    waves.push({ color: WHITE, age: 0 });
    burst(0, 0, 60, GLOWS[1], 160);
    sfxTier();
    end(true);
  }
}

function react(e: SimEvent, live: boolean) { // live est faux pour la démo de l'écran titre, muette et calme
  switch (e.type) {
    case 'turn':
      if (live) sfx.turn();
      break;
    case 'caught': {
      const { beam } = e;
      const [x, y] = polar(beam.dir, FACE + BAND);
      fans.push({ dir: beam.dir, color: COLORS[beam.color], age: 0 });
      burst(x, y, e.just ? 22 : 10, GLOWS[beam.color], e.just ? 80 : 45);
      if (!live) break;
      scored(e.points);
      sfx.caught(beam.color, sim.tick, e.just);
      if (e.just) {
        popup(`Pile ! +${e.points}`, x * 1.55, y * 1.55);
        fx.zoom = 1;
      }
      break;
    }
    case 'missed': {
      const [x, y] = polar(e.beam.dir, FACE + BAND);
      burst(x, y, 24, glowWhite, 90);
      crack(e.beam.dir);
      if (!live) break;
      wobble = 1;
      fx.shake = 0.7;
      fx.flash = 0.5;
      if (sim.cracks >= LIVES) break;
      sfx.crack();
      navigator.vibrate?.(30);
      announce(sim.cracks === LIVES - 1 ? 'Dernière chance !' : 'Fissure ! Encore 2 vies');
      break;
    }
    case 'tier':
      waves.push({ color: ACCENT, age: 0 });
      if (!live) break;
      announce(TIER_NAMES[sim.tier]);
      sfxTier();
      break;
    case 'death':
      shardAge = 0;
      shards = Array.from({ length: 18 }, (_, i) => ({
        a: (i / 18) * TAU + rand(-0.15, 0.15), v: rand(50, 130), spin: rand(-6, 6), color: i % 3 ? COLORS[i % 6 >> 1] : WHITE,
      }));
      if (live) die();
  }
}

/** Fissure en zigzag, de la face touchée jusqu'au-delà du centre. */
function crack(dir: number) {
  const a = ((dir - 1.5) * TAU) / 6 - (sim.rot6 * TAU) / 36;
  const side = [Math.cos(a), Math.sin(a)];
  const line: [number, number][] = [];
  for (let i = 0; i <= 7; i++) {
    const r = FACE * (1 - i * 0.2);
    const j = i ? rand(-5, 5) : 0;
    line.push([side[0] * r - side[1] * j, side[1] * r + side[0] * j]);
  }
  cracks.push(line);
}

// --- Dessin ---

const angleOf = (dir: number) => ((dir - 1.5) * TAU) / 6;
const polar = (dir: number, r: number): [number, number] => [Math.cos(angleOf(dir)) * r, Math.sin(angleOf(dir)) * r];
const GLOWS = COLORS.map(glowSprite);
const glowWhite = glowSprite(WHITE);

function distance(b: Beam, t: number) {
  return FACE + BAND + ((b.at - t) / b.lead) * (FAR - FACE - BAND);
}
const beamAt = (b: Beam, t: number) => polar(b.dir, distance(b, t));

let sky: HTMLCanvasElement;

function resize() {
  const size = Math.ceil(Math.hypot(view.W, view.H));
  sky = offscreen(size, (g) => {
    const c = size / 2;
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, '#3A1650');
    grad.addColorStop(0.55, '#150B24');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 22; i++) { // rais de lumière
      const a = rand(0, TAU);
      const w = rand(0.02, 0.09);
      const ray = g.createRadialGradient(c, c, 0, c, c, c);
      ray.addColorStop(0, '#FF8FB11C');
      ray.addColorStop(1, '#FF8FB100');
      g.fillStyle = ray;
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, c, a - w, a + w);
      g.fill();
    }
    for (let i = 0; i < size / 7; i++) { // poussière de cristal
      g.save();
      g.globalAlpha = rand(0.1, 0.6);
      g.translate(rand(0, size), rand(0, size));
      g.rotate(rand(0, TAU));
      g.fillStyle = i % 5 ? '#E9D8FF' : RAINBOW[i % 6];
      const s = rand(0.6, 1.8);
      g.fillRect(-s, -s / 2, s * 2, s);
      g.restore();
    }
  });
}

function draw(now: number, dt: number, lag: number) {
  for (const f of fans) f.age += dt * 1.8;
  for (const w of waves) w.age += dt * 1.4;
  fans = fans.filter((f) => f.age < 1);
  waves = waves.filter((w) => w.age < 1);
  wobble = Math.max(0, wobble - dt * 3);
  shardAge += dt;

  const t = sim.tick + lag;
  const beat = (1 - (t % BEAT) / BEAT) ** 3; // 1 sur le temps, puis retombe

  ctx.translate(view.W / 2, view.H / 2);
  ctx.save();
  ctx.rotate(now / 30000);
  ctx.drawImage(sky, -sky.width / 2, -sky.height / 2);
  ctx.restore();

  const s = (view.half / 108) * (1 + fx.zoom * 0.03);
  ctx.scale(s, s);
  shakeCamera();

  ctx.globalCompositeOperation = 'lighter';
  for (const f of fans) drawFan(f);
  for (const w of waves) {
    ctx.globalAlpha = 1 - w.age;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 4 * (1 - w.age);
    ctx.beginPath();
    ctx.arc(0, 0, HEX + w.age * 110, 0, TAU);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  drawZone(t, beat);
  for (let i = sim.beams.length - 1; i >= 0; i--) drawBeam(sim.beams[i], t, now);
  if (sim.alive) drawPrism(lag, beat, now);
  else drawShards();
  drawFx();
  if (finger && document.body.dataset.mode === 'play') drawButtons(dt);
}

/** Au doigt : deux boutons montrent où toucher, et dans quel sens le cristal tourne. */
function drawButtons(dt: number) {
  const { W, H } = view;
  const wide = W / H >= 1.5; // téléphone couché : sous les pouces, sur les côtés
  const r = Math.min(46, W * 0.12);
  ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
  for (const side of [-1, 1]) {
    const i = side < 0 ? 0 : 1;
    pressed[i] = Math.max(0, pressed[i] - dt * 5);
    ctx.save();
    ctx.translate(W / 2 + side * (wide ? W / 2 - r - 34 : W * 0.29), wide ? H * 0.62 : H - r - Math.max(48, H * 0.08));
    ctx.scale(side * (1 - pressed[i] * 0.08), 1 - pressed[i] * 0.08);
    ctx.globalAlpha = 0.16 + pressed[i] * 0.5;
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = ctx.fillStyle = WHITE;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath(); // flèche qui tourne vers la droite ; le miroir donne la gauche
    ctx.arc(0, r * 0.12, r * 0.42, Math.PI * 1.02, Math.PI * 1.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.16, r * 0.02);
    ctx.lineTo(r * 0.62, r * 0.02);
    ctx.lineTo(r * 0.42, r * 0.36);
    ctx.fill();
    ctx.restore();
  }
}

/** Anneau « Pile ! » : tourner quand le rayon y entre double les points. */
function drawZone(t: number, beat: number) {
  const next = sim.beams.find((b) => b.at > t);
  if (!next) return;
  const width = (13 / next.lead) * (FAR - FACE - BAND);
  ctx.globalAlpha = 0.1 + beat * 0.06;
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let d = 0; d < 6; d++) {
    const a = angleOf(d + 0.5);
    const r = (FACE + BAND + width / 2) / Math.cos(TAU / 12);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawBeam(b: Beam, t: number, now: number) {
  if (b.state !== 'flying' || b.at - t > b.lead) return;
  const show = clamp01((b.lead - (b.at - t)) / 12) * clamp01(sim.tick / 20);
  const hidden = b.from !== b.color && b.at - t > REVEAL; // caméléon encore masqué
  const color = hidden ? b.from : b.color;
  const r = distance(b, t);
  const [x, y] = polar(b.dir, r);
  const [fx0, fy0] = polar(b.dir, FAR + 30);

  const ray = ctx.createLinearGradient(x, y, fx0, fy0);
  ray.addColorStop(0, COLORS[color]);
  ray.addColorStop(1, COLORS[color] + '00');
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = ray;
  ctx.lineCap = 'round';
  for (const [w, a] of [[9, 0.18], [3.5, 0.55]]) {
    ctx.globalAlpha = show * a;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(fx0, fy0);
    ctx.stroke();
  }
  glow(GLOWS[color], x, y, 17, show);
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'butt';
  ctx.globalAlpha = show;
  stamp(SHAPES[color], x, y, 6, 0, COLORS[color], WHITE);
  if (hidden) {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.lineDashOffset = now / 60;
    ctx.beginPath();
    ctx.arc(x, y, 10.5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Le rayon reçu traverse le prisme et ressort en arc-en-ciel. */
function drawFan(f: { dir: number; color: string; age: number }) {
  const a = angleOf(f.dir);
  const k = (1 - f.age) ** 2;
  ctx.strokeStyle = f.color;
  ctx.globalAlpha = k * 0.6;
  ctx.lineWidth = 7 * k;
  ctx.beginPath();
  ctx.moveTo(Math.cos(a) * 400, Math.sin(a) * 400); // part de hors de l'écran
  ctx.lineTo(0, 0);
  ctx.stroke();
  const reach = 60 + 130 * Math.min(1, f.age * 3);
  RAINBOW.forEach((c, i) => {
    const out = a + Math.PI + (i - 2.5) * 0.085;
    ctx.globalAlpha = k * 0.5;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, reach, out - 0.05, out + 0.05);
    ctx.fill();
  });
}

function hexagon(r: number) {
  ctx.beginPath();
  for (let d = 0; d < 6; d++) ctx.lineTo(Math.cos(angleOf(d + 0.5)) * r, Math.sin(angleOf(d + 0.5)) * r);
  ctx.closePath();
}

function drawPrism(lag: number, beat: number, now: number) {
  const left = sim.rot * TURN - sim.rot6; // suite du mouvement entre deux pas
  const rot = sim.rot6 + Math.sign(left) * Math.min(Math.abs(left), lag);

  glow(glowWhite, 0, 0, 74 + beat * 6, 0.16 + beat * 0.08);
  ctx.save();
  ctx.rotate((rot * TAU) / 36 + Math.sin(now / 20) * wobble * 0.05);

  ctx.globalAlpha = 1;
  hexagon(HEX);
  const glass = ctx.createLinearGradient(-HEX, -HEX, HEX, HEX);
  glass.addColorStop(0, '#4A2A6B');
  glass.addColorStop(0.5, '#1B0E30');
  glass.addColorStop(1, '#35204F');
  ctx.fillStyle = glass;
  ctx.fill();

  // Facettes
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 0.6;
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  for (let d = 0; d < 6; d++) {
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angleOf(d + 0.5)) * HEX, Math.sin(angleOf(d + 0.5)) * HEX);
  }
  ctx.stroke();

  // Faces colorées
  const outer = (FACE + BAND) / Math.cos(TAU / 12);
  for (let d = 0; d < 6; d++) {
    const c = d % 3;
    const [a, b] = [angleOf(d - 0.5) + 0.03, angleOf(d + 0.5) - 0.03];
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLORS[c];
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * HEX, Math.sin(a) * HEX);
    ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
    ctx.lineTo(Math.cos(b) * outer, Math.sin(b) * outer);
    ctx.lineTo(Math.cos(b) * HEX, Math.sin(b) * HEX);
    ctx.fill();
    const [x, y] = polar(d, FACE + BAND / 2);
    stamp(SHAPES[c], x, y, 2.3, -(rot * TAU) / 36, '#150B24');
  }

  ctx.strokeStyle = WHITE;
  ctx.lineJoin = 'round';
  for (const line of cracks) {
    for (const [w, alpha] of [[2.6, 0.3], [0.9, 1]]) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const [x, y] of line) ctx.lineTo(x, y);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (onTitle()) return playIcon(0, 0, ACCENT);
  ctx.globalAlpha = 1;
  const digits = String(sim.score);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#1B0E30CC';
  const size = [30, 30, 30, 24, 18][Math.min(4, digits.length)] * (1 + fx.bump * 0.12);
  ctx.font = `700 ${size}px Comfortaa, ui-rounded, 'Trebuchet MS', sans-serif`;
  ctx.textAlign = 'center';
  ctx.strokeText(digits, 0, -2 + size * 0.35);
  text(digits, 0, -2, size, WHITE);
  drawCombo(sim.combo, sim.chain, [8, 20], WHITE);
}

function drawShards() {
  for (const p of shards) {
    const r = HEX * 0.5 + p.v * shardAge;
    ctx.globalAlpha = clamp01(1.2 - shardAge);
    stamp(SHAPES[1], Math.cos(p.a) * r, Math.sin(p.a) * r, 7, p.spin * shardAge, p.color);
  }
}

run({
  id: 'prisma',
  title: 'PRISMA',
  help: ['Reçois chaque rayon sur sa couleur.', 'Flèches, ou tape à gauche / à droite.'],
  touch: 'Touche un bouton, ou glisse, pour tourner.',
  tip: 'Tourne vers la couleur du rayon !',
  danger: WHITE,
  start, tick, draw, resize,
  score: () => sim.score,
});

// Accès à la partie en cours pour les tests dans le navigateur (absent de la version publiée).
if (import.meta.env.DEV) Object.assign(window, { jeu: { get sim() { return sim; }, pilote: () => autopilot(sim) } });
