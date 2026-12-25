// Software-rendered solid meshes. World Y is up. Draw the distant triangles first.
type V = [number, number, number];
type Face = { points: V[]; depth: number; paint: string };
const tau = Math.PI * 2;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
function shade(color: number, k: number) {
  return 'rgb(' + [16, 8, 0].map((shift) => Math.round(((color >> shift) & 255) * k)).join(',') + ')';
}
export function stage(canvas: HTMLCanvasElement, t: number, attacker: string, victim: string, mini = false) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const scale = mini ? 1 : canvas.width / 480;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const faces: Face[] = [];
  const yaw = 0.24 * Math.sin(t * 4 - 0.5),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  function project(x: number, y: number, z: number): V {
    const d = z * c + x * s,
      k = 550 / (550 - d);
    if (mini) return [72 + (x * c - z * s) * k, 130 + (-y + d * 0.24) * k, d];
    return [240 + (x * c - z * s) * k, 86 + (46 - y + d * 0.24) * k, d];
  }
  function face(points: V[], paint: string) {
    faces.push({ points, paint, depth: points.reduce((n, p) => n + p[2], 0) / points.length });
  }
  if (!mini) {
    const sky = ctx.createLinearGradient(0, 0, 0, 154);
    sky.addColorStop(0, '#482842');
    sky.addColorStop(0.6, '#ffaf58');
    sky.addColorStop(1, '#5e3744');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 480, 178);
    ctx.fillStyle = '#ffe3a7';
    ctx.beginPath();
    ctx.arc(208, 67, 34, 0, tau);
    ctx.fill();
    for (let i = 0; i < 33; i++) {
      const h = 18 + 9 * Math.sin(i * 79) + (i % 4 === 0 ? 32 : 0);
      ctx.fillStyle = '#4d303c';
      ctx.fillRect(i * 16, 100 - h, 18, h + 10);
      if (i % 4 === 0) for (let j = 0; j < 3; j++) ctx.fillRect(i * 16 + 7 * j, 94 - h, 4, 8);
    }
    for (let i = -12; i < 12; i++)
      for (let j = -8; j < 4; j++) {
        const x = i * 42,
          z = j * 42;
        face(
          [project(x, 0, z), project(x + 42, 0, z), project(x + 42, 0, z + 42), project(x, 0, z + 42)],
          (i + j) % 2 ? '#694748' : '#c68b60',
        );
      }
  }
  const hit = clamp((t - 0.46) * 3),
    run = clamp(t / 0.46),
    hop = Math.sin(Math.PI * run);
  function model(piece: string, dir: number, x: number, base: number, tilt: number) {
    const pale = piece === piece.toUpperCase(),
      kind = piece.toUpperCase();
    const metal = pale ? 0xffdd9e : 0x596276,
      trim = pale ? 0xd77926 : 0x39b8ad,
      cloth = pale ? 0xcb3120 : 0x26374b,
      bone = 0xffdc9a;
    const turn = mini ? (pale ? 0.53 : -0.53) : dir * 0.93,
      cos = Math.cos(turn),
      sin = Math.sin(turn);
    function point(a: number, b: number, z: number) {
      const h = a * cos + z * sin;
      return project(
        x + h * Math.cos(tilt) - b * Math.sin(tilt),
        base + b * Math.cos(tilt) + h * Math.sin(tilt),
        z * cos - a * sin,
      );
    }
    function solid(
      u: number,
      v: number,
      w: number,
      rx: number,
      ry: number,
      rz: number,
      color: number,
      angle = 0,
      n = 10,
    ) {
      const vertex = (a: number, b: number) => {
        const dx = rx * Math.cos(a) * Math.cos(b),
          dy = ry * Math.sin(b);
        return point(
          u + dx * Math.cos(angle) - dy * Math.sin(angle),
          v + dy * Math.cos(angle) + dx * Math.sin(angle),
          w + rz * Math.sin(a) * Math.cos(b),
        );
      };
      for (let i = 0; i < n; i++)
        for (let j = -2; j < 2; j++) {
          const a = (i * tau) / n,
            b = (j * tau) / 8,
            da = tau / n,
            db = tau / 8;
          const light = 0.82 + 0.32 * Math.sin(b + db / 2) + 0.18 * Math.sin(a + da / 2 - turn);
          face(
            [vertex(a, b), vertex(a + da, b), vertex(a + da, b + db), vertex(a, b + db)],
            shade(color, light),
          );
        }
    }
    const step = dir > 0 ? Math.sin(t * 27) * (1 - run) : 0;
    const horse = kind === 'N';
    for (const f of [-1, 1]) {
      const a = step * f * 0.55;
      solid(f * 9, 16, 1, 6, 17, 7, cloth, a);
      solid(f * 9 + Math.sin(a) * 14, 5, 4, 8, 5, 11, metal);
    }
    solid(0, 38, -10, 23, 30, 8, cloth, step * 0.3);
    solid(0, 38, 0, 19, 24, 14, metal);
    solid(0, 29, 0, 20, 5, 15, trim);
    if (horse) {
      solid(0, 42, 18, 13, 21, 12, metal);
      solid(0, 54, 29, 12, 12, 21, bone);
      solid(0, 48, 43, 11, 9, 10, trim);
      for (const f of [-1, 1]) {
        solid(8 * f, 65, 25, 4, 9, 4, cloth);
        solid(9 * f, 57, 35, 3, 3, 3, 0x180e16);
      }
    }
    const h = horse ? 80 : 68;
    solid(0, h, 0, 21, 20, 18, pale ? metal : bone);
    solid(0, h + 9, 0, 23, 14, 19, metal);
    if (pale) solid(0, h, 15, 19, 6, 5, 0x321b21);
    for (const f of [-1, 1]) {
      if (!pale) solid(f * 8, h, 16, 7, 8, 4, 0x1b1723);
      solid(f * 8, h + 1, 19, 3, 2, 2, pale ? bone : trim);
      solid(f * 20, 44, 0, 10, 13, 12, metal);
    }
    if (!pale) for (let i = -2; i <= 2; i++) solid(i * 4, h - 11, 15, 1.6, 4, 3, 0x493837);
    if ('KQR'.includes(kind)) {
      for (let i = 0; i < 6; i++)
        solid(
          17 * Math.cos((i * tau) / 6),
          h + 22,
          17 * Math.sin((i * tau) / 6),
          4,
          kind === 'R' ? 6 : 11,
          4,
          trim,
        );
      if (kind === 'K') {
        solid(0, h + 30, 0, 3, 11, 3, trim);
        solid(0, h + 33, 0, 9, 3, 3, trim);
      }
    } else solid(0, h + 24, -8, 7, kind === 'B' ? 18 : 12, 17, cloth, -0.38);
    // Separate shoulder, elbow, hand and weapon. The defender's shield slips at impact.
    const reach = dir > 0 ? Math.sin(Math.PI * clamp((t - 0.2) * 2)) : 0;
    const elbow = 44 + 17 * reach;
    solid(19 * dir, elbow, 14, 8, 8, 16, cloth);
    solid(dir * 19, elbow, 26, 7, 7, 7, metal);
    if (dir > 0) {
      const angle = -1.4 * reach;
      solid(19 + Math.sin(-angle) * 22, elbow + Math.cos(angle) * 22, 26, 5, 29, 4, 0xf0ecdf, angle);
      solid(19, elbow, 26, 13, 3, 6, trim, angle);
    } else {
      solid(-17, elbow - hit * 28, 26, 14, 16, 4, trim, hit * 2);
      solid(-17, elbow - hit * 28, 30, 8, 9, 4, metal);
    }
  }
  if (mini) {
    const pale = attacker === attacker.toUpperCase();
    model(attacker, 1, 0, 0, 0);
    for (let i = 0; i < 32; i++) {
      const a = (i * tau) / 32,
        b = ((i + 1) * tau) / 32;
      const ring = (k: number, y: number) => project(44 * Math.cos(k), y, 32 * Math.sin(k));
      face(
        [ring(a, 0), ring(b, 0), ring(b, 7), ring(a, 7)],
        shade(pale ? 0xc98b44 : 0x3a545b, 0.8 + 0.35 * Math.sin(a)),
      );
    }
  } else {
    model(attacker, 1, -140 + 104 * run, hop * 24, -hop * 0.16);
    model(victim, -1, 68 + 120 * hit, 88 * hit * (1 - hit), -hit * 1.6);
  }
  for (const f of faces.sort((a, b) => a.depth - b.depth)) {
    ctx.fillStyle = f.paint;
    ctx.strokeStyle = f.paint;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (const [x, y] of f.points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (!mini && hit > 0)
    for (let i = 0; i < 17; i++) {
      ctx.fillStyle = i % 2 ? '#fff4a7' : '#ffa440';
      ctx.fillRect(
        37 + 240 + Math.cos(i * 18) * hit * 105,
        67 + Math.sin(i * 18) * hit * 84 + 70 * hit * hit,
        4,
        4,
      );
    }
  return true;
}
export function duration(speed: string, left: number, blitz: boolean) {
  if (speed === 'Instant' || matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  if (speed === 'Cinematic') return 3200;
  if (left < 15000) return 0;
  if (left < 60000) return 420;
  return blitz || left <= 300000 ? 1000 : 3000;
}
const figures = new Map<string, HTMLCanvasElement>();
export function tabletop(root: HTMLElement) {
  for (const target of root.querySelectorAll<HTMLCanvasElement>('canvas[data-model]')) {
    const piece = target.dataset.model!;
    let model = figures.get(piece);
    if (!model) {
      model = document.createElement('canvas');
      model.width = model.height = 144;
      if (!stage(model, 0, piece, '', true)) return false;
      figures.set(piece, model);
    }
    const context = target.getContext('2d');
    if (!context) return false;
    context.drawImage(model, 0, 0);
  }
  return true;
}
