// All poses and particle paths can be sampled independently at any playback speed.
import { tip } from './models.js';
const { PI: pi, sin, cos, abs, max, min } = Math;
const clamp = (x) => max(0, min(1, x));
const unit = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (v) => v * v * (3 - 2 * v);
const ease = (v, a, b) => smooth(unit(v, a, b));
const arc = (v, a, b) => {
  const k = unit(v, a, b);
  return 4 * k * (1 - k);
};
const pulse = (v, a, b, c, d) => ease(v, a, b) * (1 - ease(v, c, d));
const ivory = '+#fff7cb',
  gold = '+#ffad27',
  ice = '+#2aefff';
const tint = (p) => (p === p.toUpperCase() ? gold : ice);
const right = pi / 2;

export function travel(piece, t, distance = 1) {
  const kind = piece.toUpperCase(),
    p = ease(t, 0, 1),
    gait = arc(t, 0, 1);
  const steps = max(2, Math.round(min(distance, 8) * (kind === 'R' ? 1.25 : 2.25)));
  const phi = pi * p * steps;
  const motion = { progress: p, lift: 0, stride: sin(phi) * gait, lean: 0, wind: 0, guard: 0 };
  switch (kind) {
    case 'N': {
      const leap = arc(t, 0.115, 0.865);
      motion.progress = ease(t, 0.07, 0.93);
      motion.lift = leap * 0.8;
      motion.stride = sin(2 * pi * t) * gait;
      motion.lean = 0.27 * leap * (2 * t - 1);
      motion.guard = pulse(t, 0, 0.085, 0.13, 0.23) + pulse(t, 0.76, 0.88, 0.91, 1);
      motion.wind = 0.68 * leap;
      break;
    }
    case 'R':
      motion.progress = p - (0.74 * sin(2 * phi)) / (2 * pi * steps);
      motion.lean = 0.08 * motion.stride;
      motion.guard = 0.39 * gait;
      motion.lift = 0.053 * abs(motion.stride);
      break;
    case 'Q':
      motion.progress = 0.3 * p + 0.7 * ease(t, 0.08, 0.92);
      motion.lift = 0.142 * gait;
      motion.stride *= 0.24;
      motion.lean = -0.094 * gait;
      break;
    case 'B':
      motion.lift = (0.081 + 0.032 * sin(4 * pi * p)) * gait;
      motion.stride *= 0.43;
      motion.wind = 0.28 * gait;
      break;
    case 'K':
      motion.progress = p - (0.42 * sin(2 * phi)) / (2 * pi * steps);
      motion.wind = 0.32 * gait;
      motion.lift = 0.03 * abs(motion.stride);
      motion.lean = 0.04 * motion.stride;
      break;
    default:
      motion.lean = 0.105 * gait;
      motion.guard = 0.38 * gait;
      motion.lift = 0.052 * abs(motion.stride);
  }
  return motion;
}

