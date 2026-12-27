import { figure } from './figures.js';
import { fight, travel } from './motion.js';
import { landscape } from '../landscape.js';
import { index, check, capture } from '../../rules.ts';

// Geometry and raster caches belong to this board. A different game can
// be previewed in the same document without changing the active camera.
export function create(root, flip = false, faceToFace = false) {
  const canvas = root.querySelector('canvas.game');
  const c = canvas.getContext('2d');
  if (!c) throw new Error('2D canvas unavailable');
  const sprites = new Map();
  let destroyed = false;
  // This involution converts between screen tile and canonical game index.
  // Moves, attack checks, en passant and castling stay in game coordinates.
  const orient = (i) => (flip && i >= 0 ? 63 - i : i);
  let W, H, L, T, B, D, dpr, bg, tiles;
  const selectedColor = '#ffbb54';
  const lerp = (a, b, v) => a + (b - a) * v,
    clamp = (t) => Math.max(0, Math.min(1, t));
  const S = (t) => ((t = clamp(t)), t * t * (3 - 2 * t));
  function at(x, y) {
    if (faceToFace) return [W / 2 + ((x - 4) * L) / 8, T + (B * y) / 8];
    const z = y / 8,
      k = 0.75 + 0.25 * z;
    return [W * 0.5 + ((x - 4) * L * k) / 8, T + B * z * (0.8 + 0.2 * z)];
  }
  function point(index) {
    const i = orient(index);
    return at((i % 8) + 0.5, (i >> 3) + 0.59);
  }
  const width = (y) => (L * (faceToFace ? 1 : 0.75 + (0.25 * y) / 8)) / 8;
  const tileWidth = (i) => width((orient(i) >> 3) + 0.5);
  const poly = (g, pts, fill, line, lw = 1) => {
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x, y);
    g.closePath();
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (line) {
      g.strokeStyle = line;
      g.lineWidth = lw;
      g.stroke();
    }
  };
  function quad(x, y, w = 1, h = 1) {
    return [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)];
  }
  function ellipse(g, x, y, a, b, fill) {
    g.beginPath();
    g.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }
  function ramp(g, y, h, ...colors) {
    let a = g.createLinearGradient(0, y, 0, y + h);
    colors.forEach((s, i) => a.addColorStop(i / (colors.length - 1), s));
    return a;
  }
  function table(g) {
    let rand = 7412;
    const random = () => (rand = (Math.imul(1664525, rand) + 1013904223) >>> 0) / 4294967296;
    const s = L / 800;
    function border(d, col, line, y = 0) {
      poly(
        g,
        quad(-d, -d, 8 + d * 2, 8 + d * 2).map(([x, z]) => [x, z + y * s]),
        col,
        line,
        s * 1.5,
      );
    }
    g.save();
    g.shadowColor = '#080c19df';
    g.shadowBlur = 32 * s;
    g.shadowOffsetY = 10 * s;
    border(0.31, '#171828', '#28131a', 13);
    g.restore();
    border(0.315, '#322733', '#160f19', 10);
    border(0.3, '#ad6c3c', '#e2954a', 7);
    border(0.32, '#241b26', '#110e17', 5);
    border(0.31, '#c08b56', '#f7cf85');
    border(0.275, '#442e2a', '#342336');
    border(0.25, ramp(g, T, B, '#513834', '#34282e', '#382729'), '#a06e42');
    border(0.048, '#bd8240', '#edbd71');
    border(0.02, '#503426', '#2d2529');
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        const light = (i + j) % 2 === 0,
          p = quad(i, j),
          y = p[0][1],
          dy = p[3][1] - y;
        const grad = light
          ? ramp(g, y, dy, '#f6d59f', '#e7c290', '#c59b71')
          : ramp(g, y, dy, '#617071', '#4c575d', '#35424e');
        poly(g, p, grad, '#292530', 1.5 * s);
        g.save();
        g.clip();
        for (let k = 0; k < 85; k++) {
          let a = random(),
            b = random(),
            [x, y] = at(i + a, j + b);
          g.fillStyle = random() < 0.5 ? '#ffeda91c' : '#20182d18';
          g.fillRect(x, y, (1 + random() ** 4 * 13) * s, (0.4 + random() * 1.4) * s);
        }
        for (let k = 0; k < 5; k++) {
          let a = random(),
            b = random();
          poly(
            g,
            [
              at(i + a - 0.45, j + b + 0.15),
              at(i + a, j + b),
              at(i + a + 0.2, j + b - 0.15),
              at(i + a + 0.32, j + b - 0.18),
              at(i + a + 0.18, j + b - 0.17),
              at(i + a, j + b - 0.02),
            ],
            '#fff1bf0d',
          );
        }
        g.restore();
        poly(g, [p[3], p[0], p[1], at(i + 0.98, j + 0.025), at(i + 0.025, j + 0.025)], '#ffefce4a');
        poly(g, [p[1], p[2], p[3], at(i + 0.975, j + 0.95)], '#28192744');
      }
    g.font = 'bold ' + Math.max(10, 14 * s) + 'px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffdc99';
    for (let i = 0; i < 8; i++) {
      g.fillText('abcdefgh'[flip ? 7 - i : i], ...at(i + 0.5, 8.15));
      g.fillText(flip ? 1 + i : 8 - i, ...at(-0.15, i + 0.53));
    }
    for (let i of [-0.15, 8.15])
      for (let j of [-0.15, 8.15]) {
        let [x, y] = at(i, j);
        for (let d of [12, 7, 4])
          poly(
            g,
            [
              [x - d * s, y],
              [x, y - d * s * 0.7],
              [x + d * s, y],
              [x, y + d * s * 0.7],
            ],
            d === 7 ? '#6a402d' : '#ffcb74',
            '#5e332b',
            s,
          );
      }
  }
  function sheet(w, h, r, paint) {
    const el = canvas.ownerDocument.createElement('canvas');
    el.width = Math.ceil(w * r);
    el.height = Math.ceil(h * r);
    const g = el.getContext('2d');
    g.scale(r, r);
    paint(g, w, h);
    return el;
  }

  function dispose(sheet) {
    if (sheet) sheet.width = sheet.height = 0;
  }
  function destroy() {
    destroyed = true;
    dispose(bg);
    dispose(tiles);
    for (const sprite of sprites.values()) dispose(sprite);
    sprites.clear();
    bg = tiles = undefined;
    dispose(canvas);
  }
  function paintTiles() {
    dispose(tiles);
    tiles = sheet(W, H, Math.max(dpr, Math.min(2.5, 2370 / W)), table);
  }
  function setFlip(value) {
    if (flip === value || destroyed) return;
    flip = value;
    if (bg) paintTiles();
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (destroyed || !w || !h) return;
    const ratio = Math.min(canvas.ownerDocument.defaultView?.devicePixelRatio || 1, 2, 2500 / Math.max(w, h));
    if (W === w && H === h && ratio === dpr) return;
    W = w;
    H = h;
    dpr = ratio;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    L = Math.min(W * 0.906, H * 1.15);
    // Leave space between ranks for the mitres and crowns, including on small phones.
    B = Math.min(H * 0.775, L * 1.04);
    T = faceToFace ? (H - B) / 2 : Math.max(H - B - L * 0.073, Math.min((H - B) * 0.625, H - B - L * 0.065));
    D = L / 800;
    dispose(bg);
    bg = sheet(W, H, dpr, landscape);
    paintTiles();
  }
  function hit(x, y, board, targets = []) {
    if (!bg) return -1;
    const row = faceToFace ? (8 * (y - T)) / B : 20 * (Math.sqrt(0.64 + (0.8 * (y - T)) / B) - 0.8);
    const file = Math.floor(4 + (x - W / 2) / width(row));
    const tile = row >= 0 && row < 8 && file >= 0 && file < 8 ? orient(Math.floor(row) * 8 + file) : -1;
    if (targets.includes(tile)) return tile;
    // Preserve the center of an occupied square when a tall rear piece
    // would otherwise be obscured by a crown on the next rank.
    if (tile >= 0 && board[tile] !== '.' && Math.abs((row % 1) - 0.5) < 0.2) return tile;
    // The heads and upper bodies extend into the next rank. Prefer the visible torso there.
    const col = (j) => Math.floor(4 + (x - W / 2) / width(j + 0.5));
    for (let j = 7; j >= 0; j--) {
      let i = col(j);
      if (i < 0 || i > 7) continue;
      const n = orient(j * 8 + i),
        [px, py] = point(n),
        u = width(j + 0.5),
        pc = board[n];
      if (
        pc !== '.' &&
        Math.abs(x - px) < u * 0.26 &&
        y >= py - u * (pc.toLowerCase() === 'p' ? 0.54 : 0.69) &&
        y < py + u * 0.08
      )
        return n;
    }
    return tile;
  }
  function highlight(i, color, stroke, inset = 0.035) {
    if (i < 0) return;
    i = orient(i);
    poly(
      c,
      quad((i % 8) + inset, (i >> 3) + inset, 1 - inset * 2, 1 - inset * 2),
      color,
      stroke,
      Math.max(1.8, 3 * D),
    );
  }
  function shadow(x, y, w, opacity = 1) {
    c.save();
    c.globalAlpha *= opacity;
    for (let i = 0; i < 4; i++)
      ellipse(c, x, y + w * 0.016, w * (0.36 - i * 0.038), w * (0.133 - i * 0.017), '#120f2180');
    c.restore();
  }
  function actor(piece, x, y, dir, pose = {}, scale = 1, cache = false) {
    const size = scale * (pose.scale ?? 1);
    if (size <= 0.001) return;
    c.save();
    c.globalAlpha *= clamp(pose.alpha ?? 1);
    c.translate(x, y);
    c.rotate(pose.lean || 0);
    c.scale(dir * size, size);
    if (cache) {
      if (!sprites.has(piece))
        sprites.set(
          piece,
          sheet(180, 166, 2, (g) => {
            g.translate(90, 144);
            figure(g, piece, { time: 0 });
          }),
        );
      c.drawImage(sprites.get(piece), -90, -144, 180, 166);
    } else figure(c, piece, pose);
    c.restore();
  }
  function frame(p, chosen, targets, last, hover, keyboard, anim, camera, hint) {
    if (!bg) return;
    const board = p.board;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.drawImage(bg, 0, 0, W, H);
    const m = anim?.m,
      a = m ? index(m) : -1,
      b = m ? index(m.slice(2)) : -1,
      pc = board[a],
      take = m && capture(p, m);
    const victim = take ? (board[b] === '.' ? b + (p.turn ? -8 : 8) : b) : -1;
    const castle = m && pc.toLowerCase() === 'k' && Math.abs(b - a) === 2,
      rook = castle ? (a < b ? a + 3 : a - 4) : -1;
    const [x, y] = point(b),
      u = tileWidth(b),
      t = anim?.progress || 0,
      meet = 0.28,
      finish = 0.89;
    const battle = take ? S((t - 0.065) / 0.235) * (1 - S((t - 0.865) / 0.135)) : 0;
    const z = battle * S(camera);
    const zoom = 1 + (Math.min(W / 3.24, H / 2.88) / u - 1) * z;
    c.save();
    c.translate(lerp(x, W / 2, z), lerp(y, H * 0.635, z));
    c.scale(zoom, zoom);
    c.translate(-x, -y);
    c.drawImage(tiles, 0, 0, W, H);
    if (hint && !m) {
      const origin = index(hint),
        to = index(hint.slice(2));
      highlight(origin, '#ffb5545c', '#ffcf6d');
      highlight(to, '#ff872851', '#ffba4d');
      const [xx, yy] = point(to),
        w = tileWidth(to);
      ellipse(c, xx, yy, w * 0.43, w * 0.19, '#ffc75d');
      ellipse(c, xx, yy, w * 0.37, w * 0.14, '#713a23');
    }
    if (last && !m) {
      for (const i of [index(last), index(last.slice(2))]) highlight(i, '#ffb42842', '#f3bb68');
    }
    if (check(p) && !m) highlight(board.indexOf(p.turn ? 'k' : 'K'), '#df262697', '#ffc690');
    if (m) highlight(b, '#ffe1964d', '#ffe192');
    if (!m && hover >= 0) highlight(hover, '#ffffdf20', keyboard ? '#fff' : '#ffe0b2');
    if (chosen >= 0 && !m) {
      highlight(chosen, '#e88c297a', selectedColor);
      for (let dest of targets) {
        if (board[dest] !== '.') {
          highlight(dest, '#da582737', '#ffbd53');
          continue;
        }
        const [cx, cy] = point(dest),
          r = tileWidth(dest);
        ellipse(c, cx, cy, r * 0.135, r * 0.101, '#2b1e29cc');
        ellipse(c, cx, cy, r * 0.09, r * 0.068, '#ffcd6e');
      }
    }
    for (let slot = 0; slot < 64; slot++) {
      const i = orient(slot);
      const f = board[i];
      if (f === '.' || i === a || i === victim || i === rook) continue;
      const [px, py] = point(i),
        w = tileWidth(i);
      c.save();
      if (battle > 0) {
        const inFront = Math.abs(px - x) < u * 1.34 && py > y + 0.18 * u && py < y + u * 1.65;
        const behind = Math.abs(px - x) < u * 1.34 && py <= y + 0.18 * u && py > y - u * 1.42;
        c.globalAlpha = 1 - battle * (inFront ? 0.87 : behind ? 0.14 : 0);
      }
      shadow(px, py, w, 0.72);
      const raised = i === chosen && !m;
      actor(
        f,
        px,
        py - (raised ? w * 0.095 : 0),
        f === f.toUpperCase() ? 1 : -1,
        {},
        (w / 100) * (raised ? 1.02 : 0.91),
        true,
      );
      c.restore();
    }
    if (!m) {
      for (const d of targets)
        if (board[d] !== '.') {
          const [px, py] = point(d),
            w = tileWidth(d);
          c.lineWidth = Math.max(2, w * 0.043);
          c.strokeStyle = '#ffcc67';
          c.beginPath();
          c.ellipse(px, py, w * 0.41, w * 0.157, 0, 0, Math.PI * 2);
          c.stroke();
        }
      c.restore();
      return;
    }
    const [ax] = point(a),
      facing = ax > x + 0.1 ? -1 : ax < x - 0.1 ? 1 : p.turn ? -1 : 1;
    if (take) {
      c.fillStyle = 'rgba(12,14,29,' + battle * 0.49 + ')';
      c.fillRect(-W, -H, 3 * W, 3 * H);
      const halo = c.createRadialGradient(x, y, 0, x, y, 1.35 * u);
      halo.addColorStop(0, 'rgba(255,222,140,' + z * 0.37 + ')');
      halo.addColorStop(1, 'rgba(255,195,95,0)');
      c.fillStyle = halo;
      c.fillRect(x - u * 2, y - u * 2, u * 4, u * 4);
    }
    if (!take || t < meet) {
      const v = take ? t / meet : t;
      const walk = (piece, from, to, delay = 0) => {
        const [sx, sy] = point(from),
          [tx, ty] = point(to),
          dist = Math.hypot((to % 8) - (from % 8), (to >> 3) - (from >> 3)),
          q = clamp((v - delay) / (1 - delay));
        const po = travel(piece, q, dist),
          k = po.progress ?? q,
          sz = lerp(tileWidth(from), tileWidth(to), k) / 100;
        const xx = lerp(sx, tx - (take ? facing * u * 0.49 : 0), k),
          yy = lerp(sy, ty, k);
        shadow(xx, yy, sz * 100, 0.68);
        const dir = from === rook ? -facing : facing,
          home = piece === piece.toUpperCase() ? 1 : -1;
        const turn = S(q / 0.12) * (take ? 1 : 1 - S((q - 0.87) / 0.13));
        actor(
          piece,
          xx,
          yy - (po.lift || 0) * sz,
          lerp(home, dir, turn),
          { ...po, time: q, lean: (po.lean || 0) * dir },
          sz * (0.91 + (take ? 0.09 * k : 0)),
        );
      };
      if (take) {
        const [vx, vy] = point(victim),
          k = S((v - 0.28) / 0.72);
        const dx = lerp(vx, x + facing * u * 0.31, k),
          dy = lerp(vy, y, k);
        shadow(dx, dy, u, 0.7);
        actor(
          board[victim],
          dx,
          dy,
          lerp(p.turn ? 1 : -1, -facing, S((v - 0.35) / 0.28)),
          { time: v, guard: 0.3 * Math.sin(k * Math.PI) },
          (u / 100) * (0.91 + 0.09 * k),
        );
      }
      if (castle) walk(board[rook], rook, (a + b) / 2, 0.22);
      walk(pc, a, b);
    } else {
      c.save();
      c.translate(x, y);
      c.scale((facing * u) / 100, u / 100);
      const f = clamp((t - meet) / (finish - meet));
      fight(c, pc, board[victim], f, (piece, xx, yy, dir, po = {}) => {
        shadow(xx, 0, 92 * (po.scale ?? 1), 0.7 * (po.alpha ?? 1));
        actor(
          piece,
          xx,
          yy,
          lerp(dir, (p.turn ? -1 : 1) * facing, S((t - 0.918) / 0.075)),
          { time: f * 3.8, ...po },
          1 - 0.09 * S((t - finish) / 0.11),
        );
      });
      c.restore();
    }
    c.restore();
  }

  return { resize, setFlip, frame, hit, destroy };
}
