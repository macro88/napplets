import type { Publication } from './catalog.ts';
import { glyph, node } from './dom.ts';

export type RecommendationSnapshot =
  | { status: 'ready'; account: string; revision: string | null; recommended: string[] }
  | { status: 'read-only' | 'unavailable' | 'incomplete'; failedRelays?: string[] };
export type RecommendationStatus = 'published' | 'already-recommended' | 'cancelled' | 'stale' |
  'account-changed' | 'read-only' | 'unavailable' | 'incomplete' | 'uncertain' | 'failed';
export type RecommendationsApi = {
  version: 1;
  read(): Promise<RecommendationSnapshot>;
  recommend(request: { coordinate: string; account: string; revision: string | null }): Promise<{ status: RecommendationStatus; failedRelays?: string[] }>;
};
function incompleteMessage(relays?: string[]): string {
  if (!relays?.length) return messages.incomplete;
  const names = relays.map(relay => {try {return new URL(relay).host;} catch {return relay;}}).join(', ');
  return `Could not finish checking ${names}. Nothing published. Try again or check Network relays in Hypergolic.`;
}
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

// The native host owns the complete selected-account read, revision check, native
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
  control.append(action, detail, status);
  let busy = false;
  let checking = false;
  let confirmed = false;
  let retry = false;
  const label = (text: string) => action.replaceChildren(glyph('heart'), document.createTextNode(text));
  action.addEventListener('click', async () => {
    if (busy || confirmed) return;
    busy = true;
    retry = false;
    action.disabled = true;
    label('Checking your list…');
    status.textContent = 'Checking your latest public recommendations…';
    let reviewing = false;
    try {
      const snapshot = await api.read();
      if (snapshot.status !== 'ready') {
        status.textContent = snapshot.status === 'incomplete' ? incompleteMessage(snapshot.failedRelays)
          : snapshot.status === 'read-only' ? messages['read-only'] : messages.unavailable;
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
      status.textContent = 'Review the public recommendation in Hypergolic…';
      label('Waiting for review…');
      reviewing = true;
      const result = await api.recommend({ coordinate, account: snapshot.account, revision: snapshot.revision });
      status.textContent = result.status === 'incomplete' ? incompleteMessage(result.failedRelays) : messages[result.status] ?? messages.uncertain;
      confirmed = result.status === 'published' || result.status === 'already-recommended';
      retry = result.status === 'incomplete' || result.status === 'unavailable';
      checking = !confirmed && !['cancelled', 'read-only', 'unavailable', 'incomplete'].includes(result.status);
    } catch {
      status.textContent = reviewing ? messages.uncertain : messages.incomplete;
      if (reviewing) checking = true;
      retry = true;
    } finally {
      busy = false;
      action.disabled = confirmed;
      label(confirmed ? 'Recommended publicly' : checking ? 'Check public recommendation' : retry ? 'Try recommendation again' : 'Recommend publicly');
    }
  });
  return control;
}
