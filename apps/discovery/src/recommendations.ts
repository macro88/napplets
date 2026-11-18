import type { Publication } from './catalog.ts';
import { glyph, node } from './dom.ts';

export type RecommendationSnapshot =
  | { status: 'ready'; account: string; revision: string | null; recommended: string[] }
  | { status: 'read-only' | 'unavailable' | 'incomplete' };
export type RecommendationStatus = 'published' | 'already-recommended' | 'cancelled' | 'stale' |
  'account-changed' | 'read-only' | 'unavailable' | 'uncertain' | 'failed';
export type RecommendationsApi = {
  version: 1;
  read(): Promise<RecommendationSnapshot>;
  recommend(request: { coordinate: string; account: string; revision: string | null }): Promise<{ status: RecommendationStatus }>;
};
const messages: Record<RecommendationStatus, string> = {
  published: 'Recommended publicly.',
  'already-recommended': 'Already in your public recommendations.',
  cancelled: 'Recommendation cancelled. Nothing published.',
  stale: 'Your recommendations changed. Check again before reviewing.',
  'account-changed': 'Your selected account changed. Check again before reviewing.',
  'read-only': 'Select an account that can sign to recommend publicly.',
  unavailable: 'Public recommendations are unavailable on this shell.',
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
  action.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    action.disabled = true;
    status.textContent = 'Checking your latest public recommendations…';
    try {
      const snapshot = await api.read();
      if (snapshot.status !== 'ready') {
        status.textContent = snapshot.status === 'incomplete'
          ? 'Could not read your complete latest list. Nothing published. Check again.'
          : messages[snapshot.status];
        return;
      }
      if (!/^[a-f0-9]{64}$/.test(snapshot.account) ||
        (snapshot.revision !== null && !/^[a-f0-9]{64}$/.test(snapshot.revision)) ||
        !Array.isArray(snapshot.recommended) || !snapshot.recommended.every(item => typeof item === 'string')) {
        status.textContent = 'Could not verify your list. Nothing published.';
        return;
      }
      if (snapshot.recommended.includes(coordinate)) {
        status.textContent = messages['already-recommended'];
        checking = true;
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
      const result = await api.recommend({ coordinate, account: snapshot.account, revision: snapshot.revision });
      status.textContent = messages[result.status] ?? messages.uncertain;
      checking = result.status !== 'cancelled' && result.status !== 'read-only' && result.status !== 'unavailable';
    } catch {
      status.textContent = messages.uncertain;
      checking = true;
    } finally {
      busy = false;
      action.disabled = false;
      action.replaceChildren(glyph('heart'), document.createTextNode(checking ? 'Check public recommendation' : 'Recommend publicly'));
    }
  });
  return control;
}
