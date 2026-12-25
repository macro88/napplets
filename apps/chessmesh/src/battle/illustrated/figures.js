// The Sun Court and the Drowned. Paths use local joint coordinates, in hundredths of a tile.
const engraving = new Map();
export function figure(ctx, piece, pose = {}) {
  const { stride: s = 0, attack: a = 0, wind: w = 0, guard: g = 0, hurt: h = 0, fall: f = 0 } = pose;
  const role = piece.toUpperCase(),
    dead = role !== piece;
  const pawn = role === 'P',
    knight = role === 'N',
    rook = role === 'R',
    king = role === 'K',
    bishop = role === 'B',
    queen = role === 'Q';
  const mage = bishop || queen;
  const ink = dead ? '#080f22' : '#35202a',
    shine = dead ? '#affff8' : '#fffad7',
    spark = dead ? '#3afaea' : '#fff8a1';
  const cloth = dead ? '#066071' : '#b41337',
    fold = dead ? '#142944' : '#560e31',
    edge = dead ? '#1bc6c9' : '#ff5b42';
  const trim = dead ? '#64e6e1' : '#f4b644',
    low = dead ? '#2b6c83' : '#a34e24';
  const bone = '#eee1b5';
  function grad(x, x2, ...stops) {
    const gr = ctx.createLinearGradient(x, 0, x2, 1);
    stops.forEach((v, i) => gr.addColorStop(i / (stops.length - 1), v));
    return gr;
  }
  const metal = (x = -16, y = 16) =>
    dead
      ? grad(x, y, '#446081', '#182039', '#345274', '#11172c', '#6595a5')
      : grad(x, y, '#9e7761', '#fff3bf', '#fffef2', '#b29881', '#ead49b');
  const gold = (x = -16, y = 16) => grad(x, y, low, trim, shine, trim, low);
  const silk = (x = -16, y = 16) => grad(x, y, fold, edge, cloth, fold);
  function draw(d, c, width = 2.1, line = ink) {
    let path = engraving.get(d);
    if (!path) {
      path = new Path2D(d);
      engraving.set(d, path);
    }
    if (c) {
      ctx.fillStyle = c;
      ctx.fill(path);
    }
    if (width) {
      ctx.lineWidth = width;
      ctx.strokeStyle = line;
      ctx.stroke(path);
    }
  }
  const paint = (path, color) => draw(path, color, 0);
  const line = (path, color = ink, width = 1.5) => draw(path, null, width, color);
  const point = (x, y, r, col, stroke = 0) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
  };
  const joint = (x, y, r = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r);
  };
  const end = () => ctx.restore();
  joint(17 * f, -14 * f, -1.46 * f);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const scale = pawn ? 0.82 : king ? 1.04 : 1;
  ctx.scale(scale, scale);
  // Feet stay at ground level through the downstroke. A raised knee brings its foot forward.
  const crouch = 4 * g + 4 * h + 1.7 * Math.abs(s) + 3 * a;
  for (let sign of [1, -1]) {
    const step = s * sign,
      knee = Math.max(0, step) * (1 - step) * 4;
    joint(sign * (9 + 4 * a) + step * 10, -23 + crouch);
    ctx.scale(1, 1 - (crouch + knee * 6) / 23);
    ctx.rotate(-0.26 * step + 0.3 * knee);
    draw('M-6 -4L5 -5L7 6L5 14Q17 16 13 22H-6L-4 11Z', metal(-6, 7));
    draw('M-5 0L3 -3L7 3L1 7L-5 5Z', gold(-6, 7), 1.2);
    line('M-5 18L7 17M-6 22H13', ink, 2);
    end();
  }
  joint(0, -28 + crouch, 0.08 * a - 0.22 * h - 0.11 * w - 0.05 * s);
  // Mantle, split for marching
  if (!pawn) {
    joint(-10, -28, 0.1 * Math.abs(s) + 0.24 * a - 0.16 * h);
    draw(
      dead
        ? 'M0 -1Q-13 1 -14 24L-26 52L-14 44L-13 54L0 47L6 54L20 43L16 3Z'
        : 'M0 -1Q-14 2 -13 21Q-14 42 -24 48Q-9 57 18 48L16 3Z',
      silk(-25, 12),
    );
    paint('M-3 4Q-4 29 -12 46L-4 41L2 49L7 7Z', fold);
    line('M-10 14Q-11 36 -20 47', edge, 2);
    end();
  }
  if (mage || king) {
    draw('M-11 -9L9 -9L20 22Q-2 31 -23 21Q-14 12 -11 -9Z', mage ? metal(-22, 18) : silk());
    draw('M-6 -7L7 -7L11 22L3 25L-6 23Z', cloth, 1);
    line('M-20 19Q0 26 18 19M1 1L2 16', trim, 2);
  } else {
    draw('M-13 -10H14L18 7L1 12L-17 8Z', metal());
    draw('M-8 -5L9 -6L6 9L2 16L-6 10Z', silk(-8, 8), 1.3);
    line('M1 -1V10M-2 4H4', trim, 1.8);
  }
  // Weapon hand and forearm
  const hx = 25 + (knight ? 6 : 0) + 7 * a + 2 * w + 5 * g - 5 * h - 3 * s,
    hy = -16 - 11 * a - 34 * w - 5 * g + 8 * h + 3 * s;
  const elbowX = 16 + 5 * a + 6 * w,
    elbowY = -10 - 24 * w - 4 * g;
  ctx.beginPath();
  ctx.moveTo(8, -22);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(hx, hy);
  for (let [col, width] of [
    [ink, 14],
    [low, 10],
    [metal(10, 28), 7],
  ]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  point(elbowX, elbowY, 5, trim, 1.5);
  joint(
    hx,
    hy,
    (pawn ? 0.16 : mage ? 0.04 : 0.21) +
      a * (mage ? 1.44 : 1.28) -
      w * (mage ? 0.025 : 0.3) +
      0.18 * h +
      0.05 * s,
  );
  if (mage || pawn) {
    draw('M-2 35V-39H2V35L0 41Z', gold(-2, 2), 1.6);
    line('M-3 -27H3M-3 25H3', trim, 3);
    if (pawn) {
      draw('M0 -61L7 -42L0 -33L-7 -42Z', metal(-6, 7));
      paint('M0 -57L0 -36L-5 -42Z', shine);
      line('M-4 -32H4', trim, 3);
    } else {
      draw(
        queen
          ? 'M-10 -52L-2 -41L0 -50L2 -41L10 -52L7 -36L0 -30L-7 -36Z'
          : 'M-6 -51L-5 -43L0 -39L6 -43L6 -51Q18 -41 0 -30Q-18 -41 -6 -51Z',
        gold(-10, 10),
      );
      draw('M0 -59L5 -50L0 -43L-5 -50Z', spark, 1.5);
      point(0, -51, 2, 'white');
    }
  } else if (rook) {
    draw('M-2 -35H2V11H-2Z', trim);
    draw('M-16 -41L-11 -44H13L18 -39V-27L12 -24H-11L-16 -28Z', metal());
    draw('M-4 -46H4V-23H-4Z', gold(-4, 4), 1.3);
    line('M11 -42V-26M-10 -42V-26', trim, 2);
  } else {
    draw('M-2 12V-5H2V12Z', trim);
    draw('M-5 -7L-5 -39L0 -55L5 -39L5 -7Z', dead ? '#8ca9b7' : '#b2b7bc');
    paint('M0 -51L0 -8H-4V-38Z', shine);
    draw('M-12 -12L0 -8L12 -12L9 -5L0 -3L-9 -5Z', gold(-12, 12), 1.6);
    point(0, 11, 3, trim, 1.4);
  }
  draw('M-5 -5L3 -4Q8 -2 5 4L1 6L-6 3Z', metal(-5, 6));
  line('M0 0L5 1', ink, 1.2);
  end();
  // Ribbed cuirass and belt
  const plate = metal();
  draw(rook ? 'M-24 -32H21L17 -8L12 -3H-14L-21 -9Z' : 'M-17 -27Q0 -36 14 -27L17 -18L10 -4H-11Z', plate);
  draw('M-15 -9Q3 -5 13 -10V-4L4 -1L-15 -3Z', fold, 1.4);
  draw('M2 -9L10 -10V-3L2 -2Z', trim, 1.3);
  line('M-11 -18L5 -11L15 -18M-10 -23L5 -16L14 -22', dead ? '#90dbd7' : low, 2);
  if (!pawn) draw('M-18 -29Q0 -36 15 -28L10 -23L2 -20L-9 -24Z', gold(), 1.8);
  point(5, -24, 3.8, cloth, 1);
  point(5, -25, 1.6, spark);
  // Helmets and portrait
  joint(1 + 2 * a, -43 + (pawn ? 0 : -2) + 2 * g, -0.31 * h - 0.11 * w + 0.1 * a + 0.04 * s);
  if (knight) {
    // Armoured horse-headed champion
    draw('M-8 -13Q-32 -18 -33 5L-26 1L-32 14L-23 11L-28 22L-10 15L-2 -3Z', silk(-32, -6));
    line('M-12 -10Q-25 -7 -28 0M-12 -5Q-20 -2 -25 8', edge, 2.8);
    draw(
      'M-15 15Q-18 -2 -7 -13L-10 -26L0 -20L4 -27L8 -15L16 -12L18 -5L30 8L28 16L19 17L13 11L5 10L5 18Z',
      dead ? bone : plate,
      2.7,
    );
    draw('M-7 -12L7 -15L15 -11L25 1L15 8L7 2L0 1L-6 12L-14 9Z', metal(-12, 23));
    line('M-9 -11L1 -9L11 -14M-12 3L-4 0L-3 -8M15 8L23 1', trim, 2.6);
    draw('M0 -8L12 -6L8 -1L3 -2Z', ink, 1);
    point(7, -5, 1.8, spark);
    point(26, 9, 2.3, ink);
    line('M17 11L21 13L28 13M-11 12Q2 22 21 13', ink, 1.6);
  } else {
    if (queen)
      draw(
        'M-8 -14Q-24 -11 -20 4Q-18 15 -29 17Q-18 25 -10 19L-5 3L15 15L17 0L11 -10Z',
        dead ? metal() : gold(),
      );
    draw('M-15 -1Q-15 -17 1 -17Q16 -17 16 1L13 11L5 16L-8 13Z', dead ? ink : plate);
    if (dead) {
      draw('M-11 -5L2 -13L14 -7L16 2L11 7L11 13L-1 14L-6 8L-11 6Z', bone, 1.8);
      paint('M-6 -1L3 2L1 6L-5 5ZM9 2L15 -1L14 5L10 6ZM6 5L3 9H8Z', ink);
      point(-1, 3, 1.9, spark);
      point(12, 3, 1.6, spark);
      line('M-1 11L10 10M1 10V13M5 10V13M9 10V12', ink, 1);
    } else if (queen || king || bishop) {
      draw('M-7 -8L10 -9L15 0L14 4L17 6L13 7L11 12L4 14L-5 9Z', '#e69764', 1.7);
      line('M-3 0L6 2M11 1L15 0M6 9H11', ink, 2);
      if (!queen) draw('M-9 1L0 7L6 5L15 7L13 16L5 22L-5 17Z', king ? gold() : plate, 1.7);
      if (queen) paint('M-14 2Q-6 -1 2 -7L-3 11L-12 17Z', trim);
    } else {
      draw('M-12 -3L15 -5L17 1L-4 5L-10 9Z', ink);
      line('M0 0L6 1M10 0L14 -1', spark, 1.8);
      draw('M-8 5L16 1L14 12L4 17L-7 12Z', metal(-8, 16), 1.5);
      line('M0 7L1 11M5 6V13M10 5V11', ink, 1.8);
    }
    if (rook) {
      draw('M-21 -25H-12V-18H-5V-25H4V-18H11V-25H21L20 -10L16 -5L-16 -2L-21 -10Z', plate, 2.6);
      line('M-18 -9L18 -11', trim, 3);
      draw('M-22 -3L-13 -2L-9 13L-17 18L-23 11Z', plate);
      if (!dead) paint('M-4 -4L16 -6V0L-4 2Z', ink);
    } else if (pawn) {
      draw('M-5 -11Q-21 -15 -29 -2Q-29 -20 -19 -21Q-6 -23 1 -14Z', silk(-29, 0));
      draw('M-16 4Q-22 -14 -3 -18Q14 -20 17 -6L20 -3L-10 0L-13 10Z', plate);
      line('M-16 0L17 -4M1 -17L5 -6', trim, 2.6);
      point(-11, 1, 3, trim, 1);
    } else if (bishop) {
      draw('M-16 2L-19 -15L-3 -35L14 -19L16 -5L4 -8Z', plate, 2.4);
      line('M-4 -31L-1 -10M-10 -18L7 -21M-15 0L1 -6L15 -4', trim, 3);
      line('M-4 -32L-1 -11', low, 1);
      draw('M-16 -2L-9 -2L-6 15L-15 19Z', plate);
    } else if (queen || king) {
      if (king) line('M2 -16V-36M-5 -30H9', ink, 8);
      if (king) line('M2 -16V-36M-5 -30H9', trim, 4.5);
      draw(
        king
          ? 'M-16 -3L-21 -23L-10 -16L1 -26L11 -17L19 -24L16 -6L1 -8Z'
          : 'M-15 0L-21 -29L-11 -16L-9 -26L-2 -17L4 -35L9 -16L18 -26L15 -5L5 -8Z',
        gold(),
        2.3,
      );
      line('M-13 -6L3 -11L15 -9', low, 1.5);
      draw('M3 -19L8 -13L3 -8L-2 -13Z', dead ? spark : cloth, 1.3);
      point(3, -14, 1.5, shine);
    }
  }
  end();
  // Leading shoulder, shield and gauntlet
  joint(-13 + 15 * g, -23 - 2 * g, -0.1 + 0.34 * s - 0.77 * g - 0.27 * w + 0.21 * a);
  draw('M-7 -1L5 -1L10 15L1 21L-8 15Z', metal(-9, 9));
  draw(rook ? 'M-21 -11L2 -10L10 2L-5 9L-21 6Z' : 'M-15 2Q-10 -18 5 -8L10 0L-3 7Z', metal(-16, 10));
  line('M-13 0L-3 4L8 -2', trim, 2.7);
  if (mage) {
    draw('M-8 6L6 8L12 19L-7 28L-14 22Z', silk(-12, 10));
    line('M-9 24L9 17', trim, 3);
    draw('M1 14L10 10L16 14L13 20L5 21Z', dead ? bone : metal(1, 14), 1.8);
  } else {
    joint(1, 17, 0.6 * g - 0.17 * s);
    draw(
      rook ? 'M-17 -14L0 -19L16 -14L16 14L1 20L-18 14Z' : 'M-15 -12L1 -18L14 -13Q18 7 1 21Q-13 14 -15 -12Z',
      gold(),
      2.3,
    );
    draw('M-11 -9L1 -14L11 -10Q12 6 1 16Q-10 9 -11 -9Z', dead ? metal(-11, 11) : silk(-11, 11), 1);
    paint(
      dead
        ? 'M-8 -8L-1 -4L6 -9L4 -2L8 3L2 1L0 11L-3 1L-8 4L-5 -2Z'
        : 'M0 -11L3 -4L9 -5L5 0L2 1L1 10L-2 1L-6 0L-9 -5L-3 -4Z',
      dead ? spark : shine,
    );
    point(0, -2, 1.9, trim);
    end();
  }
  end();
  end();
  end();
}
