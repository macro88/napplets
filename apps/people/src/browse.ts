import { common, fs, type NostrFilter } from '@napplet/sdk';
import { runtimeHasDomain as has } from './domain-availability.js';
import type { Session } from './session.js';
import { keepPlace } from './directory.js';
import {
  isKey,
  safeQuery,
  address,
  tag,
  title,
  members,
  unique,
  winners,
  newest,
} from './model.js';
import { icon, button, el, box, h, hint, message, input, row, bar, actions, problem } from './ui.js';
import { addressMatch, identifier, searchRelay } from './discovery.js';
import { pack } from './pack.js';
import { review } from './review.js';

function renderFavourites(s: Session, fav: HTMLElement, favourites: string[]) {
  fav.replaceChildren(
    ...favourites.map((k) => {
      const b = button('', () => s.who(k), 'favourite');
      b.dataset.focus = 'fav' + k;
      b.append(
        s.portrait(k),
        el('span', '', s.data.contacts[k]?.nickname || s.api.name(k).split(' ')[0]),
      );
      return b;
    }),
  );
}
function appendConnections(s: Session, bottom: HTMLElement) {
  const extra = actions(
    button('Followers', () => connections(s, s.me, true), 'text'),
    button('Mutuals', () => connections(s, s.me, true, true), 'text'),
    button(
      'Refresh',
      () =>
        s.lock(async () => {
          await s.refresh();
          s.repaint();
        }),
      'text',
    ),
  );
  const contacts = Object.keys(s.data.contacts);
  bottom.append(extra);
  if (contacts.length)
    bottom.append(
      row(
        'Private contacts',
        () => showKeys(s, 'Private contacts', contacts),
        'On this device only',
      ),
    );
}
async function nextNames(s: Session, missing: string[]) {
  let pending = missing.filter((k) => !s.checkedNames.has(k));
  if (!pending.length) {
    s.checkedNames.clear();
    pending = missing;
  }
  const page = pending.slice(0, 160);
  await s.api.profiles(page);
  for (const k of page) s.checkedNames.add(k);
}
function localMatches(s: Session, all: string[], query: string) {
  return all.filter((key) => {
    const p = s.api.people.get(key);
    const fields = [key, p?.name, p?.id, p?.handle, ...Object.values(s.data.contacts[key] ?? {})];
    return fields.some((x) => typeof x === 'string' && x.toLocaleLowerCase().includes(query));
  });
}

function followingColumns(s: Session, v: HTMLElement, search: HTMLInputElement, favourites: string[]) {
  const top = box('intro', box('search', icon('search'), search));
  const bottom = box('directory');
  v.append(box('columns', top, bottom));
  if (!s.followed.size && s.ready)
    top.append(
      h('Who interests you?'),
      hint('Preview a community before choosing who to follow.'),
      button('Find people', () => s.open('Discover'), 'primary'),
    );
  const fav = box('favourites');
  if (favourites.length) top.append(h('Favourites'), fav);
  const tabs = box('relationship'), results = box('');
  bottom.append(
    bar(h('All following'), button('Review', () => s.go('Review', (w) => review(s, w)), 'text')),
    tabs,
    results,
  );
  appendConnections(s, bottom);
  return { top, bottom, tabs, results, fav };
}

