// The gallery and browser tests use this offline account. Nothing here enters the guest artifact.
export function installNotesHost(sample = {}) {
  const id = (n) => n.toString(16).padStart(64, '0');
  const owner = id(100),
    second = id(101),
    lee = id(102),
    maya = id(103),
    jules = id(104),
    robin = id(105);
  let account = owner,
    now = Math.floor(Date.now() / 1000),
    seq = 200,
    deny = false,
    loseAck = false;
  const events = [],
    streams = new Set(),
    changes = new Set(),
    memory = new Map(),
    saved = new Map(),
    reactions = [];
  const followSets = new Map([
    [owner, new Set([maya, jules])],
    [second, new Set()],
  ]);
  const getSaved = () => {
    if (!saved.has(account)) saved.set(account, new Set());
    return saved.get(account);
  };
  const f1 = '64bfa9abffe5b18d0731eed57b38173adc2ba89bf87c168da90517f021e722b5';
  const f2 = 'e771af0b05c8e95fcdf6feb3500544d2fb1ccd384788e9f490bb3ee28e8ed66f';
  const make = (pubkey, kind, content, tags = [], time = now - 7200) => {
    const event = {
      pubkey,
      kind,
      content,
      tags,
      created_at: time,
      id: id(seq++),
      sig: 'f'.repeat(128),
    };
    events.push(event);
    return event;
  };
  for (const [key, name, photo] of [
    [lee, 'Lee Park', 'lee'],
    [maya, 'Maya Wu', ''],
    [jules, 'Jules Chan', 'jules'],
    [robin, 'Robin', 'robin'],
    [owner, 'You', ''],
    [f1, 'Field Notes', ''],
    [f2, 'Napplet Developers', ''],
  ])
    make(
      key,
      0,
      JSON.stringify({
        name,
        picture: photo ? 'https://sample.invalid/' + photo + '.jpg' : '',
      }),
    );
  const original = make(
    lee,
    1,
    'First light on the ridge. We took the coast path and had the overlook to ourselves.\nhttps://sample.invalid/ridge.jpg',
  );
  make(
    maya,
    6,
    '',
    [
      ['e', original.id, 'wss://lee.example'],
      ['p', lee],
    ],
    now - 7000,
  );
  make(
    jules,
    6,
    '',
    [
      ['e', original.id, 'wss://lee.example'],
      ['p', lee],
    ],
    now - 6800,
  );
  make(
    jules,
    1,
    'The ferry is running again. Best seat is the last bench on the upper deck.',
    [],
    now - 10800,
  );
  make(robin, 1, 'I could see the islands from there on Saturday.', [
    ['e', original.id, '', 'root'],
    ['p', lee],
  ]);
  make(f1, 39089, '', [
    ['d', 'frwuenx3icsi'],
    ['title', 'Photography'],
    ['p', maya],
    ['p', lee],
  ]);
  make(f2, 39089, '', [
    ['d', 'f4890691-ed98-4664-968f-d3936bc5c2fe'],
    ['title', 'Napplet Developers'],
    ['p', jules],
  ]);
  make(robin, 39089, '', [
    ['d', 'coast'],
    ['title', 'Coastal walkers'],
    ['p', robin],
    ['p', lee],
  ]);
  function matches(e, f) {
    return (
      (!f.kinds || f.kinds.includes(e.kind)) &&
      (!f.authors || f.authors.includes(e.pubkey)) &&
      (!f.ids || f.ids.includes(e.id)) &&
      e.created_at >= (f.since ?? 0) &&
      e.created_at <= (f.until ?? Infinity) &&
      Object.keys(f)
        .filter((k) => k.startsWith('#'))
        .every((k) =>
          e.tags.some((t) => t[0] === k.slice(1) && f[k].includes(t[1])),
        )
    );
  }
  const eventRow = event => ({
    event,
    sidecar: { relayHints: [event.pubkey === lee ? 'wss://lee.example' : 'wss://following.example'] },
  });
  function broadcast(e) {
    for (const s of streams)
      if (s.filters.some((f) => matches(e, f))) s.event?.(eventRow(e));
  }
  const arrive = (count = 20) => {
    for (let i = 0; i < count; i++)
      broadcast(
        make(
          maya,
          1,
          'Field note ' + (i + 1) + ' from the coast path.',
          [],
          now + i + 1,
        ),
      );
  };
  const demo = {
    owner,
    second,
    original,
    lee,
    maya,
    jules,
    robin,
    events,
    reactions,
    memory,
    saved,
    arrive,
    emit: (...args) => {
      const e = make(...args);
      broadcast(e);
      return e;
    },
    change: (key) => {
      account = key;
      if (!followSets.has(key)) followSets.set(key, new Set());
      for (const fn of changes) fn(key);
    },
    decline: () => {
      deny = true;
    },
    loseAck: () => {
      loseAck = true;
    },
  };
  window.notesDemo = demo;
  window.napplet = {
    identity: {
      getPublicKey: async () => account,
      getFollows: async () => [...followSets.get(account)],
      getList: async () => [],
      onChanged(fn) {
        changes.add(fn);
        return {
          close() {
            changes.delete(fn);
          },
        };
      },
    },
    outbox: {
      async query(filters) {
        const results = new Map();
        for (const f of filters) {
          for (const e of events
            .filter((e) => matches(e, f))
            .sort((a, b) => b.created_at - a.created_at)
            .slice(0, f.limit ?? 200))
            results.set(e.id, eventRow(e));
        }
        return { events: [...results.values()] };
      },
      async getEvent(key) {
        const event = events.find(e => e.id === key);
        return { result: event && eventRow(event) };
      },
      subscribe(filters) {
        const s = { filters };
        streams.add(s);
        return {
          on(k, fn) {
            s[k] = fn;
          },
          close() {
            streams.delete(s);
          },
        };
      },
      async publish(template) {
        if (deny) {
          deny = false;
          return { ok: false, error: 'user-denied' };
        }
        const event = make(
          account,
          template.kind,
          template.content,
          template.tags,
          template.created_at,
        );
        if (loseAck) {
          loseAck = false;
          return {
            ok: false,
            error: 'publication result unknown',
            eventId: event.id,
          };
        }
        broadcast(event);
        return { ok: true, eventId: event.id, event };
      },
    },
    storage: {
      getItem: async (k) => memory.get(k) ?? null,
      setItem: async (k, v) => {
        memory.set(k, v);
      },
      removeItem: async (k) => {
        memory.delete(k);
      },
    },
    common: {
      react: async (key, reaction) => {
        reactions.push([key, reaction]);
        return { ok: true };
      },
      encodeNip19: async (input) => ({ ok: true, value: input.hex }),
      unfollow: async (...keys) => {
        for (const k of keys) followSets.get(account).delete(k);
        return { ok: true };
      },
      follow: async (...keys) => {
        for (const k of keys) followSets.get(account).add(k);
        return { ok: true };
      },
    },
    lists: {
      supported: async () => [
        {
          kind: 10003,
          type: 'bookmarks',
          addressable: false,
          privateItems: true,
          supportedItemTypes: ['event'],
        },
      ],
      add: async (_list, items) => {
        if (items.some((i) => i.visibility !== 'private'))
          throw Error('Expected private entries');
        for (const i of items) getSaved().add(i.value);
        return { ok: true };
      },
      remove: async (_list, items) => {
        for (const i of items) getSaved().delete(i.value);
        return { ok: true };
      },
    },
    resource: {
      async bytes(url) {
        const b = sample.images?.[url];
        if (!b) throw Error('Image unavailable');
        return new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], {
          type: 'image/jpeg',
        });
      },
    },
  };
  if (sample.arrivals) setTimeout(() => arrive(20), 1300);
}

export async function notesPhotos() {
  const image = new Image();
  image.src = 'sample-art.png';
  await image.decode();
  const images = {};
  for (const [name, x, y, w, h] of [
    ['ridge', 34, 579, 557, 259],
    ['lee', 36, 317, 86, 85],
    ['jules', 36, 973, 81, 80],
    ['robin', 660, 1027, 83, 82],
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
