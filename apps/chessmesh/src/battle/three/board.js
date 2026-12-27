import { renderer, view } from './render.js';
import { table } from './table.js';
import { model } from './models.js';
import { travel, fight } from './motion.js';
import { landscape } from '../landscape.js';
import { capture, index, check } from '../../rules.ts';
const { sin, cos, PI, atan2, abs, min, max, hypot } = Math;
const mix = (a, b, t) => a + (b - a) * t,
  clamp = (t) => max(0, min(1, t)),
  ease = (t) => ((t = clamp(t)), t * t * (3 - 2 * t));
const turn = (a, b, t) => a + atan2(sin(b - a), cos(b - a)) * t;
const point = (i) => [(i % 8) - 3.5, (i >> 3) - 3.5];
// Show the horse in profile and turn the other pieces slightly towards the centre.
const poseYaw = (piece, x) => {
  const white = piece === piece.toUpperCase();
  const inward = (x < 0 ? 1 : -1) * (white ? -1 : 1);
  return (white ? PI : 0) + inward * (piece.toUpperCase() === 'N' ? 1.46 : 0.14);
};

// Render canonical chess coordinates from either end of the table. No game
// state is transformed when a player flips the board or orbits the camera.
export function create(root, flip = false, faceToFace = false) {
  const canvas = root.querySelector('canvas.game');
  const sky = root.querySelector('canvas.sky');
  const hud = root.querySelector('canvas.labels');
  const ctx = hud.getContext('2d');
  const background = sky.getContext('2d');
  if (!ctx || !background) throw new Error('Canvas unavailable');
  let g = renderer(canvas);
  let W = 0,
    H = 0,
    base;
  let home = flip ? PI : 0,
    orbit = home,
    pitchOffset = 0,
    dolly = 1;
  let origin = home,
    previousMove,
    previousProgress = 0;
  function setFlip(black) {
    const next = black ? PI : 0;
    orbit += next - home;
    origin += next - home;
    home = next;
  }
  function setCamera(yaw, el, step = 1, reset = false) {
    orbit = reset ? home : orbit + yaw;
    pitchOffset = reset ? 0 : Math.min(0.55, Math.max(-0.55, pitchOffset + el));
    dolly = reset ? 1 : max(0.8, min(2.1, dolly * step));
    return abs(orbit - home) + abs(pitchOffset) + abs(dolly - 1) >= 0.001;
  }
  function destroy() {
    if (!g) return;
    g.destroy();
    // Release backing stores immediately when switching views on a phone.
    for (const el of [canvas, sky, hud]) el.width = el.height = 0;
    g = null;
    base = null;
  }
  function resize() {
    if (!g) return;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    const D = min(canvas.ownerDocument.defaultView?.devicePixelRatio || 1, 2, 1720 / max(width, height));
    const pixelsX = Math.round(width * D),
      pixelsY = Math.round(height * D);
    if (W === width && H === height && canvas.width === pixelsX && canvas.height === pixelsY) return;
    W = width;
    H = height;
    base = null;
    if (!W || !H) return;
    for (const el of [canvas, sky, hud]) {
      el.width = pixelsX;
      el.height = pixelsY;
    }
    background.setTransform(D, 0, 0, D, 0, 0);
    landscape(background, W, H);
    ctx.setTransform(D, 0, 0, D, 0, 0);
  }
  function screen(camera, x, y, z) {
    let [u, v, d] = camera.project(x, y, z);
    return [W * u, H * v, d];
  }
  function setup() {
    const aspect = W / H,
      dist = faceToFace ? 16 : 32;
    const pitch = max(0.41, min(1.435, (aspect < 0.87 ? 1.036 : 0.89) + pitchOffset));
    // A centred orthographic camera keeps the same physical squares under
    // either player's fingers. Pieces retain real depth and the orbit control.
    const target = [0, faceToFace ? 0 : 0.4, 0];
    const test = view(orbit, pitch, target, dist, 1, aspect, 0, faceToFace);
    let bound = 0,
      top = 0,
      bottom = 0;
    for (let x of [-1, 1])
      for (let z of [-1, 1])
        for (let h of [-0.46, 0, 1.28]) {
          let k = h > 0 ? 3.81 : 4.36;
          const [u, v] = test.project(k * x, h, k * z);
          bound = max(bound, abs(u - 0.5));
          top = max(top, 0.5 - v);
          bottom = max(bottom, v - 0.5);
        }
    if (faceToFace) {
      const span = (2 * max(bound, top, bottom)) / (0.965 * dolly);
      const camera = view(orbit, pitch, target, dist, span, aspect, 0, true);
      return { camera, dist, pitch, span, target, shift: 0 };
    }
    let head = aspect > 1.88 ? min(0.1, 45 / H) : min(0.138, max(0.116, 75 / H));
    let foot = 0.045;
    let span = max((bound * 2) / 0.965, (top + bottom) / (1 - head - foot)) / dolly;
    const spare = 1 - head - foot - (top + bottom) / span;
    const shift = 1 - 2 * (head + top / span + spare * 0.57);
    const camera = view(orbit, pitch, target, dist, span, aspect, shift);
    return { camera, dist, pitch, span, target, shift };
  }
  function hit(x, y, board, targets = []) {
    if (!base) return -1;
    const cam = base.camera;
    const unit = (depth) => (H / base.span) * (faceToFace ? 1 : base.dist / depth);
    // Perspective-correct tile test with a second pass for bodies above the board.
    const inTile = (i) => {
      const [px, pz] = point(i);
      let sign = 0;
      const corners = [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ].map(([a, b]) => screen(cam, px + a, 0, pz + b));
      for (let j = 0; j < 4; j++) {
        const [x1, y1] = corners[j],
          [x2, y2] = corners[(j + 1) % 4],
          s = Math.sign((x - x1) * (y2 - y1) - (y - y1) * (x2 - x1));
        if (sign && s && s !== sign) return false;
        if (s) sign = s;
      }
      return true;
    };
    let i = 0;
    for (; i < 64 && !inTile(i); i++);
    if (targets.includes(i)) return i;
    if (i < 64 && board[i] !== '.') {
      const [tx, tz] = point(i),
        [u, v, d] = screen(cam, tx, 0, tz);
      if (hypot(x - u, y - v) < 0.29 * unit(d)) return i;
    }
    let closest = -1,
      depth = Infinity;
    for (let j = 0; j < 64; j++)
      if (board[j] !== '.') {
        const [a, b] = point(j),
          [u, v, d] = screen(cam, a, 0, b),
          [r, s] = screen(cam, a, board[j].toUpperCase() === 'P' ? 0.75 : 1, b);
        const t = clamp(((x - u) * (r - u) + (y - v) * (s - v)) / max(1, (r - u) ** 2 + (s - v) ** 2));
        if (
          d < depth &&
          hypot(x - mix(u, r, t), y - mix(v, s, t)) < 0.255 * unit(d)
        ) {
          closest = j;
          depth = d;
        }
      }
    return closest >= 0 ? closest : i === 64 ? -1 : i;
  }
  function coordinates(cam, strength) {
    ctx.clearRect(0, 0, W, H);
    if (strength <= 0) return;
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + max(9, min(16, (H / base.span) * 0.15)) + 'px system-ui';
    ctx.fillStyle = '#ffe2a6';
    ctx.strokeStyle = '#201722';
    ctx.lineWidth = 2.5;
    const left = cos(orbit) > 0 ? -4.16 : 4.16;
    function write(x, z, label) {
      const [u, v] = screen(cam, x, 0.024, z);
      ctx.strokeText(label, u, v);
      ctx.fillText(label, u, v);
    }
    for (let j = 0; j < 8; j++) {
      write(j - 3.5, -left, 'abcdefgh'[j]);
      write(left, j - 3.5, 8 - j);
    }
    ctx.restore();
  }
  function mark(i, color, kind = 'frame') {
    if (i < 0) return;
    const [x, z] = point(i);
    if (kind === 'target') {
      g.cyl(x, 0.014, z, 0.31, 0.018, 0.31, '#2d2330');
      g.cyl(x, 0.029, z, 0.21, 0.016, 0.21, color);
    } else if (kind === 'ring') {
      g.ring(x, 0.032, z, 0.88, 0.049, 0.88, color);
    } else {
      for (let s of [-1, 1]) {
        g.box(x + 0.46 * s, 0.022, z, 0.044, 0.026, 0.958, color);
        g.box(x, 0.022, z + s * 0.46, 0.958, 0.026, 0.044, color);
      }
    }
  }
  function actor(piece, x, y, z, yaw, pose = {}, layer = 3) {
    const scale = pose.scale ?? 1;
    if (scale < 0.005) return;
    g.layer = layer;
    g.alpha = pose.alpha ?? 1;
    g.push(x, y, z, pose.lean || 0, yaw, 0, scale);
    model(g, piece, { ...pose, flip: home !== 0 });
    g.pop();
    g.alpha = 1;
    g.layer = 0;
  }
  function frame(p, chosen, targets, last, hover, keyboard, anim, zoom = 1, hint = null) {
    if (!W || !H || !g) return;
    const m = anim?.m,
      board = p.board,
      a = m ? index(m) : -1,
      b = m ? index(m.slice(2)) : -1;
    const f = board[a],
      take = m && capture(p, m),
      victim = take ? (board[b] === '.' ? b + (p.turn ? -8 : 8) : b) : -1;
    const rook = m && f.toUpperCase() === 'K' && abs(b - a) === 2 ? (a < b ? a + 3 : a - 4) : -1;
    const [x, z] = point(b),
      [sx, sz] = point(a),
      t = anim?.progress || 0,
      meet = 0.3,
      finish = 0.884;
    const battle = take ? ease((t - 0.068) / 0.25) * (1 - ease((t - 0.855) / 0.145)) : 0;
    const focus = battle * ease(zoom),
      phase = clamp((t - meet) / (finish - meet));
    base = setup();
    const { camera, dist, pitch, span, target, shift } = base;
    const yaw = orbit + focus * (0.26 - 0.49 * phase);
    // The automatic camera tracks the moving combatants and eases back to the player's orbit.
    const closeSpan = max(2.55, (3.04 * H) / W);
    const cam =
      focus <= 0
        ? camera
        : view(
            yaw,
            mix(pitch, 0.29 + 0.042 * cos(phase * PI), focus),
            [x * focus, mix(target[1], 0.57, focus), z * focus],
            faceToFace ? dist : mix(dist, 4.64, focus),
            mix(span, closeSpan, focus),
            W / H,
            mix(shift, -0.036, focus),
            faceToFace,
          );
    // Lock the duel axis while the user rotates the camera.
    if (!m || m !== previousMove || t < previousProgress) origin = orbit;
    previousMove = m;
    previousProgress = t;
    const angle = origin,
      axisX = cos(angle),
      axisZ = -sin(angle);
    const side = (sx - x) * axisX + (sz - z) * axisZ > 0 ? -1 : 1;
    const rot = angle + (side < 0 ? PI : 0);
    g.start();
    table(g);
    if (!m) {
      if (last) {
        mark(index(last), '*#ffa331');
        mark(index(last.slice(2)), '*#ffa331');
      }
      if (hint) {
        mark(index(hint), '+#ff9c2b');
        mark(index(hint.slice(2)), '+#ff9c2b', 'ring');
      }
      if (check(p)) mark(board.indexOf(p.turn ? 'k' : 'K'), '+#ff1732', 'ring');
      if (hover >= 0) mark(hover, keyboard ? '+#fffefc' : '+#ffda94');
      if (chosen >= 0) {
        mark(chosen, '+#ff932a');
        mark(chosen, '+#ff9d2b', 'ring');
        for (let i of targets) mark(i, '+#ffa62a', board[i] === '.' ? 'target' : 'ring');
      }
    } else mark(b, '*#ffae3e');
    for (let i = 0; i < 64; i++) {
      if (i === a || i === victim || i === rook || board[i] === '.') continue;
      const [px, pz] = point(i),
        pc = board[i];
      let visible = 1;
      if (focus > 0) {
        const lateral = abs((px - x) * cos(yaw) - (pz - z) * sin(yaw)),
          ahead = (px - x) * sin(yaw) + (pz - z) * cos(yaw);
        if (ahead > 0.42 && ahead < 5 && lateral < 1.48) visible = 1 - ease(focus / 0.81);
        else if (ahead > -0.6 && lateral < 1.36) visible = 1 - ease((focus - 0.19) / 0.76);
      }
      if (visible > 0.005)
        actor(
          pc,
          px,
          chosen === i ? 0.095 : 0,
          pz,
          poseYaw(pc, px),
          { alpha: visible, guard: chosen === i ? 0.43 : 0 },
          2,
        );
    }
    if (m) {
      const walk = (piece, from, to, delay = 0) => {
        const [X, Z] = point(from),
          [tx, tz] = point(to),
          dist = hypot(tx - X, tz - Z);
        const v = clamp(((take ? t / meet : t) - delay) / (1 - delay)),
          pose = travel(piece, v, dist),
          q = pose.progress;
        let dir = turn(poseYaw(piece, X), atan2(tx - X, tz - Z), ease(v / 0.2));
        dir = turn(dir, take ? rot + PI / 2 : poseYaw(piece, tx), ease((v - 0.69) / 0.31));
        actor(
          piece,
          mix(X, tx - (take ? 0.52 * cos(rot) : 0), q),
          pose.lift,
          mix(Z, tz + (take ? 0.52 * sin(rot) : 0), q),
          dir,
          pose,
        );
      };
      if (!take || t < meet) {
        if (take) {
          const [vx, vz] = point(victim),
            u = ease((t - 0.09) / 0.21);
          actor(
            board[victim],
            mix(vx, x + 0.36 * cos(rot), u),
            0,
            mix(vz, z - 0.36 * sin(rot), u),
            turn(poseYaw(board[victim], vx), rot - PI / 2, u),
            { guard: 0.47 * sin(u * PI) },
          );
        }
        if (rook >= 0) walk(board[rook], rook, (a + b) / 2, 0.26);
        walk(f, a, b);
      } else {
        g.push(x, 0, z, 0, rot);
        fight(g, f, board[victim], phase, (piece, X, Y, Z, dir, pose) => {
          actor(piece, X, Y, Z, turn(dir, poseYaw(piece, x) - rot, ease((t - finish) / (1 - finish))), pose);
        });
        g.pop();
      }
    }
    const flash = take ? max(0, 1 - abs(phase - 0.56) * 11) : 0;
    g.render(cam, [x, z, battle, flash]);
    coordinates(cam, clamp(1 - focus * 4));
  }

  return { resize, frame, hit, setCamera, setFlip, destroy };
}