// Staff sockets and trails are calculated in the same frame as the rig.
function socket(piece, x, y, z, yaw, pose) {
  const [a, b, c] = tip(piece, pose),
    l = pose.lean || 0;
  const h = b * cos(l) - c * sin(l),
    d = b * sin(l) + c * cos(l);
  return [x + a * cos(yaw) + d * sin(yaw), y + h, z - a * sin(yaw) + d * cos(yaw)];
}
function sparks(g, x, y, z, p, col, scale = 1, n = 16) {
  if (p <= 0 || p >= 1) return;
  const s = (1 - p * p) * scale;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      sp = 0.16 + 0.049 * ((13 * i) % 9),
      rise = 0.18 + 0.065 * ((7 * i) % 9);
    const v = p * scale;
    const X = x + cos(a) * sp * v,
      Y = y + (rise - 0.63 * p) * v,
      Z = z + sin(a) * sp * v;
    if (Y < 0.02) continue;
    g.gem(
      X,
      Y,
      Z,
      0.033 * s,
      (0.058 + 0.021 * (i % 3)) * s,
      0.03 * s,
      i % 3 ? col : ivory,
      a + p * 5,
      a,
      3 * p + i,
    );
  }
}
function flare(g, x, y, z, k, col) {
  if (k < 0.001) return;
  g.gem(x, y, z, k, k * 2.9, k, col);
  g.gem(x, y, z, k * 2.4, k * 0.65, k, ivory);
  g.gem(x, y, z, k, k, k * 2.2, col);
}
function seal(g, x, y, z, d, angle, col, vertical = false) {
  if (d < 0.01) return;
  g.push(x, y, z, 0, 0, vertical ? pi / 2 : 0, d);
  g.ring(0, 0, 0, 1, 0.033, 1, col);
  g.ring(0, 0, 0, 0.77, 0.02, 0.77, ivory);
  for (let i = 0; i < 6; i++) {
    const a = angle + (i * pi) / 3;
    g.gem(0.42 * cos(a), 0, 0.42 * sin(a), 0.076, 0.066, 0.16, ivory, 0, -a, 0);
    g.rod(
      0.33 * cos(a),
      0,
      0.33 * sin(a),
      0.33 * cos(a + (pi * 2) / 3),
      0,
      0.33 * sin(a + (pi * 2) / 3),
      0.008,
      col,
    );
  }
  g.pop();
}
function bolt(g, [x, y, z], [X, Y, Z], t, k, col) {
  if (k < 0.001) return;
  let prev = [x, y, z];
  for (let i = 1; i <= 7; i++) {
    const u = i / 7,
      w = sin(pi * u) * k * 0.066;
    const next = [
      x + (X - x) * u,
      y + (Y - y) * u + w * cos(i * 17 + t * 163),
      z + (Z - z) * u + w * sin(i * 9 + t * 203),
    ];
    g.rod(...prev, ...next, 0.021 * k, i % 2 ? col : ivory);
    prev = next;
  }
}
function dizzy(g, x, y, z, t, k) {
  if (k < 0.001) return;
  for (let i = 0; i < 3; i++) {
    const a = t * 29 + (2 * pi * i) / 3;
    flare(g, x + 0.21 * cos(a), y + 0.037 * sin(a), z + 0.21 * sin(a), 0.041 * k, i === 1 ? ivory : gold);
  }
}
function slash(g, x, y, z, t, col) {
  if (t <= 0 || t >= 1) return;
  const head = 2.15 * t,
    tail = 2.15 * t * t * t;
  let prev;
  for (let i = 0; i <= 10; i++) {
    const f = i * 0.1,
      a = -1.13 + tail + (head - tail) * f;
    const pt = [x + 0.72 * cos(a), y - 0.7 * sin(a), z + 0.13 * sin(2 * a)];
    if (prev) g.rod(...prev, ...pt, (0.005 + 0.025 * f) * sin(pi * t), i === 10 ? ivory : col);
    prev = pt;
  }
}

