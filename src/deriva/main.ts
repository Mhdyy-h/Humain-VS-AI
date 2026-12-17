// DERIVA : affichage et réactions. Les règles du jeu sont toutes dans sim.ts.
import { musicStep, sfxTier } from '../shared/audio.ts';
import {
  announce, burst, clamp01, ctx, down, drawFx, end, finger, fx, glow, glowSprite, input, newSeed, onTitle,
  playIcon, popup, rand, run, scored, shakeCamera, TAU, text, upright, view,
} from '../shared/shell.ts';
import { autopilot, DURATION, POINTS, PUDDLE, Sim, type SimEvent, TIERS } from './sim.ts';
import { drive, sfx, theme } from './sound.ts';

const U = 5; // unités de dessin par mètre
const LIME = '#E6FF4A';
const CYAN = '#3DE8FF';
const PINK = '#FF3D9A';
// Au doigt seulement : la voiture suit un peu la route et freine seule avant les virages. Un conducteur
// simulé (réflexes lents, doigt qui tremble) passe ainsi de 95 chocs par partie à une dizaine.
const HELP = 0.6; // part du volant tenue par l'aide ; le doigt à fond reste plus fort
const CALM = 0.72; // vitesse au-delà de laquelle l'aide freine, moins dans les virages
const TIER_NAMES = ['', 'Averse : gare aux flaques !', 'Virages serrés !', 'Nuit noire !'];

let sim: Sim;
let prev = { x: 0, y: 0, hx: 0, hy: 1 }; // pas précédent, pour rester fluide à 144 Hz
let steer = 0;
let gas = 1;
let skids: { x1: number; y1: number; x2: number; y2: number; age: number }[] = [];
let wheels: [number, number][] | null = null; // traces du pas précédent
let camera = { x: 0, y: 0 };
let angle = 0; // au doigt, la caméra tourne : la route monte toujours à l'écran
let grab: { x: number; y: number } | null = null; // où le doigt s'est posé
let robot: ((s: Sim) => [number, number]) | null = null; // tests seulement
let shown = 0; // score déjà signalé à la page

function start() {
  sim = new Sim(newSeed());
  prev = { x: sim.x, y: sim.y, hx: 0, hy: 1 };
  skids = [];
  wheels = null;
  grab = null;
  shown = 0;
  camera = { x: sim.x * U, y: -(sim.y + 12) * U };
  angle = 0;
}

const reach = () => Math.min(80, view.W * 0.2); // course du doigt, du milieu au volant à fond

/** Corrige le geste du joueur au téléphone. */
function assist([turn, pedal]: [number, number]): [number, number] {
  const { road, at, speed } = sim;
  const far = Math.min(POINTS - 1, at + 7);
  const bend = 1 - (road.tx[far] * road.tx[at] + road.ty[far] * road.ty[at]);
  const brake = speed > CALM - bend * 0.35 ? -0.6 : 1;
  return [turn + autopilot(sim)[0] * HELP, Math.min(pedal, brake)];
}

/** Clavier : flèches. Doigt ou souris : on pose, puis on glisse ; vers le bas, on freine. */
function controls(): [number, number] {
  const key = (...codes: string[]) => codes.some((c) => down.has(c));
  const keys = Number(key('ArrowRight', 'KeyD')) - Number(key('ArrowLeft', 'KeyA', 'KeyQ'));
  const brake = key('ArrowDown', 'KeyS', 'Space');
  if (![...down].some((d) => typeof d === 'number')) {
    grab = null;
    return [keys, brake ? -1 : 1];
  }
  grab ??= { x: input.x, y: input.y };
  const far = reach();
  // L'origine suit le doigt quand il va trop loin : repartir dans l'autre sens répond tout de suite.
  grab.x = Math.max(input.x - far, Math.min(input.x + far, grab.x));
  grab.y = Math.max(input.y - far * 1.4, Math.min(input.y, grab.y));
  const pull = (input.y - grab.y) / far;
  return [(input.x - grab.x) / far, pull < 0.35 ? 1 : 1 - (pull - 0.35) * 2];
}

