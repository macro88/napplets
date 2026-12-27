import { create as illustrated } from './illustrated/board.js';
import { create as three } from './three/board.js';
import { capture, index, legal, name, square, type Position } from '../rules.ts';
import type { BoardStyle, Game } from '../model.ts';

export type Scene = {
  p: Position;
  m: string;
  flip: boolean;
  length: number;
  progress: number;
  at?: number;
  reply?: () => void;
};

// Only playback uses this snapshot. Rules, clocks and networking always use the committed position.
export function sceneFor(p: Position, m: string, g: Game, speed: string, flip: boolean): Scene | undefined {
  if (speed === 'Instant' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const viewer = g.mode === 'local' ? p.turn : g.me;
  const limit = g.time.ms[viewer];
  const left = limit ? g.times[viewer] : Infinity;
  const a = index(m),
    b = index(m.slice(2));
  const distance = Math.hypot((a % 8) - (b % 8), (a >> 3) - (b >> 3));
  const duel = capture(p, m);
  let length = duel ? 5900 : Math.min(2150, 620 + distance * 220);
  if (speed !== 'Cinematic' && limit) {
    if (left < 15000) return;
    if (left < 60000) length = duel ? 420 : 140;
    else if (limit <= 300000 || left <= 300000) length = duel ? 1000 : 240;
    else length = duel ? 3000 : 600;
  }
  return { p, m, flip, length, progress: 0 };
}

type View = { p: Position; flip: boolean; last: string; selected: string; style: BoardStyle };
type Renderer = {
  resize(): void;
  setFlip(flip: boolean): void;
  hit(x: number, y: number, board: string, targets: number[]): number;
  frame(
    p: Position,
    chosen: number,
    targets: number[],
    last: string,
    hover: number,
    keyboard: boolean,
    anim: Scene | undefined,
    zoom: number,
    hint: null,
  ): void;
  setCamera?(yaw: number, elevation: number, step?: number, reset?: boolean): boolean;
  destroy(): void;
};

export class BattleView {
  private stage?: HTMLElement;
  private renderer?: Renderer;
  private view?: View;
  private scene?: Scene;
  private targets: number[] = [];
  private focus = -1;
  private frame = 0;
  private displaced = false;
  private faceToFace = false;
  private facingTop = false;
  private observer = new ResizeObserver(() => {
    this.renderer?.resize();
    this.paint();
  });

  constructor(
    private pick: (coord: string) => void,
    private finish: () => void,
    private unavailable: () => void,
  ) {}

  destroy() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.renderer?.destroy();
    this.stage = this.renderer = this.view = this.scene = undefined;
    this.displaced = false;
  }

  mount(app: HTMLElement, scene?: Scene) {
    cancelAnimationFrame(this.frame);
    const root = app.querySelector<HTMLElement>('.battle-board');
    if (!root) {
      if (this.stage) this.destroy();
      return true;
    }
    const view: View = JSON.parse(root.dataset.view!);
    const stage = root.querySelector<HTMLElement>('.battle-stage')!;
    const faceToFace = !!root.closest('.face-to-face');
    this.facingTop = !!root.closest('.facing-top');
    try {
      // Mounting a fresh template must not allocate a WebGL context for every tap.
      if (this.stage && this.view?.style === view.style && this.faceToFace === faceToFace) {
        stage.replaceWith(this.stage);
      } else {
        this.destroy();
        this.stage = stage;
        this.faceToFace = faceToFace;
        this.renderer = (view.style === 'three' ? three : illustrated)(stage, view.flip, faceToFace);
        this.bind(stage.querySelector<HTMLCanvasElement>('canvas.game')!);
        this.observer.observe(stage);
      }
      this.view = view;
      this.scene = scene;
      this.focus = -1;
      this.targets = view.selected
        ? legal(view.p)
            .filter((m) => m.startsWith(view.selected))
            .map((m) => index(m.slice(2)))
        : [];
      // Turn the camera and its display together. Their half-turns cancel
      // on the board plane while the pieces stand upright for the top seat.
      this.renderer!.setFlip(this.facingTop !== (scene?.flip ?? view.flip));
      this.renderer!.resize();
      root.classList.toggle('displaced', this.displaced);
      if (scene) {
        root.classList.add('animating');
        const piece = name(scene.p.board.charAt(index(scene.m)));
        const target = scene.m.slice(2, 4);
        const victim = scene.p.board.charAt(index(target));
        const action = capture(scene.p, scene.m)
          ? ' takes ' + name(victim === '.' ? 'p' : victim)
          : ' to ' + target;
        root.querySelector('.playback span')!.textContent = piece[0]!.toUpperCase() + piece.slice(1) + action;
        this.frame = requestAnimationFrame(this.tick);
      }
      if (root.classList.contains('live')) {
        root.addEventListener('focusin', (event) => {
          const el = event.target as HTMLElement;
          if (el.matches('.cell:focus-visible')) {
            this.focus = index(el.dataset.act!.slice(3));
            this.paint();
          }
        });
        root.addEventListener('focusout', () => {
          if (this.focus !== -1) {
            this.focus = -1;
            this.paint();
          }
        });
      }
      this.paint();
      return true;
    } catch (error) {
      console.warn('Could not mount board', error);
      this.destroy();
      this.unavailable();
      return false;
    }
  }

  private tick = (now: number) => {
    const scene = this.scene;
    if (!scene) return;
    scene.at ??= now;
    scene.progress = Math.max(0, (now - scene.at) / scene.length);
    if (scene.progress >= 1) return this.finish();
    this.paint();
    this.frame = requestAnimationFrame(this.tick);
  };

  private paint() {
    const v = this.view;
    if (!v) return;
    this.renderer?.frame(
      this.scene?.p ?? v.p,
      v.selected ? index(v.selected) : -1,
      this.targets,
      v.last,
      this.focus,
      this.focus !== -1,
      this.scene,
      1,
      null,
    );
  }

  private camera(yaw: number, el: number, step = 1, reset = false) {
    this.displaced = !!this.renderer?.setCamera?.(yaw, el, step, reset);
    this.stage?.parentElement?.classList.toggle('displaced', this.displaced);
    this.paint();
  }

  resetCamera() {
    this.camera(0, 0, 1, true);
  }

  private bind(canvas: HTMLCanvasElement) {
    canvas.addEventListener('webglcontextlost', () => {
      if (this.stage?.contains(canvas)) {
        this.destroy();
        this.unavailable();
      }
    });
    const points = new Map<number, [number, number]>();
    const live = () => this.stage?.parentElement?.classList.contains('live');
    let dragged = false;
    const spread = () => {
      const [a, b] = points.values();
      return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    canvas.onpointerdown = (e) => {
      if (!live() || e.button !== 0) return;
      if (!points.size) dragged = false;
      points.set(e.pointerId, [e.clientX, e.clientY]);
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      const prev = points.get(e.pointerId);
      if (!prev || !this.renderer?.setCamera) return;
      const dx = e.clientX - prev[0],
        dy = e.clientY - prev[1];
      if (!dragged && Math.hypot(dx, dy) < 6) return;
      dragged = true;
      const before = spread();
      points.set(e.pointerId, [e.clientX, e.clientY]);
      if (before > 1) this.camera(0, 0, spread() / before);
      else {
        const direction = this.facingTop ? -1 : 1;
        this.camera(-dx * direction * 0.008, dy * direction * 0.006);
      }
    };
    canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onlostpointercapture =
        (e) => {
          points.delete(e.pointerId);
        };
    canvas.onclick = (e) => {
      if (!live() || dragged || !this.view || !this.renderer) return;
      // A close-up has no reliable tile coordinates. A tap restores the full position.
      if (this.scene && (capture(this.scene.p, this.scene.m) || this.scene.flip !== this.view.flip))
        return this.finish();
      const r = canvas.getBoundingClientRect();
      const x = this.facingTop ? r.right - e.clientX : e.clientX - r.left;
      const y = this.facingTop ? r.bottom - e.clientY : e.clientY - r.top;
      const hit = this.renderer.hit(x, y, this.view.p.board, this.targets);
      if (hit >= 0 && hit < 64) this.pick(square(hit));
    };
  }
}
