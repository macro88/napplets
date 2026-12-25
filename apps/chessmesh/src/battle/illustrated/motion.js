// All choreography is sampled from the move clock. Seeking and skipping need no simulation.
const pi = Math.PI;
const clamp = (v) => Math.min(1, Math.max(0, v));
const phase = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const ease = (t, a, b) => smooth(phase(t, a, b));
const hump = (t, a, b) => {
  const v = phase(t, a, b);
  return 4 * v * (1 - v);
};
const pulse = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d));
const bone = '#fff9ce';
const tint = (piece) => (piece === piece.toUpperCase() ? '#ffb336' : '#63fff2');

export function travel(piece, t, distance = 1) {
  const kind = piece.toUpperCase(),
    p = smooth(clamp(t)),
    gait = hump(t, 0, 1);
  const steps = Math.max(2, Math.round(Math.min(distance, 8) * (kind === 'R' ? 1.25 : 2.4)));
  const step = steps * pi * p,
    stride = Math.sin(step),
    bounce = Math.abs(stride);
  const motion = { progress: p, lift: 0, stride: stride * gait };
  switch (kind) {
    case 'N': {
      // Squat, vault the blocking rank, absorb the landing.
      const soar = hump(t, 0.13, 0.86);
      motion.progress = ease(t, 0.08, 0.93);
      motion.lift = soar * 61;
      motion.stride = Math.sin(2 * pi * t) * gait;
      motion.lean = 0.21 * soar * (1 - 2 * t);
      motion.guard = Math.max(pulse(t, 0, 0.1, 0.14, 0.32), pulse(t, 0.73, 0.85, 0.89, 1));
      motion.wind = 0.75 * soar;
      break;
    }
    case 'R':
      motion.progress = p - (0.75 * Math.sin(step * 2)) / (2 * pi * steps);
      motion.lift = 6 * bounce;
      motion.lean = 0.065 * stride * gait;
      motion.guard = 0.34 * gait;
      break;
    case 'B':
      motion.stride *= 0.45;
      motion.lift = gait * (7 + 3 * Math.sin(4 * pi * p));
      motion.wind = 0.36 * gait;
      break;
    case 'Q':
      motion.progress = 0.35 * p + 0.65 * ease(t, 0.09, 0.91);
      motion.lift = 12 * gait;
      motion.lean = -0.095 * gait;
      motion.stride *= 0.25;
      break;
    case 'K':
      motion.progress = p - (0.47 * Math.sin(step * 2)) / (2 * pi * steps);
      motion.lift = 3 * bounce;
      motion.wind = 0.35 * gait;
      motion.lean = 0.035 * stride * gait;
      break;
    default:
      motion.lift = 5 * bounce;
      motion.lean = 0.085 * gait;
      motion.guard = 0.32 * gait;
  }
  return motion;
}

