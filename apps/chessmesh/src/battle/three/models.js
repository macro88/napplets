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

export function model(g, piece, pose = {}) {
  const { stride: s = 0, wind: w = 0, attack: a = 0, guard: b = 0, hurt: h = 0 } = pose;
  const kind = piece.toUpperCase(),
    dead = kind !== piece;
  const pawn = kind === 'P',
    horse = kind === 'N',
    bishop = kind === 'B',
    king = kind === 'K',
    queen = kind === 'Q',
    rook = kind === 'R';
  const caster = bishop || queen,
    royal = king || queen;
  const { size, root, pitch, yaw, hand, angle, length } = rig(piece, pose);
  const dark = dead ? '#0d1324' : '#371822',
    mail = dead ? '*#294257' : '*#8f6956';
  const steel = dead ? '*#405477' : '*#fff0cc',
    bright = dead ? '*#7399af' : '*#fffbe6';
  const gold = dead ? '*#35c5c3' : '*#f5b23d',
    edge = dead ? '*#98f6ed' : '*#ffe489';
  const red = dead ? '#09647a' : '#bf1430',
    hem = dead ? '#113147' : '#6f101e';
  const light = dead ? '+#56fff6' : '+#ffcf4c',
    stone = dead ? '+#59e8ff' : '*#cb102e',
    bone = '#ede2b6';
  const half = Math.PI / 2,
    sides = [-1, 1];
  const width = rook ? 0.24 : caster ? 0.166 : 0.192;
  g.push(0, 0, 0, 0, 0, 0, size);
  // Each planted foot stays flush with the ground through the stride.
  for (const i of sides) {
    const step = i * s,
      lift = Math.max(0, step) * 0.086,
      x = i * (rook ? 0.125 : 0.095);
    const z = step * 0.172 - i * 0.045 + a * i * 0.076;
    g.rod(i * 0.083, root, 0, x, 0.16 + lift, z * 0.68, 0.07, dark);
    g.rod(x, 0.17 + lift, z * 0.68, x, 0.055 + lift, z, 0.069, steel);
    g.ball(x, 0.171 + lift, 0.68 * z + 0.035, 0.136, 0.115, 0.131, mail);
    g.box(x, 0.036 + lift, z + 0.025, 0.146, 0.063, 0.212, dark);
    g.ball(x, 0.071 + lift, z + 0.05, 0.154, 0.098, 0.189, steel);
    g.cyl(x, 0.104 + lift, z, 0.153, 0.032, 0.153, gold);
  }
  g.push(0, root, 0, pitch, yaw);
  // Split mantle with a raised central badge readable from the far side.
  const lengthCape = pawn ? 0.293 : caster || royal ? 0.576 : 0.46;
  g.push(0, 0.328, -0.141, 0.295 + 0.14 * a + 0.091 * Math.abs(s) + 0.09 * w);
  g.taper(0, -lengthCape * 0.5, 0, 0.49, lengthCape, 0.128, red);
  for (const i of sides) {
    g.rod(0.144 * i, -0.032, 0, 0.218 * i, -lengthCape, 0.001, 0.028, hem);
    g.rod(0.084 * i, -0.03, -0.048, 0.137 * i, -lengthCape, -0.056, 0.016, gold);
  }
  g.cyl(0, -lengthCape + 0.015, 0, 0.492, 0.029, 0.131, gold);
  g.gem(0, -lengthCape * 0.5, -0.068, 0.142, lengthCape * 0.61, 0.046, gold);
  g.gem(0, -lengthCape * 0.5, -0.091, 0.071, lengthCape * 0.34, 0.028, dead ? light : bright);
  g.pop();
  if (caster || king) {
    g.taper(0, -0.125, 0, 0.493, 0.292, 0.413, caster ? red : hem);
    g.cyl(0, -0.248, 0, 0.49, 0.038, 0.417, gold);
    g.box(0, -0.129, 0.174, 0.152, 0.25, 0.026, steel, -0.23);
    g.box(0, -0.129, 0.19, 0.052, 0.25, 0.018, gold, -0.23);
  } else {
    g.taper(0, -0.016, 0, 0.407, 0.182, 0.31, mail);
    g.box(0, -0.064, 0.166, 0.138, 0.172, 0.024, red, -0.16);
    g.gem(0, -0.121, 0.181, 0.126, 0.101, 0.031, gold);
  }
  g.taper(0, 0.195, 0, width * 2.08, 0.315, 0.32, steel, Math.PI);
  g.ball(0, 0.257, 0.068, width * 1.97, 0.215, 0.221, steel);
  g.cyl(0, 0.06, 0, 0.354, 0.057, 0.279, dark);
  g.box(0, 0.06, 0.152, 0.104, 0.059, 0.028, gold);
  g.cyl(0, 0.348, 0, 0.291, 0.081, 0.272, mail);
  g.cyl(0, 0.329, 0, 0.342, 0.037, 0.324, gold);
  for (const i of sides) g.rod(i * 0.136, 0.316, 0.116, 0, 0.184, 0.185, 0.022, gold);
  g.gem(0, 0.222, 0.193, 0.076, 0.127, 0.057, stone);

  // Helmet and face pivot independently of the cuirass.
  g.push(0, 0.495, 0.034, -0.066 - 0.22 * h + 0.12 * a, -0.7 * yaw, 0.095 * h);
  if (horse) {
    // Equine chamfron with a cascading red or turquoise mane.
    g.ball(0, 0.008, 0, 0.332, 0.336, 0.348, steel);
    g.push(0, 0.038, 0.113, 0.49);
    g.taper(0, 0.006, 0.085, 0.225, 0.263, 0.386, bright, half);
    g.ball(0, 0.006, 0.236, 0.196, 0.158, 0.141, dead ? bone : mail);
    g.cyl(0, 0.005, 0.167, 0.221, 0.035, 0.214, gold, half);
    g.box(0, 0.122, 0.059, 0.06, 0.037, 0.211, gold, 0.135);
    for (const i of sides) {
      g.ball(i * 0.076, 0.038, 0.274, 0.027, 0.04, 0.041, dark);
      g.ball(i * 0.133, 0.062, 0.017, 0.057, 0.08, 0.114, dark, 0.41);
      g.ball(i * 0.155, 0.062, 0.027, 0.028, 0.028, 0.066, light, 0.41);
    }
    g.pop();
    for (const i of sides) {
      g.cone(i * 0.106, 0.176, -0.001, 0.094, 0.187, 0.132, steel, -0.17, 0, -i * 0.2);
      g.ball(i * 0.149, -0.039, 0.037, 0.05, 0.104, 0.104, gold);
    }
    for (let j = 0; j < 6; j++) {
      const t = j * 0.37;
      g.gem(
        0,
        0.199 * Math.cos(t),
        -0.229 * Math.sin(t),
        0.14,
        0.177,
        0.223,
        j % 2 ? red : dead ? '#169dad' : '#e83737',
        -t - 0.4,
      );
    }
    g.gem(0, -0.055, -0.269, 0.126, 0.284, 0.163, red, 0.35);
  } else {
    if (dead) {
      g.ball(0, 0.018, 0, 0.318, 0.295, 0.319, bone);
      g.ball(0, -0.079, 0.064, 0.215, 0.146, 0.194, bone);
      g.box(0, -0.091, 0.16, 0.146, 0.045, 0.027, dark);
      for (let j = -2; j <= 2; j++)
        g.box(j * 0.029, -0.086, 0.173, 0.019, j % 2 ? 0.033 : 0.044, 0.016, bone);
      g.gem(0, -0.05, 0.159, 0.046, 0.052, 0.021, dark);
      for (const i of sides) {
        g.ball(i * 0.075, 0.005, 0.126, 0.13, 0.114, 0.078, dark, 0, i * 0.41, -i * 0.22);
        g.ball(i * 0.079, 0.001, 0.158, 0.062, 0.037, 0.035, light, 0, i * 0.41, i * 0.29);
      }
    } else {
      g.ball(0, 0.005, 0, 0.342, 0.323, 0.33, bright);
      g.ball(0, -0.014, 0.033, 0.344, 0.128, 0.314, dark);
      for (const i of sides) {
        g.ball(i * 0.067, -0.013, 0.176, 0.087, 0.017, 0.029, light, 0, i * 0.4, i * 0.133);
        g.box(i * 0.141, -0.047, 0.082, 0.052, 0.168, 0.085, gold, 0, i * 0.31);
      }
      g.gem(0, -0.088, 0.113, 0.331, 0.196, 0.182, steel);
      g.box(0, -0.065, 0.183, 0.031, 0.158, 0.041, gold, 0.11);
      for (const i of [-2, -1, 1, 2])
        g.box(i * 0.031, -0.08, 0.198 - Math.abs(i) * 0.017, 0.011, 0.058, 0.013, mail, 0, i * 0.19);
    }
    if (pawn) {
      g.ball(0, 0.081, -0.013, 0.397, 0.27, 0.381, steel);
      g.cyl(0, 0.055, 0, 0.426, 0.034, 0.424, gold);
      g.ring(0, 0.069, -0.006, 0.31, 0.053, 0.326, gold, 0, 0, half);
      g.cyl(0, 0.203, -0.028, 0.096, 0.065, 0.097, gold);
      g.ball(0, 0.243, -0.097, 0.096, 0.116, 0.241, red, 0.05);
      g.gem(0, 0.166, -0.214, 0.111, 0.236, 0.152, red, 0.69);
    } else if (rook) {
      g.cyl(0, 0.122, 0, 0.39, 0.169, 0.39, steel);
      g.cyl(0, 0.052, 0, 0.421, 0.048, 0.421, gold);
      g.cyl(0, 0.213, 0, 0.427, 0.046, 0.427, gold);
      g.cyl(0, 0.237, 0, 0.268, 0.018, 0.268, dark);
      for (let j = 0; j < 7; j++) {
        const v = (2 * Math.PI * j) / 7;
        g.box(0.166 * Math.sin(v), 0.264, 0.166 * Math.cos(v), 0.089, 0.113, 0.088, bright, 0, v);
      }
    } else if (bishop) {
      g.taper(0, 0.158, 0, 0.38, 0.22, 0.351, steel, Math.PI);
      g.cone(0, 0.388, 0, 0.385, 0.278, 0.354, bright);
      g.cyl(0, 0.063, 0, 0.361, 0.056, 0.339, gold);
      for (const i of sides) {
        g.rod(0, 0.069, i * 0.158, 0, 0.258, i * 0.181, 0.02, gold);
        g.rod(0, 0.258, i * 0.181, 0, 0.525, 0, 0.02, gold);
        g.gem(0, 0.23, i * 0.176, 0.117, 0.165, 0.068, gold);
        g.gem(0, 0.23, i * 0.206, 0.067, 0.112, 0.032, stone);
      }
    } else if (royal) {
      g.ball(0, 0.138, 0, 0.327, 0.28, 0.321, red);
      g.taper(0, 0.114, 0, 0.423, 0.122, 0.423, gold, Math.PI);
      for (let j = 0; j < 8; j++) {
        const v = (Math.PI * j) / 4,
          lo = j % 2 !== 0;
        g.push(0.168 * Math.sin(v), 0.126, 0.168 * Math.cos(v), 0, v);
        const len = queen ? (lo ? 0.15 : 0.26) : 0.11;
        g.cone(0, len * 0.52, 0.026, 0.132, len, 0.095, gold, 0.37);
        if (!lo) g.gem(0, len * 0.96, len * 0.34, 0.046, 0.065, 0.046, queen ? stone : edge);
        g.pop();
      }
      g.gem(0, 0.133, 0.208, 0.09, 0.115, 0.044, stone);
      if (king) {
        g.ball(0, 0.246, 0, 0.123, 0.114, 0.123, gold);
        g.box(0, 0.346, 0, 0.053, 0.196, 0.057, edge);
        g.box(0, 0.364, 0, 0.175, 0.051, 0.057, edge);
        g.gem(0, 0.364, 0, 0.072, 0.079, 0.085, stone);
      } else
        for (const i of sides)
          g.taper(0.151 * i, -0.086, -0.08, 0.139, 0.342, 0.143, dead ? mail : gold, -0.32);
    }
  }
  g.pop();

  // Two-link arms meet fixed hand targets with a bent elbow and plated cuff.
  for (const i of sides) {
    const [x, y, z] =
      i < 0 ? hand : [width - 0.1 * b, 0.167 + 0.131 * b - 0.036 * h, 0.188 + 0.121 * b + 0.052 * s];
    const X = i * width,
      ex = X + i * 0.056,
      ey = 0.102 + 0.46 * (y - 0.147),
      ez = 0.41 * z - 0.07;
    g.rod(X, 0.28, 0, ex, ey, ez, 0.064, dead ? bone : mail);
    g.rod(ex, ey, ez, x, y, z, 0.061, steel);
    g.ball(ex, ey, ez, 0.145, 0.139, 0.139, mail);
    g.ball(X, 0.292, 0.017, rook ? 0.261 : 0.206, 0.179, 0.239, steel);
    g.cyl(X, 0.273, 0.017, rook ? 0.263 : 0.208, 0.032, 0.233, gold);
    g.ball(x, y, z, 0.125, 0.126, 0.119, dead ? bone : mail);
    if (i > 0 && !caster) {
      g.push(x, y, z + 0.072, -0.08 - 0.26 * b, 0.37 - 0.28 * b, -0.058 * s);
      g.box(0, 0.051, 0, 0.303, 0.265, 0.062, gold);
      g.gem(0, -0.032, 0, 0.417, 0.424, 0.094, gold);
      g.box(0, 0.05, 0.03, 0.254, 0.219, 0.024, red);
      g.gem(0, -0.032, 0.027, 0.333, 0.34, 0.045, red);
      g.gem(0, 0, 0.059, 0.083, 0.257, 0.047, edge);
      g.gem(0, 0.029, 0.057, 0.211, 0.078, 0.044, edge);
      g.gem(0, 0.029, 0.081, 0.069, 0.072, 0.038, dead ? light : steel);
      g.pop();
    }
  }
  g.push(...hand, angle);
  if (caster) {
    g.cyl(0, -0.006, 0, 0.041, 0.843, 0.041, gold);
    g.gem(0, -0.415, 0, 0.077, 0.119, 0.077, edge);
    g.taper(0, 0.39, 0, 0.103, 0.136, 0.103, mail, Math.PI);
    g.ring(0, length, 0, 0.234, 0.044, 0.234, gold, half);
    g.gem(0, length, 0, 0.104, 0.181, 0.107, light);
    for (const i of sides) g.cone(i * 0.104, length + 0.042, 0, 0.046, 0.155, 0.048, edge, 0, 0, -i * 0.25);
  } else if (pawn) {
    g.cyl(0, -0.034, 0, 0.037, 0.858, 0.037, mail);
    g.cyl(0, 0.389, 0, 0.068, 0.059, 0.068, gold);
    g.gem(0, length, 0, 0.138, 0.238, 0.077, bright);
    g.gem(0, length, 0.026, 0.066, 0.165, 0.049, gold);
  } else if (rook) {
    g.cyl(0, 0.111, 0, 0.057, 0.535, 0.057, mail);
    g.box(0, 0.344, 0, 0.19, 0.181, 0.34, steel);
    g.box(0, 0.344, 0, 0.206, 0.192, 0.082, gold);
    for (const i of sides) g.box(0, 0.344, i * 0.165, 0.211, 0.209, 0.057, gold);
    g.gem(-0.109, 0.343, 0, 0.052, 0.131, 0.089, stone);
  } else {
    g.cyl(0, 0.008, 0, 0.041, 0.239, 0.041, dark);
    g.ball(0, -0.112, 0, 0.093, 0.097, 0.093, gold);
    g.box(0, 0.084, 0, 0.097, 0.053, 0.274, gold);
    g.gem(0, 0.091, 0, 0.13, 0.118, 0.113, stone);
    g.box(0, 0.275, 0, 0.041, 0.344, 0.093, bright);
    g.gem(0, 0.445, 0, 0.041, 0.22, 0.093, bright);
    for (const i of sides) g.box(i * 0.021, 0.288, 0, 0.009, 0.308, 0.023, dead ? light : gold);
  }
  g.pop();
  g.pop();
  g.pop();
}
