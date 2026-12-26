// The Sun Guard and the Drowned. All lengths are in tiles, with +Z forward.
// This rig also gives the effects pass an exact socket on the weapon.
function rig(piece, { stride: s = 0, wind: w = 0, attack: a = 0, guard: g = 0, hurt: h = 0 }) {
  const k = piece.toUpperCase(),
    pawn = k === 'P',
    caster = k === 'B' || k === 'Q',
    heavy = k === 'R';
  const size = pawn ? 0.795 : heavy ? 1.065 : k === 'K' ? 1.04 : 1;
  const root = 0.315 + 0.018 * Math.abs(s) - 0.031 * g - 0.035 * h - 0.035 * a;
  const pitch = 0.13 * a - 0.18 * h - 0.077 * w + 0.045 * g;
  const yaw = 0.24 * a - 0.18 * w - 0.19 * g + 0.092 * s;
  const hand = [
    -(heavy ? 0.285 : 0.249) + 0.06 * a - 0.028 * w,
    0.165 + 0.16 * w + 0.075 * g + 0.043 * a - 0.07 * h,
    0.177 - 0.214 * w + (pawn ? 0.228 : heavy ? 0.157 : 0.048) * a - 0.075 * s,
  ];
  const angle =
    (caster ? 0.035 : pawn ? 0.115 : 0.235) +
    (caster ? 1.334 : pawn ? 0.99 : 1.135) * a -
    (caster ? 0.64 : 1.3) * w +
    0.13 * h -
    0.08 * s;
  const length = caster ? 0.525 : heavy ? 0.39 : pawn ? 0.47 : 0.555;
  return { size, root, pitch, yaw, hand, angle, length };
}
export function tip(piece, pose = {}) {
  const {
    size,
    root,
    pitch,
    yaw,
    hand: [x, y, z],
    angle,
    length,
  } = rig(piece, pose);
  const v = y + Math.cos(angle) * length,
    b = z + Math.sin(angle) * length;
  const u = b * Math.cos(pitch) + v * Math.sin(pitch);
  return [
    (x * Math.cos(yaw) + u * Math.sin(yaw)) * size,
    (root + v * Math.cos(pitch) - b * Math.sin(pitch)) * size,
    (u * Math.cos(yaw) - x * Math.sin(yaw)) * size,
  ];
}

