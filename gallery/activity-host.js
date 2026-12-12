// Offline gallery fixtures. These events never leave this iframe or enter the guest build.
export function installActivityHost(sample = {}) {
  const id = (n) => n.toString(16).padStart(64, '0');
  const [me, maya, lee, jo, second] = [1, 2, 3, 4, 5].map(id);
  const now = Math.floor(Date.now() / 1000);
  let seq = 200,
    account = me;
  const events = [],
    streams = new Set(),
    listeners = new Set(),
    memory = new Map(),
    sends = [],
    queries = [],
    images = [];
  const picture = (key) => 'https://sample.invalid/' + key + '.jpg';
  function make(pubkey, kind, content, tags = [], time = now - 9000) {
    const event = {
      kind,
      pubkey,
      content,
      tags,
      id: id(seq++),
      created_at: time,
      sig: 'f'.repeat(128),
    };
    events.push(event);
    return event;
  }
  const names = [
    'Mira Vale',
    'Maya Chen',
    'Lee Park',
    'Jo North',
    'Alex Torres',
    'Becca Lane',
    'Oscar Reed',
    'Finn Bell',
  ];
  for (let i = 1; i <= 45; i++)
    make(
      id(i),
      0,
      JSON.stringify({
        name: names[i - 1] || 'Reader ' + i,
        picture: picture(i),
      }),
    );
  const article = make(
    me,
    30023,
    'The tide was still. We waited for the sun to clear the headland.',
    [
      ['d', 'pools'],
      ['title', 'The pools at first light'],
      ['image', picture('pools')],
    ],
  );
  const addr = '30023:' + me + ':pools';
  const root = [
    ['A', addr],
    ['K', '30023'],
    ['P', me],
  ];
  const first = [...root, ['a', addr], ['k', '30023'], ['p', me]];
  const question = make(
    maya,
    1111,
    'How did you get such a clear shot through the water? Did you use a filter?',
    first,
    now - 480,
  );
  const link = make(
    lee,
    1111,
    'Could you share the link to the full set? The one at the end won’t open.',
    first,
    now - 960,
  );
  const note = make(me, 1, 'First light on the ridge.');
  const quote = make(
    jo,
    1,
    'This is the path I was telling you about. Go early for that soft light.',
    [['q', note.id]],
    now - 2040,
  );
  const indirect = make(
    jo,
    1111,
    'I had the same question about the filter.',
    [...root, ['e', question.id], ['k', '1111'], ['p', maya], ['p', me]],
    now - 3600,
  );
  const forMe = [
    ['e', article.id],
    ['a', addr],
    ['p', me],
  ];
  for (let i = 0; i < 40; i++)
    make(id(i + 6), 7, ['❤️', '🔥', '👏'][i % 3], forMe, now - 120 - i * 240);
  for (let i = 0; i < 12; i++)
    make(
      i ? id(i + 10) : jo,
      16,
      '',
      [...forMe, ['k', '30023']],
      now - 240 - i * 300,
    );
  make(maya, 3, '', [
    ['p', me],
    ['p', jo],
  ]);
  make(jo, 3, '', [['p', lee]]);
  const match = (e, filter) =>
    Object.entries(filter).every(([k, v]) => {
      if (k.startsWith('#'))
        return e.tags.some((t) => t[0] === k.slice(1) && v.includes(t[1]));
      if (k === 'kinds') return v.includes(e.kind);
      if (k === 'authors') return v.includes(e.pubkey);
      if (k === 'ids') return v.includes(e.id);
      if (k === 'since') return e.created_at >= v;
      if (k === 'until') return e.created_at <= v;
      return true;
    });
  function emit(e) {
    for (const s of streams)
      if (s.filters.some((f) => match(e, f))) s.event?.({ event: e });
  }
  function arrive(n = 5) {
    for (let i = 1; i <= n; i++)
      emit(make(maya, 1111, 'New question ' + i, first, now + i));
  }
  const host = (window.activityDemo = {
    me,
    maya,
    lee,
    jo,
    second,
    events,
    article,
    addr,
    first,
    note,
    question,
    link,
    quote,
    indirect,
    make,
    emit,
    arrive,
    memory,
    sends,
    queries,
    images,
    streams,
    id,
    now,
    zaps: [],
    mutes: [],
    following: [maya, id(6), id(7), id(8)],
    change(k) {
      account = k;
      for (const fn of listeners) fn(k);
    },
  });
  window.napplet = {
    identity: {
      getPublicKey: async () => account,
      getFollows: async () => host.following,
      getRelays: async () => ({}),
      getMutes: async () => host.mutes,
      getZaps: async () => host.zaps,
      onChanged(fn) {
        listeners.add(fn);
        return { close: () => listeners.delete(fn) };
      },
    },
    storage: {
      getItem: async (k) => memory.get(k) ?? null,
      setItem: async (k, v) => memory.set(k, v),
      removeItem: async (k) => memory.delete(k),
    },
    resource: {
      async bytes(url) {
        images.push(url);
        const data = sample.images?.[url];
        if (!data) throw Error('No image');
        return new Blob([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], {
          type: 'image/jpeg',
        });
      },
    },
    outbox: {
      async query(filters) {
        queries.push(filters);
        if (host.offline) throw Error('offline');
        const rows = events
          .filter((e) => filters.some((f) => match(e, f)))
          .sort((a, b) => b.created_at - a.created_at)
          .slice(0, 200);
        return {
          events: rows.map((event) => ({ event })),
          incomplete: !!host.partial,
        };
      },
      subscribe(filters) {
        const sub = { filters };
        streams.add(sub);
        return {
          on(k, fn) {
            sub[k] = fn;
          },
          close() {
            streams.delete(sub);
          },
        };
      },
      async publish(template, options) {
        sends.push({ template, options });
        if (host.decline) return { ok: false, error: 'user-denied' };
        const event = make(
          account,
          template.kind,
          template.content,
          template.tags,
          template.created_at,
        );
        if (host.lose)
          return {
            ok: false,
            eventId: event.id,
            error: 'publication result unknown',
          };
        emit(event);
        return {
          ok: true,
          event,
          eventId: event.id,
          relays: { 'wss://relay.example.com': true },
        };
      },
    },
  };
  if (sample.arrivals) setTimeout(() => arrive(), 1100);
}

export async function activityPhotos() {
  const img = new Image();
  img.src = 'sample-art.png';
  await img.decode();
  const images = {};
  for (const [key, x, y, w, h] of [
    ['pools', 825, 158, 690, 299],
    [2, 35, 269, 88, 88],
    [3, 35, 785, 88, 88],
    [4, 35, 1206, 87, 86],
    [1, 844, 1138, 60, 60],
    [6, 1668, 477, 66, 66],
    [7, 1668, 568, 66, 66],
    [8, 1668, 659, 66, 66],
  ]) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
    images['https://sample.invalid/' + key + '.jpg'] = c
      .toDataURL('image/jpeg', 0.93)
      .split(',')[1];
  }
  return images;
}