function line(c, points, width, col) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.lineWidth = width;
  c.strokeStyle = col;
  c.stroke();
}
function halo(c, x, y, r, col, a) {
  if (a <= 0 || r <= 0) return;
  c.save();
  c.globalAlpha *= a;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, bone);
  g.addColorStop(0.28, col);
  g.addColorStop(1, col + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
  c.restore();
}
function star(c, x, y, r, col) {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const k = i % 2 ? r * 0.25 : r;
    c.lineTo(x + Math.cos((i * pi) / 4) * k, y + Math.sin((i * pi) / 4) * k * 1.32);
  }
  c.closePath();
  c.fillStyle = col;
  c.fill();
}
function sparks(c, x, y, s, col, r = 1) {
  if (s <= 0 || s >= 1) return;
  c.save();
  c.globalAlpha *= 1 - s * s;
  halo(c, x, y, 26 * r, col, 1 - ease(s, 0.01, 0.47));
  const spread = 1 - (1 - s) ** 2;
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4 + 0.34,
      len = (16 + ((i * 13) % 36)) * r;
    const dx = Math.cos(a) * len,
      dy = Math.sin(a) * len;
    const X = x + dx * spread,
      Y = y + dy * spread + 28 * s * s * r;
    const trail = 0.35 * (1 - s);
    line(c, [X - dx * trail, Y - dy * trail, X, Y], (1 + (i % 3)) * r, i % 2 ? col : bone);
    if (i % 4 === 0) star(c, X, Y, (1 - s) * 5 * r, bone);
  }
  c.restore();
}
function ring(c, x, y, r, squash, col, width = 1.7) {
  c.beginPath();
  c.ellipse(x, y, r, r * squash, 0, 0, pi * 2);
  c.strokeStyle = col;
  c.lineWidth = width;
  c.stroke();
}
function seal(c, x, y, size, angle, col, flat = 1) {
  if (size < 0.05) return;
  c.save();
  c.translate(x, y);
  c.scale(size, size * flat);
  c.rotate(angle);
  ring(c, 0, 0, 28, 1, col, 3);
  ring(c, 0, 0, 23, 1, bone, 1);
  for (let i = 0; i < 6; i++) {
    line(c, [0, -21, 13, 0, 0, 21], 1.6, col);
    star(c, 0, -29, 3, bone);
    c.rotate(pi / 3);
  }
  c.restore();
}
function slash(c, x, y, s, col, flip = 1) {
  if (s <= 0 || s >= 1) return;
  c.save();
  c.globalAlpha *= 1 - s * s;
  c.translate(x, y);
  c.scale(1, flip);
  const end = -1.52 + 2.58 * ease(s, 0, 0.62);
  const start = -1.52 + 2.58 * ease(s, 0.29, 1);
  for (let k = 0; k < 2; k++) {
    c.beginPath();
    c.arc(-38, 0, 48, start, end);
    c.strokeStyle = k ? bone : col;
    c.lineWidth = k ? 2.1 : 6;
    c.stroke();
  }
  star(c, -38 + 48 * Math.cos(end), 48 * Math.sin(end), 6, bone);
  c.restore();
}
function bolt(c, x, y, X, Y, t, col) {
  const pts = [x, y];
  for (let i = 1; i < 8; i++)
    pts.push(x + ((X - x) * i) / 8, y + ((Y - y) * i) / 8 + Math.sin(i * 11 + t * 190) * 6);
  pts.push(X, Y);
  line(c, pts, 5, col);
  line(c, pts, 1.75, bone);
}
function dazed(c, x, y, t, fade) {
  if (!fade) return;
  c.save();
  c.globalAlpha *= fade;
  for (let k = 0; k < 3; k++) {
    const a = t * 36 + (k * 2 * pi) / 3;
    star(c, x + 19 * Math.sin(a), y + 6 * Math.cos(a), 4 + Math.cos(a) * 2, k === 1 ? bone : '#ffe342');
  }
  c.restore();
}
// World-space crystal socket, following the shoulder, wrist and torso in figures.js.
function crystal(x, y, { wind: w, attack: a, lean: l, guard: g, hurt: h, stride: s }) {
  const turn = 0.15 * a - 0.22 * h - 0.11 * w - 0.05 * s;
  const wrist = 0.04 + 1.17 * (a - w) + 0.18 * h + 0.05 * s;
  const hx = 25 + 11 * a - 10 * w + 4 * g - 7 * h - 3 * s + 51 * Math.sin(wrist);
  const hy = -16 - 6 * a - 21 * w - 5 * g + 11 * h + 3 * s - 51 * Math.cos(wrist);
  const base = -28 + 4 * g + 4 * h + 1.7 * Math.abs(s) + 3 * a;
  const cs = Math.cos(turn + l),
    sn = Math.sin(turn + l);
  return [x + hx * cs - hy * sn - base * Math.sin(l), y + hx * sn + hy * cs + base * Math.cos(l)];
}