// Chessmesh · miniature court. Forward +Z, Y up. Use the shared rig for spell impacts.
export function model(g, piece, pose = {}) {
  const k = piece.toUpperCase(),
    sun = k === piece,
    P = k === 'P',
    R = k === 'R',
    Q = k === 'Q',
    K = k === 'K',
    B = k === 'B';
  const { stride: s = 0, attack: a = 0, guard: b = 0, wind: w = 0, hurt: h = 0 } = pose;
  const { size, root, pitch, yaw, hand, angle, length } = rig(piece, pose);
  const armor = sun ? '#fff3d2' : '#223e60',
    trim = sun ? '*#ffa92d' : '*#22dcdf',
    shadow = sun ? '#84452d' : '#090d22',
    cape = sun ? '#a71632' : '#0c2148',
    bright = sun ? '#fff9e1' : '#45759b',
    mask = '#0c0a18',
    eye = sun ? '+#fff2a4' : '+#67ffff',
    stone = sun ? '#b12033' : '#008d9e';
  const crest = sun ? armor : '#447598',
    tilt = (sun ? 1 : -1) * (pose.flip ? -1 : 1);
  const sides = [-1, 1];
  if (k === 'N') {
    const rear = 0.37 * w - 0.18 * a + 0.12 * b;
    g.push(0, 0.34 + 0.024 * Math.abs(s) + 0.16 * rear, 0, -rear - 0.04 * h, yaw);
    for (const side of sides)
      for (const front of sides) {
        const t = s * side * front,
          z = front * 0.185 + 0.04 * side;
        const z2 = z + 0.113 * t + (front === 1 ? 0.2 * rear : 0.05 * rear),
          y2 = -0.282 + 0.088 * Math.max(0, t) + rear * (front === 1 ? 0.26 : -0.34);
        g.rod(0.09 * side, 0, z, 0.1 * side, y2, z2, 0.058, armor);
        g.cyl(0.1 * side, y2 + 0.046, z2, 0.125, 0.047, 0.124, trim);
        g.box(0.1 * side, y2, z2 + 0.015, 0.124, 0.108, 0.154, mask);
      }
    g.ball(0, 0.032, -0.014, 0.369, 0.32, 0.702, armor);
    g.rod(0, 0.086, -0.267, 0, -0.165, -0.461, 0.075, cape);
    g.taper(0, 0.09, -0.1, 0.425, 0.237, 0.28, cape);
    g.cyl(0, -0.015, -0.1, 0.43, 0.047, 0.29, trim);
    g.push(0, 0.08, 0.143, 0.32 * a - 0.12 * w + 0.12 * b);
    g.ball(0, 0.18, -0.05, 0.38, 0.61, 0.38, armor, -0.33);
    for (let i = 0; i < 4; i++)
      g.cone(0, 0.15 + 0.098 * i, -0.244 + 0.021 * i, 0.195, 0.347, 0.203, sun ? cape : stone, -0.98);
    g.ball(0, 0.407, 0.041, 0.332, 0.29, 0.422, crest, 0.13);
    g.ball(0, 0.329, 0.206, 0.254, 0.224, 0.376, crest, 0.548);
    g.ball(0, 0.249, 0.333, 0.234, 0.164, 0.17, shadow);
    g.cyl(0, 0.299, 0.282, 0.27, 0.063, 0.216, trim, -0.935);
    for (const m of sides) {
      g.cone(0.095 * m, 0.568, -0.014, 0.128, 0.215, 0.175, crest, -0.26);
      g.ball(0.151 * m, 0.416, 0.112, 0.049, 0.089, 0.1, mask);
      g.ball(0.176 * m, 0.418, 0.115, 0.026, 0.038, 0.049, eye);
      g.rod(0.153 * m, 0.357, 0.048, 0.105 * m, 0.299, 0.286, 0.018, trim);
      g.rod(0.177 * m, 0.02, -0.055, 0.174 * m, 0.36, -0.125, 0.026, trim);
    }
    g.gem(0, 0.45, 0.229, 0.129, 0.154, 0.104, trim);
    g.pop();
    g.pop();
    return;
  }
  g.push(0, 0, 0, 0, 0, 0, size);
  for (const m of sides) {
    const z = 0.122 * m * s,
      x = m * (R ? 0.165 : 0.103),
      y = 0.062 + Math.max(0, -0.087 * m * s);
    g.rod(x, root, 0, x, y, z, R ? 0.094 : 0.064, shadow);
    g.box(x, y, z + 0.025, R ? 0.211 : 0.153, 0.124, R ? 0.275 : 0.19, armor);
    g.box(x, y - 0.04, z + 0.025, R ? 0.218 : 0.16, 0.053, R ? 0.278 : 0.2, shadow);
  }
  g.push(0, root, 0, pitch, yaw);
  if (R) {
    g.box(0, 0.047, 0, 0.51, 0.382, 0.432, armor);
    g.box(0, -0.117, 0, 0.568, 0.09, 0.477, shadow);
    for (const m of sides) {
      g.box(0, -0.044, 0.221 * m, 0.15, 0.163, 0.028, mask);
      g.cyl(0, 0.031, 0.221 * m, 0.15, 0.032, 0.15, mask, Math.PI / 2);
      g.box(0, 0.139, 0.222 * m, 0.42, 0.041, 0.03, trim);
    }
    g.box(0, 0.252, 0, 0.498, 0.108, 0.46, mask);
    for (const m of sides) g.box(m * 0.091, 0.25, 0.236, 0.097, 0.043, 0.03, eye);
    g.box(0, 0.351, 0, 0.66, 0.111, 0.562, crest);
    g.box(0, 0.302, 0, 0.678, 0.041, 0.577, trim);
    g.box(0, 0.411, 0, 0.372, 0.02, 0.271, mask);
    for (const m of sides) {
      for (const i of [-1, 0, 1]) g.box(i * 0.258, 0.475, m * 0.207, 0.147, 0.155, 0.146, crest);
      g.box(m * 0.255, 0.476, 0, 0.146, 0.155, 0.101, crest);
    }
  } else {
    if (!P) {
      g.taper(0, 0.034, -0.061, K ? 0.63 : 0.538, 0.466, 0.455, cape);
      g.cyl(0, -0.183, -0.061, K ? 0.632 : 0.546, 0.044, 0.47, trim);
      g.taper(0, 0.023, 0.018, 0.398, 0.418, 0.37, armor);
      g.cyl(0, -0.164, 0.017, 0.406, 0.047, 0.385, trim);
      g.gem(0, 0.119, 0.186, 0.098, 0.189, 0.078, stone);
    } else {
      g.ball(0, 0.069, 0, 0.4, 0.354, 0.35, armor);
      g.cyl(0, -0.008, 0, 0.403, 0.069, 0.341, cape);
    }
    const level = P ? 0.306 : 0.35;
    g.cyl(0, level - 0.107, 0, P ? 0.431 : 0.4, 0.092, 0.401, trim);
    g.ball(0, level + 0.041, 0, P ? 0.542 : 0.46, P ? 0.465 : 0.394, P ? 0.503 : 0.45, armor);
    g.ball(0, level, 0.085, P ? 0.514 : 0.437, 0.171, 0.382, mask);
    for (const m of sides) g.ball(0.085 * m, level, 0.271, 0.069, 0.036, 0.027, eye, 0, 0, 0.14 * m);
    g.cyl(0, level + 0.081, 0, P ? 0.588 : 0.473, 0.048, P ? 0.538 : 0.454, trim);
    if (P) {
      g.ball(0, level + 0.108, 0, 0.552, 0.398, 0.511, armor);
      g.ring(0, level - 0.13, 0, 0.515, 0.096, 0.49, cape);
    } else if (B) {
      g.push(0, 0.446, 0, 0.27 * tilt);
      g.ball(0, 0.132, 0, 0.447, 0.423, 0.37, crest);
      g.cone(0, 0.304, 0, 0.405, 0.361, 0.34, crest);
      for (const m of sides)
        g.rod(-0.122 * m, 0.12, 0.157 * m, 0.119 * m, 0.389, 0.073 * m, 0.041, mask);
      g.cyl(0, 0.02, 0, 0.465, 0.067, 0.414, trim);
      g.ball(0, 0.47, 0, 0.085, 0.083, 0.087, trim);
      g.pop();
    } else {
      g.ball(0, 0.501, 0, 0.494, 0.329, 0.469, cape);
      g.cyl(0, 0.485, 0, 0.548, 0.098, 0.512, trim);
      if (K) {
        g.push(0, 0.605, 0, 0.536 * tilt);
        g.box(0, 0.17, 0, 0.151, 0.43, 0.134, shadow);
        g.box(0, 0.214, 0, 0.488, 0.151, 0.134, shadow);
        g.box(0, 0.17, 0, 0.112, 0.39, 0.16, trim);
        g.box(0, 0.214, 0, 0.45, 0.113, 0.16, trim);
        g.box(0, 0.214, 0, 0.079, 0.079, 0.178, eye);
        g.pop();
      } else {
        g.push(0, 0.514, 0, 0.384 * tilt);
        for (const i of [-2, -1, 0, 1, 2]) {
          const x = i * 0.153,
            y = 0.323 - 0.046 * Math.abs(i),
            z = i % 2 ? 0.056 : -0.04;
          g.rod(i * 0.095, -0.012, 0, x, y, z, 0.036, trim);
          g.ball(x, y, z, 0.099, 0.099, 0.099, trim);
          g.gem(i * 0.098, 0.032, z, 0.115, 0.149, 0.162, trim);
        }
        g.pop();
      }
      for (const m of sides) g.gem(0, 0.492, 0.259 * m, 0.104, 0.144, 0.06, stone);
    }
  }
  const arm = R ? 0.298 : 0.21;
  g.rod(-arm, 0.163, 0, ...hand, 0.067, shadow);
  g.rod(arm, 0.168, 0, arm, 0.119 + 0.143 * b, 0.162, 0.07, shadow);
  for (const m of sides) g.ball(arm * m, 0.165, 0, 0.189, 0.195, 0.224, armor);
  g.push(arm, 0.1 + 0.151 * b, 0.188, -0.096 - 0.37 * b);
  if (P || K) {
    g.cyl(0, 0, 0.014, 0.318, 0.071, 0.318, trim, Math.PI / 2);
    g.cyl(0, 0, 0.051, 0.249, 0.057, 0.249, cape, Math.PI / 2);
    g.gem(0, 0, 0.09, 0.12, 0.14, 0.071, trim);
  } else g.ball(0, 0, 0, 0.147, 0.153, 0.151, armor);
  g.pop();
  g.push(...hand, angle);
  const lift = Math.min(1, Math.max(w, a, b) * 2.7),
    len = length * (Q || B ? 1 : 0.55 + 0.45 * lift);
  g.ball(0, 0, 0, 0.148, 0.15, 0.148, armor);
  if (K) {
    g.box(0, len * 0.51, 0, 0.084, len, 0.048, bright);
    g.gem(0, len, 0, 0.084, 0.17, 0.05, bright);
    g.box(0, 0.084, 0, 0.211, 0.044, 0.057, trim);
  } else {
    g.cyl(0, (len - 0.204) / 2, 0, 0.046, len + 0.204, 0.046, trim);
    if (R) g.box(0, len, 0, 0.168, 0.153, 0.24, shadow);
    else if (P) g.gem(0, len, 0, 0.117, 0.233, 0.115, bright);
    else g.gem(0, len, 0, 0.147, 0.207, 0.147, eye);
  }
  g.pop();
  g.pop();
  g.pop();
}