export function fight(g, attacker, defender, t, draw) {
  const A = attacker.toUpperCase(),
    D = defender.toUpperCase();
  const hot = tint(attacker),
    cold = tint(defender);
  const s = (a, b) => ease(t, a, b),
    h = (a, b) => arc(t, a, b),
    p = (a, b) => unit(t, a, b),
    w = (...args) => pulse(t, ...args);
  const little = D === 'P',
    heavy = D === 'R',
    ward = D === 'Q' || D === 'B',
    magic = A === 'Q' || A === 'B';
  const shrink = little && A === 'B',
    shatter = A === 'N' && ward;
  const weight = heavy ? 0.5 : little ? 1.25 : D === 'N' ? 0.85 : 1;
  const chest = little ? 0.415 : D === 'K' || D === 'Q' ? 0.64 : 0.54;
  // Defence: the first blow belongs to the piece that is about to lose.
  const lunge = w(0.103, 0.211, 0.224, 0.34),
    recoil = w(0.203, 0.268, 0.291, 0.405);
  const strike = w(0.461, 0.556, 0.596, 0.731),
    advance = w(0.33, 0.506, 0.593, 0.76),
    end = s(0.764, 0.96);
  let ax = -0.52 - (ward ? 0.045 : 0.09) * recoil,
    ay = 0,
    az = 0.065 * recoil,
    ar = right - 0.21 * w(0.002, 0.094, 0.3, 0.401);
  let dx = 0.36 + (ward ? 0.075 : 0.025) * recoil,
    dy = 0,
    dz = -0.068 * lunge,
    dr = -right;
  const a = {
    guard: w(0.072, 0.188, 0.233, 0.344),
    hurt: 0.37 * recoil,
    wind: w(0.32, 0.416, 0.448, 0.55),
    lean: -0.104 * recoil,
    attack: strike,
    stride: 0,
    alpha: 1,
    scale: 1,
  };
  const d = {
    guard: w(0.002, 0.043, 0.056, 0.122) + w(0.334, 0.428, 0.49, 0.568),
    wind: w(0.015, 0.092, 0.107, 0.208),
    hurt: w(0.556, 0.596, 0.659, 0.75),
    attack: 0.92 * lunge,
    lean: 0.09 * lunge,
    stride: 0,
    scale: 1,
    alpha: 1,
  };
  if (ward) {
    d.guard = w(0.057, 0.142, 0.453, 0.555);
    d.attack = 0.37 * lunge;
    dy = 0.109 * h(0.039, 0.342);
    dr += 0.31 * w(0.03, 0.11, 0.455, 0.558);
  } else {
    dx -= (heavy ? 0.23 : D === 'N' ? 0.15 : 0.123) * lunge;
    if (heavy) {
      d.guard = lunge;
      d.attack = 0;
    }
    if (D === 'N') dy = 0.21 * h(0.089, 0.231);
    d.stride = 0.82 * sin(2 * pi * p(0.092, 0.344));
    dr += 0.15 * h(0.046, 0.38);
  }
  // The answer. Each attacker has its own rhythm, point of contact and finish.
  switch (A) {
    case 'B':
      ax += 0.042 * advance;
      ay = 0.092 * h(0.315, 0.69);
      az = -0.11 * advance + 0.065 * recoil;
      ar -= 0.075 * advance;
      a.lean -= 0.12 * advance;
      break;
    case 'Q':
      ax += 0.085 * advance;
      ay = 0.206 * h(0.28, 0.73);
      az -= 0.124 * advance;
      ar -= 0.143 * advance;
      a.wind = max(a.wind, w(0.308, 0.416, 0.469, 0.544));
      break;
    case 'N':
      // Vault the ward, cut down through it, land with shield drawn.
      ax += -0.127 * w(0.29, 0.383, 0.412, 0.499) + 0.159 * s(0.407, 0.56);
      ay = 0.383 * h(0.375, 0.561) + 0.038 * h(0.564, 0.615);
      az += 0.16 * h(0.36, 0.59);
      ar += -0.45 * w(0.25, 0.389, 0.427, 0.5) + 0.116 * w(0.42, 0.55, 0.6, 0.76);
      a.attack *= 0.91;
      a.lean += 0.131 * w(0.46, 0.552, 0.594, 0.649);
      a.stride = sin(2 * pi * p(0.359, 0.634));
      a.guard = max(a.guard, 0.58 * w(0.566, 0.61, 0.626, 0.732));
      break;
    case 'R':
      ax += 0.261 * s(0.416, 0.557);
      a.attack *= 0.75;
      ay = 0.119 * h(0.41, 0.559);
      a.lean += 0.151 * strike;
      a.guard = max(a.guard, w(0.387, 0.482, 0.605, 0.676));
      a.stride = 0.8 * strike;
      break;
    case 'P': {
      // A false start draws the shield high before a quick thrust underneath.
      const feint = w(0.311, 0.375, 0.386, 0.459);
      ax += 0.109 * feint - 0.063 * w(0.392, 0.426, 0.451, 0.514) + 0.18 * strike;
      az += 0.113 * feint + 0.035 * strike;
      a.attack = max(strike, 0.45 * feint);
      a.stride = strike;
      a.lean += 0.143 * strike;
      d.guard = max(d.guard, w(0.353, 0.405, 0.449, 0.505));
      break;
    }
    case 'K':
      ax += 0.129 * s(0.324, 0.537);
      ar += 0.028 * advance;
      a.stride = sin(2 * pi * p(0.317, 0.523));
      a.attack *= 0.87;
      break;
  }
  const step = sin(2 * pi * end);
  ax *= 1 - end;
  a.stride += step;
  ay += 0.039 * abs(step);
  a.wind = max(a.wind, 0.4 * w(0.713, 0.768, 0.788, 0.918));
  ar -= 0.23 * h(0.767, 0.946);
  const blow = s(0.552, 0.657);
  dx += weight * (A === 'R' ? 0.25 : A === 'N' ? 0.168 : 0.1) * blow;
  dz += 0.117 * blow;
  // Keep the defeat within the destination square. The final shrink hides the
  // mesh once its particles have scattered, even without translucent surfaces.
  let fall = s(0.613, 0.758);
  if (shrink) {
    // A tiny but very determined spearman runs toward the viewer and trips.
    const flee = s(0.693, 0.854);
    d.scale = 1 - 0.67 * s(0.558, 0.659);
    dy = 0.179 * h(0.552, 0.677) + 0.033 * abs(sin(6 * pi * flee));
    dr += 1.95 * s(0.685, 0.765);
    dz += 0.405 * flee;
    dx += 0.113 * flee;
    d.stride = sin(6 * pi * flee);
    d.lean = 0.21 * flee + 1.11 * s(0.811, 0.856);
    d.scale *= 1 - s(0.834, 0.902);
    d.alpha = 1 - s(0.851, 0.902);
    fall = 0;
  } else {
    if (A === 'Q') {
      dy = 0.36 * weight * h(0.559, 0.763);
      dr += 2 * pi * s(0.56, 0.755);
      fall = s(0.682, 0.786);
    } else if (A === 'R') {
      dy = weight * (0.357 * h(0.553, 0.703) + 0.096 * h(0.703, 0.773));
      fall = s(0.609, 0.739);
    } else if (A === 'B') {
      dy = 0.12 * weight * h(0.556, 0.733);
      d.scale = 1 - 0.66 * s(0.648, 0.793);
      dr += pi * 2 * s(0.598, 0.793);
      fall *= 0.2;
    } else if (A === 'K') {
      // The royal bow gradually becomes a faceplant.
      fall = 0;
      d.lean += 0.59 * s(0.55, 0.651) + 0.91 * s(0.702, 0.768);
    } else {
      dy = weight * (A === 'P' ? 0.2 : 0.123) * h(0.553, 0.702);
      if (shatter) {
        dr += 0.307 * sin(t * 107) * w(0.56, 0.602, 0.697, 0.738);
        fall = s(0.685, 0.775);
      }
    }
    d.lean -= 1.35 * fall;
    dr -= 0.62 * fall;
    d.scale *= 1 - s(0.748, 0.847);
    d.alpha = 1 - s(0.773, 0.847);
    dy += 0.136 * abs(sin(d.lean)) * d.scale;
  }
  if (d.scale > 0.002) draw(defender, dx, dy, dz, dr, d);
  draw(attacker, ax, ay, az, ar, a);
  if (ward) {
    const strength = w(0.066, 0.173, 0.48, 0.571);
    seal(g, dx - 0.29, chest + 0.04, dz, 0.816 * strength, t * -7, cold, true);
    bolt(
      g,
      [dx - 0.29, chest + 0.04, dz],
      [ax + 0.211, 0.57, az + 0.07],
      t,
      w(0.145, 0.203, 0.226, 0.276),
      cold,
    );
    sparks(g, 0.087, chest, 0.06, p(0.551, 0.737), cold, 0.77, 11);
  }
  if (D === 'N') slash(g, 0.359, 0.63, -0.06, p(0.141, 0.293), cold);
  sparks(g, -0.261, 0.539, 0.102, p(0.203, 0.353), cold, 0.76);
  if (magic) {
    const charge = w(0.309, 0.429, 0.545, 0.624);
    seal(g, dx, 0.023, dz, 0.932 * w(0.305, 0.486, 0.65, 0.784), 6 * t, hot);
    if (charge > 0.001) {
      const source = socket(attacker, ax, ay, az, ar, a);
      flare(g, ...source, 0.084 * charge, hot);
      bolt(g, source, [dx, dy + chest * d.scale, dz], t, w(0.491, 0.551, 0.58, 0.624), hot);
    }
    if (shrink) dizzy(g, dx, dy + 0.84 * d.scale + 0.072, dz, t, w(0.604, 0.659, 0.716, 0.768));
    if (A === 'Q') {
      const r = w(0.528, 0.574, 0.67, 0.766);
      if (r > 0.002)
        for (let i = 0; i < 3; i++)
          g.ring(
            dx,
            dy + 0.1 + i * 0.165,
            dz,
            0.84 * r,
            0.026 * r,
            0.84 * r,
            i === 1 ? ivory : hot,
            0.18 * sin(t * 24 + i),
          );
    }
  } else if (A === 'N' || A === 'K') {
    slash(g, ax, chest + 0.145, az + 0.221, p(0.466, 0.645), hot);
    if (shatter) dizzy(g, dx, dy + 1.218, dz, t, w(0.562, 0.607, 0.67, 0.719));
  } else if (A === 'R') {
    const r = p(0.55, 0.712);
    if (r > 0 && r < 1) g.ring(-0.064, 0.04, 0, 1.65 * r, 0.047 * (1 - r), 1.65 * r, hot);
  }
  sparks(g, dx - 0.145, chest, 0.083, p(0.55, 0.731), hot, 1.18, 20);
  sparks(g, dx, 0.142, dz, shrink ? p(0.839, 0.975) : p(0.764, 0.916), cold, 0.62, 11);
}
