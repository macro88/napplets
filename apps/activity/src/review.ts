import type { Store } from './store.js';
const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const stream = $('#stream'),
  detail = $('#detail'),
  sheet = $<HTMLDialogElement>('dialog');
const scroll = () =>
  getComputedStyle(stream).overflowY === 'visible' ? $('#inbox') : stream;

export class Review {
  private dwell = new Map<string, number>();
  private lastScroll = 0;
  constructor(private store: Store) {}
  pause() {
    this.dwell.clear();
    this.lastScroll = performance.now();
  }
  mark(ids: string[]) {
    const batch = new Set(ids);
    this.store.state.read.push(...ids);
    this.store.state.pending = this.store.state.pending.filter(
      (id) => !batch.has(id),
    );
    for (const id of batch) {
      this.dwell.delete(id);
      document
        .querySelectorAll('[data-review="' + id + '"] .new')
        .forEach((n) => n.remove());
    }
    void this.store.persist();
  }
  review() {
    if (
      document.hidden ||
      sheet.open ||
      !document.hasFocus() ||
      performance.now() - this.lastScroll < 180
    ) {
      this.dwell.clear();
      return;
    }
    const pane = !detail.hidden
        ? $('#exchange').clientHeight &&
          getComputedStyle($('#exchange')).overflowY !== 'visible'
          ? $('#exchange')
          : detail
        : scroll(),
      rect = pane.getBoundingClientRect(),
      now = performance.now(),
      read: string[] = [];
    const already = new Set(this.store.state.read);
    for (const n of pane.querySelectorAll<HTMLElement>('[data-review]')) {
      const id = n.dataset.review!;
      if (already.has(id)) continue;
      const box = n.getBoundingClientRect(),
        body = (n.querySelector('p') || n).getBoundingClientRect();
      if (
        box.top < rect.top - 2 ||
        body.top + Math.min(body.height / 2, rect.height / 3) > rect.bottom ||
        !box.width
      ) {
        this.dwell.delete(id);
        continue;
      }
      if (!this.dwell.has(id)) this.dwell.set(id, now);
      else if (now - this.dwell.get(id)! >= 1500) read.push(id);
    }
    if (read.length) this.mark(read);
  }
}