// Defender gets the first beat. Physical pieces drive in, casters ward the tile.
// The answering strike and defeat are selected independently by both roles.
export function fight(ctx, attacker, defender, t, draw) {
  const A = attacker.toUpperCase(),
    D = defender.toUpperCase();
  const hot = tint(attacker),
    cold = tint(defender);
  const s = (a, b) => ease(t, a, b),
    w = (a, b, c, d) => pulse(t, a, b, c, d),
    h = (a, b) => hump(t, a, b);
  const ward = D === 'B' || D === 'Q',
    wall = D === 'R',
    little = D === 'P';
  const activeD = w(0.1, 0.215, 0.236, 0.36),
    recoil = w(0.22, 0.277, 0.29, 0.415);
  const bash = w(0.465, 0.563, 0.602, 0.745),
    hit = s(0.561, 0.611);
  const follow = s(0.765, 0.953);
  const advance = w(0.35, 0.49, 0.61, 0.78);
  const magic = A === 'B' || A === 'Q',
    shrink = A === 'B' && little;
  const weight = wall ? 0.52 : D === 'N' ? 0.84 : little ? 1.2 : 1;
  const height = little ? 76 : D === 'K' || D === 'Q' ? 105 : 95;
  const chest = -height * 0.55;

  let ax = -49 - (ward ? 3 : 10) * recoil,
    ay = 0;
  let dx = 31 + (ward ? 6 : 4) * recoil,
    dy = 0,
    dir = -1;
  const a = {
    guard: w(0.075, 0.192, 0.255, 0.343),
    hurt: 0.35 * recoil,
    lean: -0.095 * recoil,
    wind: w(0.32, 0.422, 0.461, 0.555),
    attack: bash,
  };
  const d = {
    guard: w(0.01, 0.061, 0.085, 0.157) + w(0.34, 0.428, 0.505, 0.57),
    wind: w(0.014, 0.096, 0.123, 0.212),
    attack: activeD,
    hurt: w(0.561, 0.606, 0.681, 0.77),
    scale: 1,
    alpha: 1,
  };

  if (ward) {
    d.guard = w(0.101, 0.193, 0.463, 0.567);
    d.attack = 0.55 * activeD;
    dy = -9 * h(0.049, 0.36);
  } else {
    dx -= (wall ? 24 : D === 'N' ? 13 : 9) * activeD;
    if (wall) {
      d.guard = activeD;
      d.attack = 0;
    }
    if (D === 'N') dy = -20 * h(0.099, 0.223);
    d.lean = -0.07 * activeD;
    d.attack *= 0.87;
    d.stride = 0.83 * Math.sin(pi * 2 * phase(t, 0.095, 0.354));
  }

  switch (A) {
    case 'P':
      // A low feint, then a lunging thrust underneath the guard.
      ax += 11 * w(0.326, 0.374, 0.39, 0.45) - 6 * w(0.394, 0.451, 0.455, 0.51) + 25 * bash;
      a.attack = Math.max(bash, 0.53 * w(0.331, 0.38, 0.387, 0.453));
      a.stride = bash;
      a.lean += 0.19 * bash;
      d.guard = Math.max(d.guard, w(0.352, 0.419, 0.451, 0.529));
      break;
    case 'B':
      ax += 8 * advance;
      ay = -8 * h(0.342, 0.697);
      a.lean -= 0.085 * advance;
      break;
    case 'N':
      ax -= 11 * w(0.304, 0.395, 0.411, 0.535);
      ax += 18 * s(0.415, 0.558);
      ay = -43 * h(0.39, 0.565) - 4 * h(0.58, 0.665);
      a.attack *= 0.84;
      a.lean += 0.12 * w(0.405, 0.51, 0.562, 0.658);
      a.stride = Math.sin(2 * pi * phase(t, 0.375, 0.657));
      a.guard = Math.max(a.guard, 0.42 * w(0.565, 0.593, 0.615, 0.687));
      break;
    case 'Q':
      ay = -22 * h(0.273, 0.735);
      ax += 13 * advance;
      a.wind = Math.max(a.wind, 0.92 * w(0.31, 0.399, 0.483, 0.567));
      break;
    case 'R':
      ax += 36 * s(0.403, 0.56);
      ay = -15 * h(0.413, 0.56);
      a.guard = Math.max(a.guard, w(0.392, 0.464, 0.565, 0.705));
      a.lean += 0.165 * bash;
      break;
    case 'K':
      ax += 17 * s(0.316, 0.528);
      a.stride = Math.sin(pi * 2 * phase(t, 0.317, 0.515));
      a.attack = 0.85 * bash;
      break;
  }

  ax *= 1 - follow;
  a.stride = (a.stride || 0) + Math.sin(2 * pi * follow);
  ay -= Math.abs(Math.sin(2 * pi * follow)) * 4;
  a.wind = Math.max(a.wind, 0.43 * w(0.697, 0.765, 0.787, 0.928));
  d.lean = (d.lean || 0) + 0.18 * w(0.565, 0.606, 0.651, 0.758);
  const push = weight * (A === 'R' ? 29 : A === 'N' ? 20 : A === 'P' ? 16 : 10);
  dx += push * s(0.562, 0.701);
  d.fall = s(0.614, 0.757);
  d.alpha = 1 - s(0.757, 0.843);

  if (shrink) {
    // A boastful spearman gets pocket-sized, turns tail and scurries off.
    d.scale = 1 - 0.675 * s(0.562, 0.664);
    dy -= 13 * h(0.56, 0.674);
    d.fall = 0;
    d.stride = Math.sin(6 * pi * phase(t, 0.716, 0.862));
    d.alpha = 1 - s(0.811, 0.882);
    dx += 39 * s(0.721, 0.88);
    if (t > 0.712) dir = 1;
  } else if (A === 'Q') {
    dy -= 36 * weight * h(0.566, 0.748);
    d.fall = s(0.683, 0.76);
    d.lean += 0.61 * h(0.59, 0.766);
  } else if (A === 'R') {
    dy -= weight * (34 * h(0.56, 0.716) + 8 * h(0.716, 0.797));
    d.fall = s(0.634, 0.739);
  } else if (A === 'B') {
    dy -= 12 * weight * h(0.563, 0.738);
    d.scale = 1 - 0.93 * s(0.657, 0.825);
    d.fall = 0.45 * s(0.615, 0.729);
  } else if (A === 'K') {
    // A royal decree. The loser bows, then tips too far.
    d.fall = 0.4 * s(0.558, 0.622) + 0.6 * s(0.701, 0.77);
    d.lean -= 0.24 * h(0.6, 0.725);
  } else {
    dy -= weight * (A === 'P' ? 24 : 12) * h(0.56, 0.716);
    if (D === 'B' && A === 'N') {
      d.fall = s(0.673, 0.765);
      d.lean += 0.118 * Math.sin(t * 92) * w(0.56, 0.59, 0.676, 0.714);
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (magic || A === 'K') {
    const power = w(0.292, 0.46, 0.58, 0.797);
    seal(ctx, dx, 2, 1.36 * power, t * 5, hot, 0.325);
    halo(ctx, dx, -13, 50, hot, 0.42 * power);
  }
  if (A === 'R' && t > 0.56 && t < 0.76) {
    ctx.save();
    ctx.globalAlpha *= 1 - s(0.56, 0.76);
    ring(ctx, -3, 0, 8 + 94 * s(0.56, 0.76), 0.31, bone, 3);
    ctx.restore();
  }
  if (ward || wall) {
    const size = w(0.106, 0.214, 0.517, 0.586);
    halo(ctx, dx - 23, chest, 34, cold, size * 0.44);
    if (ward) seal(ctx, dx - 21, chest, size, t * -5, cold);
  }
  if (d.alpha > 0) draw(defender, dx, dy, dir, d);
  draw(attacker, ax, ay, 1, a);
  if (ward && t > 0.141 && t < 0.248) {
    const end = dx - 25 - 54 * s(0.141, 0.22);
    bolt(ctx, dx - 25, chest, end, -49, t, cold);
  }
  if (D === 'N') slash(ctx, -25, -47, phase(t, 0.15, 0.296), cold, -1);
  sparks(ctx, -27, -47, phase(t, 0.212, 0.339), cold, 0.79);

  if (magic) {
    const charge = w(0.31, 0.463, 0.53, 0.614);
    const [X, Y] = crystal(ax, ay, a);
    halo(ctx, X, Y, 26, hot, charge * 0.8);
    star(ctx, X, Y, 9 * charge, bone);
    if (t > 0.502 && t < 0.633) {
      const v = s(0.502, 0.561);
      ctx.save();
      ctx.globalAlpha *= 1 - s(0.585, 0.633);
      bolt(ctx, X, Y, X + (dx - X) * v, Y + (chest - Y) * v, t, hot);
      ctx.restore();
    }
    if (shrink) dazed(ctx, dx, dy - height * d.scale - 11, t, w(0.595, 0.651, 0.709, 0.753));
    if (A === 'Q') {
      const v = w(0.55, 0.57, 0.703, 0.773);
      for (let k = 0; k < 3; k++) seal(ctx, dx, dy - 13 - 19 * k, v * 0.94, t * 8 + k, hot, 0.32);
    }
  } else if (A === 'N' || A === 'K') {
    slash(ctx, 26, chest, phase(t, 0.474, 0.651), hot);
    if (A === 'N' && D === 'B') dazed(ctx, dx, dy - height - 7, t, w(0.57, 0.611, 0.675, 0.706));
  } else if (A === 'P' && t > 0.47 && t < 0.592) {
    ctx.save();
    ctx.globalAlpha *= h(0.47, 0.592);
    line(ctx, [-23, -33, 4, -36, 29, -48], 2.3, bone);
    ctx.restore();
  }
  sparks(ctx, wall || ward ? 13 : 29, A === 'R' ? -29 : chest, phase(t, 0.554, 0.734), hot, 1.24);
  if (ward) sparks(ctx, 19, chest - 8, phase(t, 0.577, 0.71), cold, 0.8);
  if (shrink) sparks(ctx, dx, -10, phase(t, 0.827, 0.936), cold, 0.57);
  else sparks(ctx, dx, dy - 8, phase(t, 0.749, 0.915), cold, 0.64);
  ctx.restore();
}
