import type { Publication } from './catalog.ts';
import { glyph, node } from './dom.ts';

type ReachableOffer = Readonly<{account: string; revision: string | null; token: string}>;
export type RecommendationSnapshot =
  | { status: 'ready'; account: string; revision: string | null; recommended: string[] }
  | { status: 'read-only' | 'unavailable'; failedRelays?: string[] }
  | { status: 'incomplete'; failedRelays?: string[]; offer?: ReachableOffer };
export type RecommendationStatus = 'published' | 'already-recommended' | 'cancelled' | 'stale' |
  'account-changed' | 'read-only' | 'unavailable' | 'incomplete' | 'uncertain' | 'failed';
export type RecommendationsApi = {
  version: 1;
  read(): Promise<RecommendationSnapshot>;
  recommend(request: { coordinate: string; account: string; revision: string | null; reachableToken?: string }): Promise<{ status: RecommendationStatus; failedRelays?: string[] }>;
};
function incompleteMessage(relays?: string[]): string {
  if (!relays?.length) return messages.incomplete;
  const names = relays.map(relay => {try {return new URL(relay).host;} catch {return relay;}}).join(', ');
  return `Could not finish checking ${names}. Nothing published. Try again or check Network relays in Hypergolic.`;
}
function captureOffer(offer: ReachableOffer | undefined): ReachableOffer | null {
  if (!offer || typeof offer.account !== 'string' || !/^[a-f0-9]{64}$/.test(offer.account) ||
    (offer.revision !== null && (typeof offer.revision !== 'string' || !/^[a-f0-9]{64}$/.test(offer.revision))) ||
    typeof offer.token !== 'string' || !/^[a-f0-9]{32}$/.test(offer.token)) return null;
  return Object.freeze({account: offer.account, revision: offer.revision, token: offer.token});
}
const reachableWarning = 'A newer list may exist on relays that could not be checked. Use reachable relays only for this recommendation.';
const messages: Record<RecommendationStatus, string> = {
  published: 'Recommended publicly.',
  'already-recommended': 'Already in your public recommendations.',
  cancelled: 'Recommendation cancelled. Nothing published.',
  stale: 'Your recommendations changed. Check again before reviewing.',
  'account-changed': 'Your selected account changed. Check again before reviewing.',
  'read-only': 'Select an account that can sign to recommend publicly.',
  unavailable: 'Could not load your public recommendations. Check your Network relays and try again.',
  incomplete: 'Could not load your complete list from the Network relays. Nothing published. Try again.',
  uncertain: 'Publication could not be confirmed. Check your list before trying again.',
  failed: 'Recommendation failed. Check your list before trying again.',
};

// The native host owns selected-account reads, scoped revision checks, native
// review, signature and publication. The guest never constructs or signs a list.
export function recommendControl(publication: Publication): HTMLElement | null {
  const api = (window as Window & { hypergolic?: { recommendations?: RecommendationsApi } }).hypergolic?.recommendations;
  if (api?.version !== 1 || typeof api.read !== 'function' || typeof api.recommend !== 'function') return null;
  const coordinate = `${publication.signed.event.kind}:${publication.publisher}:${publication.identifier}`;
  const control = node('div', 'recommend-control');
  const action = node('button', 'recommend-button', 'Recommend publicly');
  action.prepend(glyph('heart'));
  action.type = 'button';
  const status = node('p', 'recommend-status');
  status.setAttribute('role', 'status');
  const detail = node('p', 'recommend-detail', 'Adds this Napplet to your public recommendations after review in Hypergolic.');
  const reachable = node('button', 'recommend-button', 'Use reachable relays this time');
  reachable.type = 'button';
  reachable.hidden = true;
  control.append(action, detail, status, reachable);
  let busy = false;
  let checking = false;
  let confirmed = false;
  let retry = false;
  let offer: ReachableOffer | null = null;
  const label = (text: string) => action.replaceChildren(glyph('heart'), document.createTextNode(text));
  const finish = () => {
    busy = false;
    action.disabled = confirmed;
    label(confirmed ? 'Recommended publicly' : checking ? 'Check public recommendation' : offer ? 'Retry all relays' : retry ? 'Try recommendation again' : 'Recommend publicly');
  };
  const review = async (snapshot: Pick<ReachableOffer, 'account' | 'revision'>, reachableToken?: string) => {
    status.textContent = 'Review the public recommendation in Hypergolic…';
    label('Waiting for review…');
    const result = await api.recommend({coordinate, account: snapshot.account, revision: snapshot.revision,
      ...(reachableToken ? {reachableToken} : {})});
    status.textContent = result.status === 'incomplete' ? incompleteMessage(result.failedRelays) : messages[result.status] ?? messages.uncertain;
    confirmed = result.status === 'published' || result.status === 'already-recommended';
    retry = result.status === 'incomplete' || result.status === 'unavailable';
    checking = !confirmed && !['cancelled', 'read-only', 'unavailable', 'incomplete'].includes(result.status);
  };
  reachable.addEventListener('click', async () => {
    if (busy || confirmed || checking || !offer) return;
    const selected = offer;
    offer = null;
    reachable.hidden = true;
    busy = true;
    action.disabled = true;
    try {await review(selected, selected.token);}
    catch {status.textContent = messages.uncertain; checking = true; retry = true;}
    finally {finish();}
  });
  action.addEventListener('click', async () => {
    if (busy || confirmed) return;
    busy = true;
    retry = false;
    offer = null;
    reachable.hidden = true;
    action.disabled = true;
    label('Checking your list…');
    status.textContent = 'Checking your latest public recommendations…';
    let reviewing = false;
    try {
      const snapshot = await api.read();
      if (snapshot.status !== 'ready') {
        status.textContent = snapshot.status === 'incomplete' ? incompleteMessage(snapshot.failedRelays)
          : snapshot.status === 'read-only' ? messages['read-only'] : messages.unavailable;
        if (snapshot.status === 'incomplete' && !checking) {
          offer = captureOffer(snapshot.offer);
          reachable.hidden = offer === null;
          if (offer) status.textContent += ' ' + reachableWarning;
        }
        retry = true;
        return;
      }
      if (!/^[a-f0-9]{64}$/.test(snapshot.account) ||
        (snapshot.revision !== null && !/^[a-f0-9]{64}$/.test(snapshot.revision)) ||
        !Array.isArray(snapshot.recommended) || !snapshot.recommended.every(item => typeof item === 'string')) {
        status.textContent = 'Could not verify your list. Nothing published.';
        retry = true;
        return;
      }
      if (snapshot.recommended.includes(coordinate)) {
        status.textContent = messages['already-recommended'];
        confirmed = true;
        return;
      }
      // After an ambiguous outcome, the first explicit action only refreshes the
      // list. A second explicit action is required to request another review.
      if (checking) {
        checking = false;
        status.textContent = 'This Napplet is not in the latest list. You can review a recommendation now.';
        return;
      }
      reviewing = true;
      await review(snapshot);
    } catch {
      status.textContent = reviewing ? messages.uncertain : messages.incomplete;
      if (reviewing) checking = true;
      retry = true;
    } finally {
      finish();
    }
  });
  return control;
}
