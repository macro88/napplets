import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendControl, type RecommendationsApi, type RecommendationStatus } from '../src/recommendations.ts';
import type { Publication } from '../src/catalog.ts';

class Element {
  textContent = ''; disabled = false; type = ''; className = '';
  children: Element[] = []; listeners: Record<string, () => Promise<void>> = {};
  append(...children: Element[]) { this.children.push(...children); }
  prepend(...children: Element[]) { this.children.unshift(...children); }
  replaceChildren(...children: Element[]) { this.children = children; this.textContent = children.map(child => child.textContent).join(''); }
  setAttribute() {}
  addEventListener(name: string, listener: () => Promise<void>) { this.listeners[name] = listener; }
  click() { return this.listeners.click!(); }
}
const account = 'a'.repeat(64);
const publication = { signed: { event: { kind: 35129 } }, publisher: 'b'.repeat(64), identifier: 'app:one' } as Publication;
const coordinate = `35129:${publication.publisher}:app:one`;
function setup(options: { status?: RecommendationStatus; recommended?: string[]; readStatus?: string } = {}) {
  const requests: unknown[] = [];
  let reads = 0;
  const api: RecommendationsApi = {
    version: 1,
    async read() { reads++; return options.readStatus ? {status: options.readStatus} as never :
      { status: 'ready', account, revision: null, recommended: options.recommended ?? [] }; },
    async recommend(request) { requests.push(request); return {status: options.status ?? 'published'}; },
  };
  Object.assign(globalThis, { window: {hypergolic: {recommendations: api}}, document: {createElement: () => new Element(), createElementNS: () => new Element(), createTextNode: (text: string) => Object.assign(new Element(), {textContent:text})} });
  const control = recommendControl(publication)! as unknown as Element;
  return { action: control.children[0]!, status: control.children[2]!, requests, reads: () => reads, api };
}
test('missing or incompatible native review API hides the action', () => {
  Object.assign(globalThis, {window: {}});
  assert.equal(recommendControl(publication), null);
});
test('reads latest account state before passing exact coordinate and revision to host review', async () => {
  const state = setup();
  await state.action.click();
  assert.deepEqual(state.requests, [{coordinate, account, revision: null}]);
  assert.equal(state.status.textContent, 'Recommended publicly.');
});
test('existing recommendations, incomplete reads and read-only accounts never publish', async () => {
  for (const options of [{recommended: [coordinate]}, {readStatus: 'incomplete'}, {readStatus: 'read-only'}, {readStatus: 'unavailable'}]) {
    const state = setup(options);
    await state.action.click();
    assert.equal(state.requests.length, 0);
  }
});
test('an ambiguous result requires explicit refresh and separate review retry', async () => {
  const state = setup({status: 'uncertain'});
  await state.action.click();
  await state.action.click();
  assert.equal(state.reads(), 2);
  assert.equal(state.requests.length, 1);
  await state.action.click();
  assert.equal(state.requests.length, 2);
});
test('cancellation is surfaced without treating it as success', async () => {
  const state = setup({status: 'cancelled'});
  await state.action.click();
  assert.match(state.status.textContent, /cancelled/);
  assert.equal(state.action.textContent, 'Recommend publicly');
});
test('rapid repeated activation cannot open duplicate native reviews', async () => {
  const state = setup();
  let finish!: () => void;
  state.api.read = () => new Promise(resolve => {finish = () => resolve({status: 'ready', account, revision: null, recommended: []});});
  const pending = state.action.click();
  await state.action.click();
  finish();
  await pending;
  assert.equal(state.requests.length, 1);
});
test('stale, switched-account and unsupported host outcomes stay explicit', async () => {
  for (const status of ['stale', 'account-changed', 'read-only', 'unavailable', 'failed'] as const) {
    const state = setup({status});
    await state.action.click();
    assert.doesNotMatch(state.status.textContent, /^Recommended publicly/);
    assert.equal(state.action.disabled, false);
  }
});