export function home(s: Session, v: HTMLElement) {
  if (!s.me) {
    v.append(button('Discover people', () => s.open('Discover'), 'primary'));
    return;
  }
  const search = input('Find a person', s.filter, 'search');
  const favourites = Object.keys(s.data.contacts).filter((k) => s.data.contacts[k]?.favourite);
  const all = unique([
    ...s.all,
    ...Object.keys(s.data.contacts),
    ...Object.values(s.data.groups).flatMap((g) => g.keys),
  ]);
  const { top, bottom, tabs, results, fav } = followingColumns(s, v, search, favourites);
  const jump = button('Show ' + s.newAbove + ' new above', () => s.open('Following'), 'text');
  jump.classList.add('checking');
  bottom.insertBefore(jump, results);
  const count = hint('');
  top.append(count);
  const load = button('Load more names', async () => {
    await nextNames(s, all.filter((k) => !s.api.people.has(k)));
    if (v.isConnected) s.repaint();
  }, 'text');
  const matches = hint('Matches in your address book');
  tabs.append(load, matches);
  const namesChanged = () => {
    if (!v.isConnected) return;
    const missing = all.filter((k) => !s.api.people.has(k)).length;
    const update = () => {
      count.textContent = missing ? missing + ' profiles not loaded.' : '';
      load.hidden = !missing;
    };
    if (v.scrollTop && load.hidden !== !missing) keepPlace(v, update);
    else update();
  };
  const render = () => {
    if (!v.isConnected) return;
    const q = s.filter.trim().toLocaleLowerCase();
    const keys = q ? localMatches(s, all, q) : s.all;
    jump.hidden = !s.newAbove || !!q;
    matches.hidden = !q;
    namesChanged();
    results.replaceChildren(
      keys.length
        ? s.followingList(keys, namesChanged)
        : hint(q ? 'No local matches.' : s.ready ? 'No follows yet.' : 'No saved list.'),
    );
    renderFavourites(s, fav, favourites);
  };
  search.oninput = () => {
    if (/nsec1|ncryptsec1/i.test(search.value)) {
      search.value = '';
      message('Private keys are not accepted.');
    }
    s.filter = search.value;
    s.resetPlace();
    render();
    s.saveView();
  };
  render();
  // Keep private searches local. Only the usual first page and favourites are
  // looked up until the reader browses further or explicitly requests names.
  const first = all.slice(0, 32).filter((k) => s.filter || !s.followed.has(k));
  void s.api.profiles([...favourites.slice(0, 12), ...first]).then(() => {
    if (!v.isConnected) return;
    if (s.filter) keepPlace(v, render);
    else {
      renderFavourites(s, fav, favourites);
      namesChanged();
    }
  }).catch(() => {});
}

export function showKeys(
  s: Session,
  name: string,
  keys: string[],
  note = '',
  detail?: (k: string) => string,
) {
  s.go(name, async (v) => {
    v.append(h(name), hint(note || keys.length + ' people'));
    if (v.isConnected)
      v.append(
        keys.length ? s.list(keys, undefined, detail) : hint('No people found in these results.'),
      );
  });
}
export function connections(s: Session, k: string, reverse: boolean, mutual = false) {
  const name = mutual ? 'Mutuals' : reverse ? 'Followers' : 'Following';
  s.go(name, async (v) => {
    v.append(h(name), hint('Observed on the relays checked. Coverage may be incomplete.'));
    const result = reverse ? await s.api.reverse(k) : undefined;
    const e = result
      ? undefined
      : winners(await s.api.read([{ kinds: [3], authors: [k], limit: 1 }], [k])).get(k);
    const observed = result?.found ?? (e ? members(e) : []);
    const keys = mutual ? observed.filter((id) => s.followed.has(id)) : observed;
    if (v.isConnected)
      v.append(
        hint(keys.length + ' observed' + (result?.partial ? ' · Partial results' : '')),
        s.list(keys),
      );
  });
}

