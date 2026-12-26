// Last light over the pass. Static artwork. Deterministic detail keeps the same
// silhouette on resize, including at phone widths.
export function landscape(ctx, w, h) {
  if (!(w > 0 && h > 0)) return;
  const c = ctx;
  c.save();
  c.scale(w / 1200, h / 1000);
  const aspect = (1.2 * h) / w;
  let seed = 84033;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rect = (color, x, y, a, b) => {
    c.fillStyle = color;
    c.fillRect(x, y, a, b);
  };
  const poly = (color, points) => {
    c.fillStyle = color;
    c.beginPath();
    for (let j = 0; j < points.length; j += 2) c.lineTo(points[j], points[j + 1]);
    c.closePath();
    c.fill();
  };
  const band = (top, bottom, colors) => {
    const g = c.createLinearGradient(0, top, 0, bottom);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  function glow(x, y, r, hue, fade) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hue);
    g.addColorStop(1, fade);
    rect(g, x - r, y - r, 2 * r, 2 * r);
  }
  rect(
    band(0, 318, ['#374467', '#976888', '#f99776', '#ffd594', '#ffefbf', '#ffc994', '#ac99a9']),
    0,
    0,
    1200,
    1000,
  );
  glow(558, 207, 361, '#fff6ae', '#ffab5200');
  for (let i = 0; i < 100; i++) {
    const x = rand() * 1200,
      y = rand() * 88,
      a = rand();
    rect('#fff7c38a', x, y, 0.6 + a * 1.7, 0.6 + a * 1.7);
    if (a > 0.94) {
      rect('#fff7c3a6', x - 3, y + 1, 8, 0.8);
      rect('#fff7c3a6', x + 1, y - 3, 0.8, 8);
    }
  }
  // Long broken cloud banks catching the light from below.
  for (let i = 0; i < 22; i++) {
    const x = rand() * 1350 - 100,
      y = rand() * 142 - 16,
      d = rand() * 173 + 52;
    const shade = y > 82 ? '#fee09696' : '#f5a68e85';
    for (let j = 0; j < 7; j++) {
      const x0 = x + rand() * d * 0.9,
        y0 = y + rand() * 16,
        b = rand() * d * 0.91,
        a = b * 0.079;
      poly(shade, [
        x0,
        y0,
        x0 + b * 0.21,
        y0 - a,
        x0 + b * 0.46,
        y0 - a * 0.78,
        x0 + b * 0.61,
        y0 - a * 1.1,
        x0 + b,
        y0 - 1,
        x0 + b * 0.69,
        y0 + 2,
      ]);
      rect('#fff1ce5f', x0 + b * 0.48, y0 + 1, b * 0.54, 1.1);
    }
  }
  c.save();
  c.translate(553, 158);
  c.scale(aspect, 1);
  glow(0, 0, 104, '#fff77c', '#ffe87600');
  c.beginPath();
  c.arc(0, 0, 43, 0, Math.PI * 2);
  c.fillStyle = '#fffbd6';
  c.fill();
  c.restore();
  // Broken lines and flat facets on the mountain ridges.
  function ridge(coords, fill, light, rough = 6) {
    const top = [coords[0], coords[1]];
    function segment(a, b, x, y, n) {
      if (!n) {
        top.push(x, y);
        return;
      }
      const tx = (a + x) / 2,
        ty = (b + y) / 2 + (rand() - 0.5) * rough * n;
      segment(a, b, tx, ty, n - 1);
      segment(tx, ty, x, y, n - 1);
    }
    for (let i = 2; i < coords.length; i += 2)
      segment(coords[i - 2], coords[i - 1], coords[i], coords[i + 1], 3);
    poly(fill, [...top, coords.at(-2), 1000, coords[0], 1000]);
    if (light)
      for (let i = 2; i < top.length; i += 2) {
        const x = top[i],
          y = top[i + 1],
          dx = top[i - 2],
          dy = top[i - 1];
        if (x < 550 !== y > dy) continue;
        if (rand() < 0.32) continue;
        const r = 6 + rand() ** 1.5 * 68;
        const edge = x + (x < 550 ? -1 : 1) * r * (0.24 + rand() * 0.95);
        const mid = (dx + x) * 0.5;
        const sy = (dy + y) * 0.5;
        poly(light, [
          dx,
          dy,
          x,
          y,
          (x + edge) / 2 + rand() * 5,
          y + r * 0.41,
          edge,
          y + r,
          (mid + edge) * 0.5,
          sy + r * 0.48,
          dx - 3,
          dy + r * 0.27,
        ]);
      }
  }
  ridge(
    [
      0, 50, 115, 96, 225, 115, 278, 75, 344, 139, 392, 125, 467, 185, 543, 209, 644, 167, 690, 188, 782, 120,
      821, 149, 937, 57, 972, 96, 1011, 88, 1132, 139, 1200, 74,
    ],
    band(60, 255, ['#8c6880', '#db9080', '#ffda99']),
    '#ffe5a74b',
  );
  ridge(
    [
      0, 112, 153, 127, 185, 161, 285, 128, 343, 178, 366, 163, 419, 210, 571, 247, 626, 223, 718, 208, 762,
      166, 822, 191, 864, 147, 955, 176, 987, 130, 1116, 138, 1200, 90,
    ],
    band(110, 266, ['#654f72', '#b37987', '#f2ba96']),
    '#ffcc9558',
  );
  glow(562, 192, 199, '#fff0ae95', '#ffe87600');
  for (let i = 0; i < 8; i++) {
    const x = 643 + i * 16 + rand() * 8,
      y = 114 - i * 5 + rand() * 18,
      a = 3 + rand() * 6;
    poly('#523845cd', [
      x - a,
      y - 3,
      x - a * 0.45,
      y - 3,
      x,
      y,
      x + a * 0.5,
      y - 4,
      x + a,
      y - 4,
      x + a * 0.4,
      y - 2,
      x,
      y + 3,
      x - a * 0.4,
      y - 1,
    ]);
  }
  // Asymmetric fortresses. Each skyline is a series of buttresses, deep-set
  // lights, parapets and banners painted in back-to-front order.
  function citadel(x, y, scale, sign) {
    c.save();
    c.translate(x, y);
    c.scale(sign * scale * Math.min(aspect, 1.15), scale);
    const shade = sign > 0 ? '#383049' : '#292e49',
      sunny = sign > 0 ? '#975665' : '#695067';
    const tower = (a, b, r, spire, flag) => {
      rect(shade, a - r, b, 2 * r, 172 - b);
      rect(sunny, a + r * 0.2, b, r * 0.8, 154 - b);
      rect('#ec946c', a + r - 0.9, b, 1, 152 - b);
      rect('#342b43', a - r - 2, b - 5, 2 * r + 4, 8);
      rect('#ed936e', a + 0.7, b - 2, r + 1.6, 1);
      if (spire) {
        poly('#292742', [
          a - r - 4,
          b - 4,
          a - r * 0.55,
          b - 14,
          a,
          b - spire,
          a + r * 0.58,
          b - 14,
          a + r + 4,
          b - 4,
        ]);
        poly(sunny, [a, b - spire, a + r * 0.58, b - 14, a + r + 4, b - 4, a + 3, b - 6]);
        rect(shade, a - 0.85, b - spire - 10, 1.7, 12);
        if (flag) {
          const m = b - spire - 10;
          poly(sign > 0 ? '#ad3444' : '#205f70', [
            a,
            m,
            a + 14,
            m + 1,
            a + 30,
            m - 1,
            a + 39,
            m + 3,
            a + 24,
            m + 4,
            a + 33,
            m + 9,
            a + 11,
            m + 11,
            a,
            m + 8,
          ]);
          rect('#ecc17f', a - 1, m - 3, 2.5, 2.5);
        }
      } else for (let k = a - r - 2; k < a + r; k += 7) rect(shade, k, b - 10, 4, 6);
      for (let k = b + 11; k < 137; k += 17) {
        rect('#221d30', a - r * 0.55, k, 2.7, 8);
        rect('#221d30', a + r * 0.5, k, 2.7, 7);
        if (rand() < 0.68) {
          rect('#ffe9a8', a - r * 0.55, k, 2.7, 6);
          glow(a - r * 0.55, k + 2, 8, '#ff994e87', '#ffa14d00');
        }
      }
    };
    tower(-53, 42, 10, 43);
    tower(-19, 20, 20, 0);
    tower(-8, 1, 12, 62, true);
    tower(19, 41, 14, 41);
    tower(43, 57, 7, 42);
    tower(-34, 54, 10, 33);
    tower(-3, 65, 16, 0);
    tower(32, 95, 32, 0);
    tower(70, 70, 10, 0);
    tower(-68, 72, 13, 0);
    poly(shade, [-101, 112, -92, 88, -77, 85, -70, 97, 63, 98, 105, 106, 113, 186, -101, 186]);
    c.restore();
  }
  // Distant cliffs obscure the base of the castles.
  citadel(162, 91, 0.87, 1);
  citadel(1042, 117, 0.69, -1);
  ridge(
    [
      0, 157, 59, 164, 100, 154, 166, 153, 218, 169, 267, 201, 315, 219, 482, 274, 679, 298, 874, 219, 911,
      210, 976, 178, 1023, 176, 1107, 165, 1200, 119,
    ],
    band(137, 345, ['#292b46', '#684867', '#bd8582']),
    '#e2a07b34',
    4,
  );
  // Fir silhouettes, with uneven snow-catching tips.
  function fir(x, y, size, shade, rim) {
    const s = size * 0.2;
    const left = [],
      right = [];
    for (let i = 1; i < 9; i++) {
      const width = ((s * (i + 2)) / 10) * (0.72 + rand() * 0.55),
        v = y - size + size * i * 0.107;
      left.push(x - width * 0.44, v - size * 0.125, x - width, v);
      right.unshift(x + width, v + size * 0.02, x + width * 0.45, v - size * 0.103);
    }
    rect(shade, x - s * 0.079, y - size * 0.31, s * 0.148, size * 0.32);
    poly(shade, [x, y - size, ...left, x, y - size * 0.17, ...right]);
    if (rim)
      for (let i = 1; i < 9; i++) {
        const j = i * 4 - 2;
        poly(rim, [
          left[j],
          left[j + 1],
          left[j - 2],
          left[j - 1],
          left[j] + s * 0.5,
          left[j + 1] - size * 0.025,
        ]);
      }
  }
  for (let pass = 0; pass < 3; pass++) {
    const color = ['#624f68', '#3e415a', '#243346'][pass];
    const base = 209 + pass * 39;
    const trace = [];
    for (let x = 0; x <= 1200; x += 6) {
      const y = base + Math.sin(x / 47 + pass) * 14 + 143 * Math.sin((Math.PI * x) / 1200) + rand() * 12;
      trace.push(x, y);
      fir(x, y + 6, 15 + rand() * (30 + pass * 19), color);
    }
    poly(color, [...trace, 1200, 1000, 0, 1000]);
  }
  // Near ravine walls, hazy stone and deep pines frame the playing surface.
  for (let side = 0; side < 2; side++) {
    c.save();
    if (side) {
      c.translate(1200, 0);
      c.scale(-1, 1);
    }
    ridge(
      [0, 226, 45, 273, 94, 290, 132, 374, 180, 457, 258, 466, 450, 780, 602, 870],
      band(200, 800, ['#1b293d', '#273b48', '#101b28']),
      '#c3816a25',
      9,
    );
    for (let i = 0; i < 30; i++) {
      const x = rand() * 211;
      fir(x, 357 + x * 1.08 + rand() * 130, 88 + rand() * 167, '#102031', '#b76f4e3d');
    }
    for (let i = 0; i < 28; i++) {
      const y = 462 + rand() * 474;
      fir(rand() * 148 - 23, y, 120 + rand() * 191, '#0d1726', '#58635947');
    }
    c.restore();
  }
  rect(band(760, 1000, ['#0b121900', '#09101b']), 0, 760, 1200, 240);
  for (let i = 0; i < 230; i++) {
    const x = rand() * 1200,
      y = 951 + rand() * 91,
      s = rand() * 42 + 7;
    poly('#101923', [
      x - s,
      y + 8,
      x - s * 0.6,
      y - s * 0.26,
      x + s * 0.22,
      y - s * 0.4,
      x + s,
      y + 4,
      x,
      y + s,
    ]);
    poly('#36404a8c', [
      x - s,
      y + 8,
      x - s * 0.6,
      y - s * 0.26,
      x + s * 0.22,
      y - s * 0.4,
      x + s * 0.26,
      y - s * 0.33,
      x - s * 0.43,
      y - s * 0.16,
    ]);
  }
  for (let i = 0; i < 68; i++) {
    const x = i < 32 ? (i % 2 ? 1200 : 0) + (rand() - 0.5) * 238 : rand() * 1200,
      y = i < 32 ? 340 + rand() * 666 : 944 + rand() * 54;
    const r = rand() * 2 + 0.7;
    glow(x, y, r * 4, '#ff963382', '#ff821800');
    rect('#ffcf7fb5', x, y, r, r * 1.4);
  }
  c.restore();
}
