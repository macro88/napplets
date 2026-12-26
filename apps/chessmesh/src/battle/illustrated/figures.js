// Heraldry belongs to the armour itself. Each shape is drawn on its animated joint.
const outlines = new Map();
export function figure(c, piece, pose = {}) {
  const k = piece.toUpperCase(),
    dusk = piece !== k,
    { stride: s = 0, wind: w = 0, guard: b = 0, hurt: h = 0, attack: a = 0, fall: f = 0 } = pose;
  const P = k === 'P',
    R = k === 'R',
    N = k === 'N',
    B = k === 'B',
    Q = k === 'Q',
    K = k === 'K';
  const ink = dusk ? '#070f21' : '#341920',
    rim = dusk ? '#8deff3' : '#ffefb9',
    light = dusk ? '#55a4ba' : '#fffced',
    armour = dusk ? '#112841' : '#fff2ce',
    shade = dusk ? '#10152c' : '#b87242',
    cloth = dusk ? '#097b8b' : '#bf1835',
    fold = dusk ? '#092541' : '#721533',
    edge = dusk ? '#46ecd9' : '#ffbb31',
    glow = dusk ? '#9fffff' : '#fff993',
    face = '#141226';
  function path(d, col, st = ink, n = 3.6) {
    if (!outlines.has(d)) outlines.set(d, new Path2D(d));
    const p = outlines.get(d);
    if (col) {
      c.fillStyle = col;
      c.fill(p);
    }
    if (st && n) {
      c.strokeStyle = st;
      c.lineWidth = n;
      c.stroke(p);
    }
  }
  const line = (d, col = ink, n = 2.8) => path(d, null, col, n),
    wash = (d, col) => path(d, col, null);
  function circle(x, y, r, col, st = ink, n = 2.6) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = col;
    c.fill();
    if (st) {
      c.strokeStyle = st;
      c.lineWidth = n;
      c.stroke();
    }
  }
  const at = (x, y, r = 0) => {
      c.save();
      c.translate(x, y);
      c.rotate(r);
    },
    back = () => c.restore();
  const shine = (x, y, z) => {
    let g = c.createLinearGradient(x, 0, y, 0);
    z.forEach((color, j) => g.addColorStop(j / (z.length - 1), color));
    return g;
  };
  const steel = shine(-30, 28, [shade, armour, light, armour, shade]),
    gold = shine(-30, 29, [edge, rim, edge]),
    velvet = shine(-26, 23, [fold, cloth, cloth, fold]);
  function eyes(y, width = 12) {
    at(2, y);
    c.scale(width / 12, 1);
    path('M-18 -6Q-4 -2 19 -7L17 6L4 11L-16 6Z', face, ink, 2);
    line('M-12 -1L-5 2M8 2L14 -1', glow, 3.5);
    if (dusk) {
      path('M-12 5L0 8L14 5L10 13L-7 13Z', '#f7eccc', ink, 1.7);
      line('M-2 10V13M5 10V13', ink, 2);
    }
    back();
  }
  at(f * 19, -17 * f, -1.46 * f);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const dip = 4 * b + 4 * h + 1.7 * Math.abs(s) + 3 * a;
  if (N) {
    // The knight runs and strikes on four hooves. Its neck stays in profile.
    at(-3, 0, -0.09 * w + 0.08 * a);
    path('M-23 -46Q-45 -49 -45 -28L-51 -15Q-30 -16 -27 -34Z', velvet);
    for (let i of [-1, 1])
      for (let j of [-1, 1]) {
        const t = s * i * j;
        at(16 * i - 2 + 4 * j, -29 + dip, 0.4 * t + (i > 0 ? -0.42 * b - 0.72 * w + 0.34 * a : 0));
        path('M-7 -3L8 -3L5 16L12 27H-6L-8 11Z', j < 0 ? shade : steel);
        path('M-6 19L7 18L13 28H-6Z', ink);
        back();
      }
    at(0, -41 + dip, -0.2 * w + 0.18 * a - 0.15 * h);
    path('M-32 8Q-43 -8 -21 -12L16 -9L26 3L17 18L-14 15Z', steel);
    path('M-27 -9L-1 -8L-6 12L-25 20Z', velvet);
    line('M-23 12L-11 8', edge, 3);
    path('M9 -48Q-21 -52 -32 -33L-23 -35L-39 -17L-25 -20L-32 -9L-6 -12Z', velvet);
    line('M-25 -23Q-16 -36 -6 -35', edge, 3);
    at(3, 0, 0.18 * b + 0.23 * a - 0.11 * w);
    path(
      'M-19 1Q-18 -20 -4 -37L-10 -58L5 -50L11 -60L17 -45L27 -39L29 -31L43 -19L39 -8L28 -7L19 -16L9 -18L19 1Q0 16 -19 1Z',
      steel,
      ink,
      4.8,
    );
    wash('M-16 -1Q-11 -23 2 -32L-3 -5L11 1Z', shade);
    line('M-13 -20L3 -9L12 -9M7 -44L28 -23M27 -9L37 -21', edge, 3.5);
    path('M4 -37L20 -33L16 -26L9 -27Z', face, ink, 2);
    circle(14, -31, 2.4, glow, null);
    circle(37, -15, 2.4, ink, null);
    line('M21 -17Q15 2 -5 -3', ink, 2.2);
    circle(-5, -3, 5, edge);
    back();
    back();
    back();
    back();
    return;
  }
  const size = P ? 0.8 : 1;
  c.scale(size, size);
  for (const i of [-1, 1]) {
    at((R ? 17 : 11) * i + s * i * 10, -18 + Math.max(0, -i * s) * -6, -s * i * 0.22);
    path('M-9 -6H7L8 7Q19 9 14 17H-9Z', steel);
    line('M-8 16H13', ink, 4);
    back();
  }
  at(0, -28 + dip, 0.15 * a - 0.22 * h - 0.11 * w - 0.05 * s);
  if (!P && !R) {
    at(-9, -26, 0.22 * a - 0.14 * h - 0.06 * s);
    path(
      K ? 'M-13 0Q-27 14 -31 44Q-20 55 31 49L22 0Z' : 'M-9 0Q-12 31 -27 48L-3 46L0 52L21 46L14 0Z',
      velvet,
    );
    line('M-12 15Q-13 35 -19 43', edge, 3);
    back();
  }
  // Relax weapons alongside each piece. Casters raise their crystal to the effect socket.
  const spell = B || Q,
    lift = Math.max(w, a, b, spell ? 1 : 0);
  const hx = spell
      ? 25 + 11 * a - 10 * w + 4 * b - 7 * h - 3 * s
      : 25 + 7 * a + 2 * w + 5 * b - 5 * h - 3 * s,
    hy = spell
      ? -16 - 6 * a - 21 * w - 5 * b + 11 * h + 3 * s
      : -16 - 11 * a - 34 * w - 5 * b + 8 * h + 3 * s;
  at(
    hx,
    hy,
    (spell ? 0.04 + 1.17 * (a - w) : (P ? 0.16 : 0.21) + a * 1.28 - w * 0.3) + 0.18 * h + 0.05 * s,
  );
  c.scale(0.94, 0.52 + 0.48 * lift);
  if (R) {
    path('M-3 17V-34H3V17Z', edge);
    path('M-14 -46H13L18 -25H-14Z', steel);
    line('M0 -43V-28', edge, 6);
  } else if (K) {
    path('M-5 -5V-40L0 -57L6 -40V-5Z', light);
    line('M-11 -8H11M0 -6V9', edge, 5);
  } else {
    line('M0 32V-47', ink, 6);
    line('M0 32V-47', edge, 3);
    if (P) path('M0 -62L8 -42L0 -35L-7 -42Z', steel);
    else {
      circle(0, -51, 9, fold, edge, 3);
      path('M0 -60L7 -50L0 -41L-7 -50Z', glow, ink, 1.2);
    }
  }
  back();
  circle(hx, hy, 6.5, steel);
  if (R) {
    path('M-27 -30H24V8L31 19L29 25H-32L-29 12L-26 7Z', steel);
    line('M-24 -9H22M-12 -20V-10M0 -8V1M12 1V10M-29 10H27', shade, 3);
    path('M-28 10H27L29 18H-30Z', gold, ink, 2);
    path('M-13 23V13Q-4 -2 5 13V23Z', face);
  } else if (B || Q || K) {
    path(
      Q
        ? 'M-14 -29L14 -29L10 -10Q14 8 33 21Q2 31 -33 21Q-15 7 -10 -10Z'
        : 'M-16 -33H16L18 1L26 21Q1 28 -25 21L-17 1Z',
      K ? velvet : steel,
    );
    path('M-9 -22H7L11 19L0 24L-10 19Z', velvet, ink, 2);
    line('M-22 17Q0 24 23 17', edge, 3.8);
    if (K) path('M-30 -20Q-15 -33 0 -24L21 -29L26 -14L3 -2L-23 -9Z', armour);
    path('M1 -19L8 -10L1 -3L-6 -10Z', edge, ink, 2);
  } else {
    path('M-16 -14H16L24 10L6 19L-21 13Z', velvet);
    line('M-16 9L4 14L20 8', edge, 3.2);
  }
  at(0, K || Q ? 5 : 0, 0.07 * s - 0.23 * h + 0.07 * a);
  if (P) {
    circle(0, -30, 26, steel, ink, 4.8);
    wash('M-20 -35Q-18 -52 0 -51Q-15 -45 -20 -35', rim);
    eyes(-27, 15);
    path('M-23 -10Q0 -5 21 -11L18 -2Q0 4 -20 -2Z', edge);
  } else if (R) {
    path('M-32 -56H-18V-43H-8V-56H7V-43H18V-56H32V-29L24 -19H-25L-32 -28Z', steel, ink, 4.7);
    wash('M-31 -37H30V-30H-31Z', edge);
    eyes(-24, 18);
  } else {
    if (Q) path('M-20 -37Q-29 -25 -29 -6L-37 4Q-12 10 -9 -10L22 0L18 -32Z', gold);
    path('M-20 -37Q0 -50 19 -38L16 -19L3 -11L-14 -16Z', steel);
    eyes(-28, 13);
    if (B) {
      path('M-20 -33Q-26 -50 -16 -61L0 -79L9 -66L-5 -46L15 -60Q24 -48 18 -33Z', steel, ink, 4);
      circle(0, -78, 4.5, edge);
      line('M-18 -37H16', edge, 5);
    } else if (K) {
      path('M-24 -34Q-26 -56 0 -56Q24 -56 22 -34Z', velvet);
      path('M-6 -48V-62H-20V-73H-6V-85H6V-73H20V-62H6V-48Z', gold, ink, 4.6);
      path('M-24 -44Q0 -39 23 -44V-34H-24Z', gold);
      path('M-17 -22L0 -15L16 -21Q16 -7 2 2Q-14 -3 -17 -22Z', steel);
    } else {
      path(
        'M-21 -33L-32 -71L-15 -53L-14 -72L-6 -55L0 -81L8 -55L15 -72L16 -53L31 -71L21 -33Z',
        gold,
        ink,
        4,
      );
      for (let i of [-1, 1]) {
        circle(31 * i, -71, 4, edge, ink, 2);
        circle(15 * i, -72, 3, edge, ink, 1.7);
      }
      circle(0, -81, 4.8, edge, ink, 2.5);
      path('M0 -53L7 -44L0 -36L-7 -44Z', cloth);
      line('M-19 -35H20', ink, 3);
    }
  }
  back();
  if (!R) {
    at(-18 + 12 * b, -4 - 9 * b, -0.12 + 0.22 * s - 0.66 * b + 0.31 * a);
    if (P) {
      circle(0, 0, 14, cloth, ink, 3);
      circle(0, 0, 9, edge, ink, 2.1);
      circle(0, 0, 3.5, fold, null);
    } else if (K) {
      path('M-12 -4L1 -10L13 -4Q14 12 0 20Q-13 14 -12 -4Z', gold);
      path('M-7 -1L1 -4L7 -1L0 14Z', cloth, ink, 1.2);
    } else {
      path('M-6 -9L7 -6L11 9L-7 11Z', velvet);
      circle(6, 7, 5, steel);
    }
    back();
  } else {
    path('M-33 -20H-20L-19 6H-36Z', steel);
    line('M-33 -6H-21', edge, 4);
  }
  back();
  back();
}