type Detector = new (options: { formats: string[] }) => {
  detect: (source: ImageBitmap) => Promise<Array<{ rawValue: string }>>;
};
const detector = (window as Window & { BarcodeDetector?: Detector }).BarcodeDetector;
async function scan(s: Session) {
  if (!detector) throw problem('QR decoding is unavailable. Paste a public key instead.');
  const file = (
    await fs.pickFile({
      description: 'Choose a public profile QR image',
      accept: [{ mime: 'image/png' }, { mime: 'image/jpeg' }],
    })
  ).entries[0];
  if (!file) return;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0; ; ) {
    s.api.check();
    const part = await fs.read(file.path, { offset, length: 65536 });
    parts.push(Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0)));
    offset += part.bytesRead;
    if (offset > 2 * 1024 * 1024 || !part.bytesRead) throw problem('Choose a smaller QR image.');
    if (part.eof) break;
  }
  const bitmap = await createImageBitmap(new Blob(parts));
  try {
    const result = await new detector({ formats: ['qr_code'] }).detect(bitmap);
    const key = safeQuery(result[0]?.rawValue ?? '');
    if (!isKey(key) && !/^(npub|nprofile)1/i.test(key))
      throw problem('No public profile QR found.');
    await lookup(s, key);
  } finally {
    bitmap.close();
  }
}
async function lookup(s: Session, value: string, relay = '') {
  const q = safeQuery(value);
  if (!q) throw problem('Enter a name, public key or interest.');
  if (isKey(q)) {
    s.who(q);
    return;
  }
  if (/^(npub|nprofile)1/i.test(q)) {
    if (!has('common')) throw problem('This shell cannot decode that key.');
    const r = await common.decodeNip19(q);
    const k = r.nip19Type === 'npub' ? r.hex : r.nip19Type === 'nprofile' ? r.pubkey : undefined;
    if (!r.ok || !k || !isKey(k)) throw problem('Check this public reference.');
    s.who(k);
    return;
  }
  const topic = q.startsWith('#');
  const filter: NostrFilter & { search?: string } = topic
    ? { kinds: [1], '#t': [q.slice(1).toLowerCase()], limit: 80 }
    : { kinds: [0], search: q, limit: 48 };
  const destination = topic ? undefined : searchRelay(relay);
  const cached = [...s.api.people]
    .filter(([, p]) =>
      [p.name, p.id, p.handle].some((x) => x.toLowerCase().includes(q.toLowerCase())),
    )
    .map(([k]) => k);
  const local = !topic && !destination;
  const page = local ? { rows: [], partial: false } : await s.api.query([filter], undefined, destination).catch(() => {
    s.api.check();
    if (topic) throw problem('Topic search unavailable. Try another topic or a public key.');
    return { rows: [], partial: true };
  });
  s.api.ingest(page.rows);
  const keys = unique([...page.rows.map((e) => e.pubkey), ...(topic ? [] : cached)]).filter(
    (k) => topic || !q.includes('@') || s.api.people.get(k)?.id.toLowerCase() === q.toLowerCase(),
  );
  showKeys(
    s,
    q,
    keys,
    (local
      ? 'Only loaded profiles were searched. Choose a secure search relay under Public search options to search further. '
      : page.partial ? 'Search incomplete. Showing available matches. Try another relay or a public key. ' : '') +
      (topic
        ? 'People posting about this topic.'
        : 'Public profile matches. Check the full key. Addresses are self-reported.'),
  );
}
export async function discover(s: Session, v: HTMLElement) {
  const i = input('Name, address, public key or #topic', '', 'search');
  const form = el('form', 'search');
  const relay = input('Search relay (wss://)', '', 'url');
  const submit = button(
    'Search',
    async () => {
      await lookup(s, i.value, relay.value.trim());
    },
    'text',
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    submit.click();
  };
  const addressButton = button('', async () => {
    const target = identifier(i.value);
    if (!target || !has('resource')) return;
    const key = await addressMatch(s.api, target).catch(() => undefined);
    s.api.check();
    if (!v.isConnected || identifier(i.value)?.address !== target.address) return;
    if (!key) throw problem('Could not confirm this address. Search loaded profiles or paste a public key.');
    showKeys(s, target.address, [key], 'The domain and the public profile agree on this address. Check the full key.');
  }, 'outline');
  addressButton.hidden = true;
  i.oninput = () => {
    if (/nsec1|ncryptsec1/i.test(i.value)) {
      i.value = '';
      message('Private keys are not accepted.');
    }
    const target = has('resource') && identifier(i.value);
    addressButton.hidden = !target;
    addressButton.textContent = target ? 'Check ' + target.name + ' with ' + target.domain : '';
  };
  form.append(icon('search'), i, submit);
  const notice = hint('');
  const updateNotice = () => {
    const target = searchRelay(relay.value.trim());
    notice.hidden = !target;
    notice.textContent = target ? 'Public name searches go to ' + target : '';
  };
  relay.oninput = updateNotice;
  updateNotice();
  const options = el('details');
  options.append(
    el('summary', '', 'Public search options'),
    hint(
      'Names and addresses stay local unless you choose a search relay. Search sends your words to that relay. Checking an address contacts its domain.',
    ),
    actions(...['search.nos.today', 'relay.ditto.pub'].map(host =>
      button(host, () => { relay.value = 'wss://' + host; updateNotice(); }, 'outline'),
    )),
    relay,
    button('Clear search relay', () => { relay.value = ''; updateNotice(); }, 'text'),
  );
  const left = box('intro', form, addressButton, notice, options);
  if (has('fs') && detector) left.append(button('Scan QR image', () => scan(s), 'text'));
  left.append(
    h('Interests'),
    actions(
      ...['Photography', 'Music', 'Art', 'Nostr'].map((t) =>
        button('#' + t, () => lookup(s, '#' + t), 'outline'),
      ),
    ),
  );
  if (s.ready && s.followed.size)
    left.append(
      row(
        'People you may know',
        () => s.go('Suggestions', (w) => suggestions(s, w)),
        'Through people you follow',
      ),
    );
  const right = box('directory', h('Follow packs'));
  v.append(box('columns', left, right));
  const r = await s.api.query([{ kinds: [39089], limit: 60 }]);
  const packs = [
    ...winners(
      r.rows.filter((e) => e.kind === 39089 && tag(e, 'd')),
      address,
    ).values(),
  ];
  await s.api.profiles(unique(packs.map((e) => e.pubkey)).slice(0, 32));
  if (!v.isConnected) return;
  for (const e of packs) {
    const b = row(
      title(e),
      () => s.go('Members', (w) => pack(s, w, e)),
      members(e).length + ' people · ' + s.api.name(e.pubkey),
    );
    b.prepend(s.media.picture(tag(e, 'image') || tag(e, 'picture'), title(e)));
    b.dataset.focus = e.id;
    right.append(b);
  }
  if (r.partial || !packs.length)
    right.append(
      hint(r.partial ? 'Some packs could not be loaded.' : 'No packs found on these relays.'),
      button('Retry', () => s.paint(), 'outline'),
    );
}
async function suggestions(s: Session, v: HTMLElement) {
  v.append(
    h('People you may know'),
    hint('Based on public lists from up to 32 people you follow.'),
  );
  const keys = s.all.slice(0, 32);
  const events = await s.api.read(
    keys.map((k) => ({ kinds: [3], authors: [k], limit: 1 })),
    keys,
  );
  const links = new Map<string, string[]>();
  for (const e of winners(events).values())
    for (const k of members(e))
      if (!s.followed.has(k) && k !== s.me) {
        if (!links.has(k)) links.set(k, []);
        links.get(k)!.push(e.pubkey);
      }
  const ids = [...links.keys()]
    .sort((a, b) => links.get(b)!.length - links.get(a)!.length)
    .slice(0, 100);
  await s.api.profiles([...keys, ...ids.slice(0, 32)]);
  if (v.isConnected)
    v.append(
      ids.length
        ? s.list(
            ids,
            undefined,
            (k) =>
              'Followed by ' +
              links
                .get(k)!
                .slice(0, 3)
                .map((j) => s.api.name(j))
                .join(', '),
          )
        : hint('No new connections found.'),
    );
}
export async function posts(s: Session, v: HTMLElement, keys: string[]) {
  if (!keys.length) return;
  const authors = keys.slice(0, 32);
  const r = await s.api.query([{ kinds: [1], authors, limit: 24 }], authors);
  if (!v.isConnected) return;
  if (r.partial || keys.length > 32)
    v.append(hint('Sample from up to 32 members. Results may be incomplete.'));
  for (const e of r.rows
    .filter((e) => authors.includes(e.pubkey) && e.kind === 1)
    .sort(newest)
    .slice(0, 10)) {
    const image = e.content.match(/https:\/\/[^\s]+\.(jpg|png|webp|jpeg)\b/i)?.[0];
    const post = el('article');
    if (keys.length > 1) post.append(s.line(e.pubkey));
    post.append(el('p', 'copy', image ? e.content.replace(image, '') : e.content));
    if (image) post.append(s.media.picture(image, '', 'photo'));
    v.append(post);
  }
  if (!r.rows.length) v.append(hint('No recent posts found here.'));
}
