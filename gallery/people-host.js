// Synthetic gallery account. This file is never imported by the guest.
export function installPeopleHost(sample = {}) {
  const key = (n) => n.toString(16).padStart(64, '0'),
    owner = key(101),
    second = key(102);
  const range = (start, n) => Array.from({ length: n }, (_, i) => key(i + start));
  const media = (name) => 'https://sample.invalid/' + name + '.jpg';
  const events = [],
    memory = new Map(),
    calls = [],
    changes = new Set();
  let active = owner,
    serial = 50000,
    now = Math.floor(Date.now() / 1000) - 3600;
  function emit(pubkey, kind, tags, content = '', created_at = ++now) {
    const event = {
      pubkey,
      kind,
      tags,
      content,
      created_at,
      id: key(++serial),
      sig: '0'.repeat(128),
    };
    events.unshift(event);
    return event;
  }
  const names = [
    'Ari Chen',
    'Becca Lane',
    'Finn Bell',
    'Jo North',
    'Mei',
    'Oscar',
    'Pia Rowe',
    'Robin Lake',
    'Tessa Lin',
    'Uma Liu',
    'Val Cruz',
    'Wen Lee',
    'Yuri Hill',
    'Zoe Blue',
    'Mira Vale',
    'Sam Ito',
    'June Lau',
    'Casey Lake',
    'Casey Lake',
    'Chris Owens',
    'Dev Park',
    'Emi Lake',
    'Eve James',
    'Fern Ray',
    'Gil Lee',
    'Hallie Page',
    'Imani Gray',
    'Jasper West',
    'Kai Anderson',
    'Linn Lee',
    'Mina West',
    'Noah Li',
    'Olive Chan',
    'Petra Tang',
  ];
  const profile = (k, name, pic) =>
    emit(
      k,
      0,
      [],
      JSON.stringify({
        display_name: name,
        name: name.toLowerCase().replace(' ', ''),
        picture: pic,
        about:
          k === key(15)
            ? 'Photographer on the west coast. Low tides, soft light and long walks.'
            : k === key(7)
              ? 'Moved to a new account.'
              : '',
        nip05:
          name.split(' ')[0].toLowerCase() +
          '@' +
          (k === key(15) ? 'coast' : 'example') +
          '.example',
        banner: k === key(15) ? media('coast') : '',
      }),
    );
  names.forEach((name, i) => profile(key(i + 1), name, media(name.split(' ')[0].toLowerCase())));
  profile(owner, 'Alex Stone', '');
  profile(second, 'River Moss', '');
  const tag = (k) => ['p', k, 'wss://example.invalid', 'friend'];
  const replace = (keys, who = owner) =>
    emit(who, 3, [['other', 'preserve'], ...keys.map(tag)], 'preserve');
  const initial = range(1, sample.size ?? 14);
  replace(initial);
  replace([], second);
  for (let i = 1; i <= 16; i++) replace([key(15), key(1), ...(i % 2 ? [owner] : [])], key(i));
  replace([key(15)], key(13));
  const current = (who = active) => events.find((e) => e.kind === 3 && e.pubkey === who);
  const follows = () =>
    current()
      .tags.filter((t) => t[0] === 'p')
      .map((t) => t[1]);
  const edition = (keys) =>
    emit(key(4), 39089, [
      ['title', 'Coastal photographers'],
      ['image', media('pack')],
      ['d', 'coast'],
      ...keys.map(tag),
    ]);
  const pack = [...range(15, 3), key(3), ...range(18, 17), key(4), key(5), key(6)];
  edition(pack);
  emit(key(16), 1, [['t', 'photography']], 'The last ferry cuts a bright line through the fog.');
  emit(key(17), 1, [['t', 'photography']], 'First frame on my new roll of film.');
  emit(
    key(15),
    1,
    [['t', 'photography']],
    'Low tide this morning. A small world between the rocks.\n' + media('tide'),
  );
  for (const n of [4, 7, 13]) emit(key(n), 1, [], 'On the coast.', now - n * 30 * 86400);
  memory.set(
    'people.1.' + owner + '.book',
    JSON.stringify({
      contacts: Object.fromEntries(range(4, 3).map((k) => [k, { favourite: true }])),
      groups: { walks: { name: 'Coast walks', keys: [key(3), key(4), key(15)] } },
      packs: {},
    }),
  );
  const demo = (window.peopleDemo = {
    events,
    key,
    owner,
    second,
    current,
    calls,
    memory,
    pack,
    initial,
    edition,
    follows,
    replace,
    range,
    emit,
    profile,
    change(k) {
      active = k;
      for (const fn of changes) fn(k);
    },
    partial: false,
    deny: false,
    lost: false,
    quota: false,
  });
  function mutate(remove, values) {
    const keys = values.map((v) => v.slice(5));
    calls.push([remove ? 'unfollow' : 'follow', keys, active]);
    if (demo.deny || demo.declineAt === calls.filter((c) => c[0] === 'follow').length)
      return { ok: false, error: 'user-denied' };
    const old = current();
    const next = emit(
      active,
      3,
      remove
        ? old.tags.filter((t) => t[0] !== 'p' || !keys.includes(t[1]))
        : [...old.tags, ...keys.map((k) => ['p', k])],
      old.content,
    );
    if (demo.lost) {
      demo.stale = old;
      throw Error('Lost receipt');
    }
    return { ok: true, eventId: next.id };
  }
  const matches = (e, f) =>
    (!f.kinds || f.kinds.includes(e.kind)) &&
    (!f.authors || f.authors.includes(e.pubkey)) &&
    (!f.search || e.content.toLowerCase().includes(f.search.toLowerCase())) &&
    Object.keys(f)
      .filter((k) => k.startsWith('#'))
      .every((k) => e.tags.some((t) => t[0] === k.slice(1) && f[k].includes(t[1])));
  function editList(remove, list, items, options = {}) {
    calls.push([remove ? 'list-remove' : 'list', list, items, options]);
    if (demo.deny) return { ok: false, error: 'user-denied' };
    const current = events.find(event => event.pubkey === active && event.kind === list.kind &&
      (!list.identifier || event.tags.some(t => t[0] === 'd' && t[1] === list.identifier)));
    if (!current && !options.create) return { ok: false, error: 'list-not-found' };
    const before = current?.tags ?? (list.identifier ? [['d', list.identifier], ['title', options.title]] : []);
    const keys = new Set(items.map(item => item.value));
    const tags = remove
      ? before.filter(t => t[0] !== 'p' || !keys.has(t[1]))
      : [...before, ...[...keys].filter(k => !before.some(t => t[0] === 'p' && t[1] === k)).map(k => ['p',k])];
    emit(active, list.kind, tags, current?.content);
    return { ok: true };
  }
  window.napplet = {
    identity: {
      getPublicKey: async () => active,
      getFollows: async () => follows().slice(0, 256),
      getMutes: async () => [key(3)],
      onChanged(fn) {
        changes.add(fn);
        return {
          close() {
            changes.delete(fn);
          },
        };
      },
    },
    storage: {
      getItem: async (k) => memory.get(k) ?? null,
      setItem: async (k, v) => {
        if (demo.quota) throw Error('Quota');
        memory.set(k, v);
      },
    },
    relay: {}, // Grant marker only. People reads through Outbox.
    outbox: {
      async query(filters) {
        calls.push(['query', filters]);
        const rows = new Set();
        for (const f of filters)
          for (const event of events
            .filter((e) => matches(e, f))
            .sort((a, b) => b.created_at - a.created_at)
            .slice(0, f.limit ?? 200)) {
            if (demo.stale && event.kind === 3 && event.pubkey === active) {
              rows.add(demo.stale);
              continue;
            }
            rows.add(event);
          }
        return {
          events: [...rows].map((event) => ({ event, sidecar: { relayHints: [] } })),
          incomplete: demo.partial,
        };
      },
    },
    common: {
      encodeNip19: async (input) => ({
        ok: true,
        value: input.hex ? 'npub1' + input.hex : 'naddr1sample',
      }),
      decodeNip19: async (value) => ({
        ok: true,
        nip19Type: value.split('1')[0],
        hex: value.slice(5),
        pubkey: value.slice(9),
      }),
      follow: async (...keys) => mutate(false, keys),
      unfollow: async (...keys) => mutate(true, keys),
      report: async (...args) => {
        calls.push(['report', args]);
        return { ok: true };
      },
    },
    intent: {
      open: async (...args) => {
        calls.push(['open', args]);
        return { ok: false };
      },
    },
    lists: {
      supported: async () =>
        [30000, 39089, 10000].map((kind) => ({ kind, supportedItemTypes: ['pubkey'] })),
      add: async (list, items, options) => editList(false, list, items, options),
      remove: async (list, items, options) => editList(true, list, items, options),
    },
    resource: {
      async bytes(url) {
        const b = sample.images?.[url];
        if (!b) throw Error('No photo');
        return new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
      },
    },
  };
  if (sample.readOnly) delete window.napplet.common;
}
export async function peoplePhotos() {
  const image = new Image();
  image.src = 'sample-art.png';
  await image.decode();
  const images = {};
  for (const [name, x, y, w, h] of [
    ['jo', 32, 282, 130, 145],
    ['mei', 185, 282, 130, 145],
    ['oscar', 350, 282, 135, 141],
    ['ari', 31, 610, 67, 70],
    ['becca', 31, 720, 67, 70],
    ['finn', 31, 816, 67, 70],
    ['mira', 543, 500, 67, 71],
    ['sam', 543, 607, 67, 71],
    ['june', 543, 710, 67, 71],
    ['coast', 1235, 88, 270, 237],
    ['pack', 543, 92, 450, 186],
    ['tide', 1063, 762, 430, 213],
  ]) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(image, x, y, w, h, 0, 0, w, h);
    images['https://sample.invalid/' + name + '.jpg'] = c
      .toDataURL('image/jpeg', 0.9)
      .split(',')[1];
  }
  return images;
}
