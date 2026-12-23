import type { NostrEvent } from '@napplet/sdk';
import type { Sources } from './gateway.js';
import { featured, members, newestPacks, packTitle, tag } from './model.js';
import { btn, el } from './view.js';

const coordinate = (e: NostrEvent) => e.pubkey + ':' + tag(e, 'd');
const curated = new Set(featured.map(p => p.author + ':' + p.identifier));
const isFeatured = (e: NostrEvent) => curated.has(coordinate(e));

function packResults(
  label: 'featured' | 'relay',
  source: Sources,
  open: (id: string) => void,
  retryRead: () => void,
) {
  const root = el('div'), list = el('div'), status = el('div', 'state');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  const retry = btn('Retry ' + label + ' packs', () => {
    if (!loading) retryRead();
  }, 'pack');
  const links = new Map<string, HTMLButtonElement>();
  let loading = false, partial = false;
  root.append(list, status, retry);

  const renderStatus = () => {
    let text = '';
    if (loading) text = 'Loading ' + label + ' packs…';
    else if (partial) text = 'Some ' + label + ' packs could not be loaded.';
    else if (!list.childElementCount) text = label === 'featured'
      ? 'Featured packs are unavailable on your relays.' : 'No more packs found on your relays.';
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
    if (document.activeElement === retry && !partial) {
      (list.querySelector('button') ?? status).focus({preventScroll:true});
    }
    retry.hidden = !partial;
    retry.setAttribute('aria-disabled', String(loading));
  };
  const render = (packs: NostrEvent[]) => {
    const focused = document.activeElement;
    const current = new Set(packs.map(coordinate));
    for (const [key, link] of links) {
      if (!current.has(key)) { link.remove(); links.delete(key); }
    }
    packs.forEach((e, index) => {
      const key = coordinate(e);
      const link = links.get(key) ?? btn('', () => open(link.dataset.event!), 'pack pack-author');
      links.set(key, link);
      link.dataset.event = e.id;
      const count = members(e).length;
      const text = packTitle(e) + ' · ' + count + (count === 1 ? ' person · ' : ' people · ') + source.name(e.pubkey);
      if (link.textContent !== text || link.dataset.picture !== (source.people.get(e.pubkey)?.picture ?? '')) {
        link.dataset.picture = source.people.get(e.pubkey)?.picture ?? '';
        link.replaceChildren(source.portrait(e.pubkey), el('span', '', text));
      }
      if (list.children[index] !== link) list.insertBefore(link, list.children[index] ?? null);
    });
    if (focused instanceof HTMLElement && list.contains(focused) && document.activeElement !== focused) focused.focus({preventScroll:true});
    renderStatus();
  };
  return {
    root, render,
    start() { if (loading) return false; loading = true; renderStatus(); return true; },
    finish(incomplete: boolean) { partial = incomplete; loading = false; renderStatus(); },
  };
}

export class PackDirectory {
  private packs: NostrEvent[] = [];
  private expanded = false;

  get(id: string) { return this.packs.find(e => e.id === id); }

  async current(source: Sources, shown: NostrEvent) {
    const d = tag(shown, 'd');
    const page = await source.query([{kinds:[39089], authors:[shown.pubkey], '#d':[d], limit:1}], [shown.pubkey]);
    const latest = newestPacks(page.rows.filter(p => coordinate(p) === coordinate(shown)))[0];
    if (!latest || newestPacks([latest, shown])[0]?.id !== latest.id) throw Error('Could not verify current pack members.');
    return latest;
  }

  remember(rows: NostrEvent[], completeBrowse = false) {
    const returned = new Set(rows.map(coordinate));
    const packs = newestPacks([...this.packs, ...rows]);
    const more = packs.filter(e => !isFeatured(e) && (!completeBrowse || returned.has(coordinate(e))));
    this.packs = [...packs.filter(isFeatured), ...more.slice(0, 80)];
  }

  show(content: HTMLElement, source: Sources, active: () => boolean, open: (id: string) => void) {
    const first = packResults('featured', source, open, () => void loadFeatured());
    const more = packResults('relay', source, open, () => void loadRelay());
    const browse = btn('Browse more packs', () => {
      this.expanded = !this.expanded;
      browse.setAttribute('aria-expanded', String(this.expanded));
      more.root.hidden = !this.expanded;
      if (this.expanded) void loadRelay();
    }, 'pack');
    more.root.id = 'relay-packs';
    more.root.hidden = !this.expanded;
    browse.setAttribute('aria-controls', more.root.id);
    browse.setAttribute('aria-expanded', String(this.expanded));
    content.replaceChildren(el('h3', 'packs-title', 'Featured packs'), first.root, browse, more.root);

    const render = () => {
      first.render(this.packs.filter(isFeatured));
      more.render(this.packs.filter(e => !isFeatured(e)));
    };
    const receive = (rows: NostrEvent[], completeBrowse = false) => {
      if (!active()) return;
      this.remember(rows, completeBrowse);
      render();
      void source.profiles(rows.map(e => e.pubkey), () => { if (active()) render(); }, active);
    };
    const loadFeatured = async () => {
      if (!first.start()) return;
      const results = await Promise.all(featured.map(async p => {
        const page = await source.query([{kinds:[39089], authors:[p.author], '#d':[p.identifier], limit:1}], [p.author])
          .catch(() => ({rows:[], partial:true}));
        receive(page.rows);
        return page.partial;
      }));
      if (active()) first.finish(results.includes(true));
    };
    const loadRelay = async () => {
      if (!more.start()) return;
      const page = await source.query([{kinds:[39089], limit:80}]).catch(() => ({rows:[], partial:true}));
      receive(page.rows, !page.partial);
      if (active()) more.finish(page.partial);
    };
    render();
    void loadFeatured();
    if (this.expanded) void loadRelay();
  }
}
