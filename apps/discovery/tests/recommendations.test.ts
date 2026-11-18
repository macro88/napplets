import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendControl, type RecommendationsApi, type RecommendationStatus } from '../src/recommendations.ts';
import type { Publication } from '../src/catalog.ts';

class Element {
  textContent = ''; disabled = false; hidden = false; type = ''; className = '';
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
  return { action: control.children[0]!, status: control.children[2]!, reachable: control.children[3]!, requests, reads: () => reads, api };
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
  assert.equal(state.action.textContent, 'Recommended publicly');
  assert.equal(state.action.disabled, true);
  await state.action.click();
  assert.equal(state.requests.length, 1);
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
  assert.equal(state.action.textContent, 'Checking your list…');
  await state.action.click();
  finish();
  await pending;
  assert.equal(state.requests.length, 1);
});
test('an incomplete preparation stays known-unsent and can retry directly', async () => {
  const state = setup({status: 'incomplete'});
  await state.action.click();
  assert.match(state.status.textContent, /Nothing published/);
  assert.equal(state.action.textContent, 'Try recommendation again');
  await state.action.click();
  assert.equal(state.requests.length, 2);
});
test('a failed initial read does not suggest uncertain publication', async () => {
  const state = setup();
  state.api.read = async () => {throw Error('offline');};
  await state.action.click();
  assert.match(state.status.textContent, /Nothing published/);
  assert.equal(state.requests.length, 0);
  assert.equal(state.action.textContent, 'Try recommendation again');
});
test('incomplete reads identify failed relays and point to Network settings without publishing', async () => {
  const state = setup();
  state.api.read = async () => ({status:'incomplete',failedRelays:['wss://relay.example.org/']});
  await state.action.click();
  assert.match(state.status.textContent, /relay\.example\.org/);
  assert.match(state.status.textContent, /check Network relays/);
  assert.equal(state.requests.length,0);
});
test('the control names the pending native review and retains an existing recommendation', async () => {
  const state = setup();
  let finish!: () => void;
  state.api.recommend = () => new Promise(resolve => {finish = () => resolve({status:'already-recommended'});});
  const pending = state.action.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.action.textContent, 'Waiting for review…');
  finish();
  await pending;
  assert.equal(state.action.textContent, 'Recommended publicly');
  assert.equal(state.action.disabled, true);
});
test('stale, switched-account and unsupported host outcomes stay explicit', async () => {
  for (const status of ['stale', 'account-changed', 'read-only', 'unavailable', 'failed'] as const) {
    const state = setup({status});
    await state.action.click();
    assert.doesNotMatch(state.status.textContent, /^Recommended publicly/);
    assert.equal(state.action.disabled, false);
  }
});

const offer = {account, revision: 'c'.repeat(64), token: 'd'.repeat(32)};
test('reachable relays require an extra explicit action and consume the captured offer once', async () => {
  const state = setup({status: 'cancelled'});
  const supplied = {...offer};
  state.api.read = async () => ({status: 'incomplete', failedRelays: ['wss://relay.example.org'], offer: supplied});
  await state.action.click();
  assert.equal(state.requests.length, 0);
  assert.equal(state.reachable.hidden, false);
  assert.equal(state.action.textContent, 'Retry all relays');
  assert.match(state.status.textContent, /A newer list may exist/);
  supplied.token = 'e'.repeat(32);
  await state.reachable.click();
  assert.deepEqual(state.requests, [{coordinate, account, revision: offer.revision, reachableToken: offer.token}]);
  assert.equal(state.reachable.hidden, true);
  await state.reachable.click();
  assert.equal(state.requests.length, 1);
});
test('retrying all relays discards the prior reachable offer before awaiting its read', async () => {
  const state = setup();
  state.api.read = async () => ({status: 'incomplete', offer});
  await state.action.click();
  let resolve!: (value: Awaited<ReturnType<RecommendationsApi['read']>>) => void;
  state.api.read = () => new Promise(finish => {resolve = finish;});
  const pending = state.action.click();
  assert.equal(state.reachable.hidden, true);
  await state.reachable.click();
  assert.equal(state.requests.length, 0);
  resolve({status: 'ready', account, revision: null, recommended: [coordinate]});
  await pending;
  assert.equal(state.requests.length, 0);
  assert.equal(state.action.disabled, true);
});
test('uncertain reachable publication requires a complete check before another review', async () => {
  const state = setup({status: 'uncertain'});
  state.api.read = async () => ({status: 'incomplete', offer});
  await state.action.click();
  await state.reachable.click();
  await state.action.click();
  assert.equal(state.reachable.hidden, true);
  await state.reachable.click();
  assert.equal(state.requests.length, 1);
  state.api.read = async () => ({status: 'ready', account, revision: null, recommended: []});
  await state.action.click();
  assert.equal(state.requests.length, 1);
  assert.match(state.status.textContent, /You can review a recommendation now/);
});
test('malformed reachable offers and read-only state never expose the extra action', async () => {
  for (const invalid of [{...offer, account: 'wrong'}, {...offer, revision: 'wrong'}, {...offer, token: 'D'.repeat(32)}, {...offer, token: ''}]) {
    const state = setup();
    state.api.read = async () => ({status: 'incomplete', offer: invalid});
    await state.action.click();
    assert.equal(state.reachable.hidden, true);
    await state.reachable.click();
    assert.equal(state.requests.length, 0);
  }
});
test('reachable review handles already-recommended, stale account and bridge uncertainty', async () => {
  for (const outcome of ['already-recommended', 'account-changed', 'throw'] as const) {
    const state = setup();
    state.api.read = async () => ({status: 'incomplete', offer});
    state.api.recommend = async request => {state.requests.push(request); if (outcome === 'throw') throw Error('lost response'); return {status: outcome};};
    await state.action.click();
    await state.reachable.click();
    assert.equal(state.reachable.hidden, true);
    assert.equal(state.action.disabled, outcome === 'already-recommended');
    assert.equal(state.action.textContent, outcome === 'already-recommended' ? 'Recommended publicly' : 'Check public recommendation');
    await state.reachable.click();
    assert.equal(state.requests.length, 1);
  }
});