function tick(live: boolean) {
  prev = { x: sim.x, y: sim.y, hx: sim.hx, hy: sim.hy };
  [steer, gas] = robot?.(sim) ?? (live ? (finger ? assist(controls()) : controls()) : autopilot(sim));
  const events = sim.step(steer, gas);
  if (live && sim.tick % 8 === 0) musicStep(sim.tick / 8 + 1, sim.tier, theme);
  for (const e of events) react(e, live);

  const left = DURATION - sim.tick;
  if (live && left > 0 && left <= 300 && left % 60 === 0) sfx.beep(false);

  if (sim.drifting || sim.wet) {
    const now: [number, number][] = [-0.75, 0.75].map((w) => [
      (sim.x - sim.hx * 1.3 + sim.hy * w) * U, -(sim.y - sim.hy * 1.3 - sim.hx * w) * U,
    ]);
    if (wheels) now.forEach(([x, y], i) => skids.push({ x1: wheels![i][0], y1: wheels![i][1], x2: x, y2: y, age: 0 }));
    wheels = now;
    if (sim.tick % 3 === 0) burst(...now[sim.tick % 2], 1, sim.wet ? GLOW.water : GLOW.smoke, 16);
  } else wheels = null;
  if (sim.turbo > 0) burst((sim.x - sim.hx * 2.2) * U, -(sim.y - sim.hy * 2.2) * U, 2, GLOW.lime, 26);

  if (live && sim.score > shown) {
    const gain = sim.score - shown;
    shown = sim.score;
    const bump = fx.bump;
    scored(gain);
    if (gain < 5) fx.bump = bump; // la distance monte sans arrêt : seuls les dérapages font battre le score
  }
  if (!live && sim.tick > 1500) start();
}

function react(e: SimEvent, live: boolean) {
  const [x, y] = [sim.x * U, -sim.y * U];
  switch (e.type) {
    case 'bank':
      burst(x, y, 14, GLOW.lime, 60);
      if (!live) break;
      popup(`+${e.points}`, x, y - 12, LIME);
      sfx.bank(sim.chain, e.turbo);
      if (e.turbo) fx.zoom = 1;
      if (sim.chain === 4 || sim.chain === 10) announce(`Série x${sim.combo} !`);
      break;
    case 'hit': {
      burst(x + Math.sign(sim.side) * sim.hy * U, y + Math.sign(sim.side) * sim.hx * U, 6 + e.force * 60, GLOW.spark, 80);
      if (!live) break;
      fx.shake = Math.min(0.8, 0.15 + e.force * 3);
      sfx.hit(e.force);
      if (e.lost >= 5) popup('Perdu !', x, y - 12, '#FF6B7D');
      if (e.force > 0.1) navigator.vibrate?.(30);
      break;
    }
    case 'splash':
      burst(x, y, 12, GLOW.water, 55);
      if (live) sfx.splash();
      break;
    case 'tier':
      if (!live) break;
      announce(TIER_NAMES[sim.tier]);
      sfxTier();
      break;
    case 'end':
      if (!live) break;
      sfx.beep(true);
      end(false); // pas une défaite : le temps est écoulé, on compare au record
  }
}

// --- Dessin ---

const GLOW = {
  lime: glowSprite(LIME), cyan: glowSprite(CYAN), pink: glowSprite(PINK), spark: glowSprite('#FFB454'),
  water: glowSprite('#8FE9FF'), smoke: glowSprite('#B9B3D9'), white: glowSprite('#FFF6D8'),
};
const BODY = new Path2D('M-4.3 10C-5.4 4-5.2-5-3.7-9.5Q0-12.500 3.700-9.500C5.200-5 5.400 4 4.300 10Q0 11.800-4.300 10Z');
const CABIN = new Path2D('M-3.300-3.500Q0-6.200 3.300-3.500L2.900 4.500Q0 6-2.900 4.500Z');
const rain = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), v: rand(0.8, 1.5) }));

