import { readingAnchor, restore, scrollOwner, type Anchor } from './view.js';

export type Position = { scroll: number; anchor?: Anchor; note?: string; label?: string; id?: string };
function label(el: Element) {
  return el.getAttribute('aria-label') ?? el.textContent ?? '';
}
export function capturePosition(pane: HTMLElement): Position {
  const el = document.activeElement;
  return {
    scroll: scrollOwner(pane).scrollTop, anchor: readingAnchor(pane),
    note: el?.closest<HTMLElement>('[data-note]')?.dataset.note,
    label: el?.matches('button') ? label(el) : undefined, id: el?.id,
  };
}
export function returnToPosition(pane: HTMLElement, position: Position) {
  scrollOwner(pane).scrollTop = position.scroll;
  restore(pane, position.anchor);
  const row = [...pane.querySelectorAll<HTMLElement>('[data-note]')].find(n => n.dataset.note === position.note);
  const target = (position.id && document.getElementById(position.id)) ||
    [...(row ?? pane).querySelectorAll('button')].find(b => label(b) === position.label) || row || pane;
  target.focus({preventScroll: true});
}