/** Hasard fixe par case de la ville : les immeubles ne bougent pas. */
function hash(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

const ROOFS = ['#1B1236', '#221640', '#171034', '#28184A'];
const LIGHTS = [CYAN, PINK, '#FFB454', '#9A7BFF'];

function drawCity(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number) {
  const B = 17 * U;
  for (let i = Math.floor(x0 / B) - 1; i <= x1 / B; i++) {
    for (let j = Math.floor(y0 / B) - 1; j <= y1 / B; j++) {
      const [h, k] = [hash(i, j), hash(j + 91, i - 37)];
      const [x, y, w, d] = [i * B + 5, j * B + 5, B * (0.62 + h * 0.25), B * (0.62 + k * 0.25)];
      const lift = 0.04 + h * 0.14; // le toit s'écarte du centre de l'image : impression de hauteur
      const [ox, oy] = [(x + w / 2 - cx) * lift, (y + d / 2 - cy) * lift];
      ctx.fillStyle = '#0B0719';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w + ox, y + oy);
      ctx.lineTo(x + w + ox, y + d + oy);
      ctx.lineTo(x + ox, y + d + oy);
      ctx.lineTo(x, y + d);
      ctx.fill();
      ctx.fillRect(x, y, w, d);
      ctx.fillStyle = ROOFS[Math.floor(k * 4)];
      ctx.fillRect(x + ox, y + oy, w, d);
      ctx.strokeStyle = LIGHTS[Math.floor(h * 4)];
      ctx.globalAlpha = 0.16 + k * 0.3;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + ox + 3, y + oy + 3, w - 6, d - 6);
      if (k > 0.6) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = LIGHTS[Math.floor(k * 40) % 4];
        ctx.fillRect(x + ox + w * 0.3, y + oy + d * 0.4, w * 0.4, 3);
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawRoad(first: number, last: number) {
  const { road } = sim;
  const edge = (side: number) => {
    const p: [number, number][] = [];
    for (let i = first; i <= last; i++) {
      p.push([(road.x[i] + side * road.half[i] * road.ty[i]) * U, -(road.y[i] - side * road.half[i] * road.tx[i]) * U]);
    }
    return p;
  };
  const [l, r] = [edge(-1), edge(1)];
  const line = (p: [number, number][]) => {
    ctx.beginPath();
    p.forEach(([x, y], i) => { // courbe par les milieux : pas d'angles visibles
      const [nx, ny] = p[i + 1] ?? [x, y];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    });
  };
  ctx.lineJoin = ctx.lineCap = 'round';
  line([...l, ...r.slice().reverse()]);
  ctx.closePath();
  ctx.strokeStyle = '#06040F'; // trottoir : la route s'ouvre un passage entre les immeubles
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.fillStyle = '#1C1830';
  ctx.fill();

  ctx.strokeStyle = '#5B4F8C';
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = first; i < last; i++) {
    if (i % 3 === 2) continue;
    ctx.moveTo(road.x[i] * U, -road.y[i] * U);
    ctx.lineTo(road.x[i + 1] * U, -road.y[i + 1] * U);
  }
  ctx.stroke();

  for (let i = first; i <= last; i++) {
    if (road.puddle[i] > 50) continue;
    const [x, y] = [(road.x[i] + road.puddle[i] * road.ty[i]) * U, -(road.y[i] - road.puddle[i] * road.tx[i]) * U];
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#12456B';
    ctx.beginPath();
    ctx.arc(x, y, PUDDLE * U, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#8FE9FF';
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(x, y, PUDDLE * U * (0.2 + ((sim.tick / 50 + i) % 1) * 0.7), 0, TAU); // gouttes
    ctx.stroke();
  }

  // Traces de pneus
  ctx.strokeStyle = '#05030B';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'butt';
  for (const s of skids) {
    ctx.globalAlpha = 0.7 * clamp01(2 - s.age / 2);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }

  // Murs de néon, et flèches avant les virages
  ctx.globalCompositeOperation = 'lighter';
  for (const [p, color] of [[l, CYAN], [r, PINK]] as const) {
    ctx.strokeStyle = color;
    for (const [w, a] of [[11, 0.13], [5, 0.3], [1.8, 1]]) {
      ctx.globalAlpha = a;
      ctx.lineWidth = w;
      line(p);
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = LIME;
  ctx.lineWidth = 2.6;
  for (let i = first; i < last - 5; i++) {
    const bend = road.tx[i + 1] * road.ty[i] - road.ty[i + 1] * road.tx[i]; // positif : à droite
    if (Math.abs(bend) < 0.16 || i % 2) continue;
    const s = Math.sign(bend);
    const r0 = road.half[i] - 1.6;
    const x = (road.x[i] - s * r0 * road.ty[i]) * U;
    const y = -(road.y[i] + s * r0 * road.tx[i]) * U;
    ctx.globalAlpha = 0.35 + 0.5 * Math.max(0, Math.sin(sim.tick / 6 - i));
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(road.ty[i] * s, road.tx[i] * s, -road.tx[i], road.ty[i], 0, 0);
    ctx.beginPath(); // chevron posé contre le mur extérieur, pointé vers l'intérieur du virage
    ctx.moveTo(-2, -6);
    ctx.lineTo(3, 0);
    ctx.lineTo(-2, 6);
    ctx.restore();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawCar(x: number, y: number, hx: number, hy: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(hy, hx, -hx, hy, 0, 0); // l'avant de la voiture regarde vers son cap
  const beam = ctx.createRadialGradient(0, -8, 0, 0, -8, 95);
  beam.addColorStop(0, '#FFF6D866');
  beam.addColorStop(1, '#FFF6D800');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-3, -9);
  ctx.lineTo(-30, -95);
  ctx.lineTo(30, -95);
  ctx.lineTo(3, -9);
  ctx.fill();
  glow(sim.turbo > 0 ? GLOW.lime : GLOW.pink, 0, 0, 19, sim.drifting || sim.turbo > 0 ? 0.9 : 0.5);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#05030B';
  for (const [wx, wy] of [[-4.8, -6], [4.8, -6], [-4.8, 6.5], [4.8, 6.5]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (wy < 0) ctx.rotate(sim.wheel * 0.5);
    ctx.fillRect(-1.1, -2.2, 2.2, 4.4);
    ctx.restore();
  }
  ctx.fillStyle = LIME;
  ctx.fill(BODY);
  ctx.fillStyle = '#A9C21B';
  ctx.fillRect(-3.8, 7, 7.6, 1.6);
  ctx.fillStyle = '#17122B';
  ctx.fill(CABIN);
  ctx.fillStyle = '#FFF6D8';
  ctx.fillRect(-3.7, -9.6, 1.8, 1.3);
  ctx.fillRect(1.9, -9.6, 1.8, 1.3);
  const braking = gas < 0;
  ctx.fillStyle = braking ? '#FF2D45' : '#A3162C';
  ctx.fillRect(-3.8, 9.2, 2.2, 1.3);
  ctx.fillRect(1.6, 9.2, 2.2, 1.3);
  if (braking) {
    glow(GLOW.pink, -2.7, 10, 6);
    glow(GLOW.pink, 2.7, 10, 6);
  }
  ctx.restore();
}

function draw(_now: number, dt: number, lag: number) {
  const { W, H } = view;
  const playing = document.body.dataset.mode === 'play';
  const mix = (a: number, b: number) => a + (b - a) * lag;
  const [x, y] = [mix(prev.x, sim.x) * U, -mix(prev.y, sim.y) * U];
  drive(clamp01(sim.speed / 0.85), sim.drifting ? clamp01(sim.pending / 6 + 0.3) : 0, sim.turbo > 0, playing && sim.alive);

  for (const s of skids) s.age += dt;
  skids = skids.filter((s) => s.age < 4).slice(-500);

  // La caméra regarde vers où l'on va, un peu plus haut que la voiture.
  const scale = Math.min(H / 78, W / (finger ? 50 : 44)) / U * (1 + fx.zoom * 0.04);
  if (finger) {
    const i = Math.min(POINTS - 1, sim.at + 5); // la route un peu plus loin : plus stable que la voiture, qui dérape
    angle += (Math.atan2(sim.road.tx[i], sim.road.ty[i]) - angle) * (1 - Math.exp(-dt * 3.5));
    const lead = (H * 0.2) / scale;
    camera = { x: x + Math.sin(angle) * lead, y: y - Math.cos(angle) * lead };
  } else {
    const ease = 1 - Math.exp(-dt * 4);
    const ahead = 24 * U;
    camera.x += (x + sim.vx * ahead - camera.x) * ease;
    camera.y += (y - sim.vy * ahead - H * 0.1 / scale - camera.y) * ease;
  }
  fx.tilt = -angle;

  ctx.fillStyle = '#080512';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(scale, scale);
  shakeCamera();
  ctx.rotate(-angle);
  ctx.translate(-camera.x, -camera.y);
  const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
  const [w, h] = [W / 2 / scale, H / 2 / scale];
  const [hw, hh] = [w * cos + h * sin, w * sin + h * cos]; // ce que l'écran penché couvre de la ville
  drawCity(camera.x - hw, camera.y - hh, camera.x + hw, camera.y + hh, camera.x, camera.y);
  const span = Math.ceil((hh * 2 + hw) / U / 2);
  drawRoad(Math.max(0, sim.at - 25), Math.min(POINTS - 1, sim.at + span));
  drawCar(x, y, mix(prev.hx, sim.hx), mix(prev.hy, sim.hy));
  drawFx();
  if (playing && sim.pending >= 1) {
    const size = 8 + Math.min(6, sim.pending / 12);
    upright(x, y, () => text(`${Math.floor(sim.pending)}${sim.combo > 1 ? ` x${sim.combo}` : ''}`, 21, -6, size, LIME));
  }
  if (onTitle()) upright(x, y, () => playIcon(0, -34, LIME));
  ctx.restore();

  // Pluie : elle forcit à chaque palier
  ctx.strokeStyle = '#BFD9FF';
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  for (const d of rain.slice(0, 25 + 21 * sim.tier)) {
    d.y += d.v * dt;
    if (d.y > 1) d.y -= 1.05;
    ctx.moveTo(d.x * W, d.y * H);
    ctx.lineTo(d.x * W - 3, d.y * H + 15 * d.v);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (!playing) { // voile sous les textes, sinon la route les rend illisibles
    const veil = ctx.createLinearGradient(0, 0, W / H >= 1.5 ? W : 0, W / H >= 1.5 ? 0 : H);
    for (const [at, a] of [[0, 'F2'], [0.18, 'B0'], [0.3, '00'], [0.7, '00'], [0.82, 'B0'], [1, 'F2']] as const) veil.addColorStop(at, '#080512' + a);
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, W, H);
  }
  if (!onTitle()) drawBoard(playing);
}

/** Score, temps restant et commande au doigt, à l'écran. */
function drawBoard(playing: boolean) {
  const { W, H } = view;
  const top = W / H >= 1.5 ? 44 : 92;
  const left = (DURATION - sim.tick) / 60;
  ctx.globalAlpha = 1;
  text(String(sim.score), W / 2, top, 40 * (1 + fx.bump * 0.15), '#FFFFFF');
  const bar = 150;
  ctx.fillStyle = '#FFFFFF30';
  ctx.fillRect(W / 2 - bar / 2, top + 28, bar, 5);
  ctx.fillStyle = left < 10 ? '#FF6B7D' : LIME;
  ctx.fillRect(W / 2 - bar / 2, top + 28, (bar * left * 60) / DURATION, 5);
  text(`${Math.ceil(left)} s`, W / 2, top + 48, 15, left < 10 ? '#FF6B7D' : '#D8D2F5');
  if (!playing || (!grab && !finger)) return;
  // Sans doigt posé, le volant attend en bas de l'écran pour montrer le geste.
  const base = grab ?? (W / H >= 1.5 ? { x: reach() + 34, y: H - reach() - 24 } : { x: W / 2, y: H - 110 });
  const knob = grab ? input : base;
  ctx.strokeStyle = '#FFFFFF';
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(base.x, base.y, reach(), 0, TAU);
  ctx.stroke();
  for (const side of [-1, 1]) { // flèches gauche et droite
    const tip = base.x + side * (reach() - 12);
    ctx.beginPath();
    ctx.moveTo(tip - side * 8, base.y - 9);
    ctx.lineTo(tip, base.y);
    ctx.lineTo(tip - side * 8, base.y + 9);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = knob.y - base.y > reach() * 0.35 ? '#FF6B7D' : LIME; // rouge quand le joueur freine
  ctx.beginPath();
  ctx.arc(knob.x, knob.y, 15, 0, TAU);
  ctx.fill();
}

run({
  id: 'deriva',
  title: 'DERIVA',
  help: ['Dérape sans toucher les murs.', 'Flèches, ou glisse le doigt.'],
  touch: 'Glisse à gauche ou à droite pour tourner.',
  tip: 'Tourne pour suivre la route !',
  danger: PINK,
  keys: ['ArrowDown', 'KeyS'],
  start, tick, draw,
  score: () => sim.score,
});

// Accès à la partie en cours pour les tests dans le navigateur (absent de la version publiée).
if (import.meta.env.DEV) Object.assign(window, { jeu: { get sim() { return sim; }, autopilot, TIERS, set robot(r: typeof robot) { robot = r; } } });
