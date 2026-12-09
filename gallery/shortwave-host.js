// The gallery injects this self-contained demo host into the sandbox. Only the guest ships to shells.
export function installShortwaveHost(sample) {
  const owner = 'a'.repeat(64);
  const memory = new Map(),
    rooms = sample.rooms.map((r) => ({
      ...r,
      address: 'neighborhood://' + r.id,
      ...(r.id === 'nearby' ? {} : { offer: {} }),
    }));
  const directory = () => rooms.map((r) => ({ ...r }));
  const listeners = new Set(),
    streams = new Set(),
    events = new Map();
  let n = 0;
  const now = Math.floor(Date.now() / 1000);
  for (const [id, name, content, minutes] of sample.messages) {
    const key = name === 'You' ? owner : name.charCodeAt(0).toString(16).repeat(32);
    const e = {
      kind: 1,
      tags: [
        ['t', 'room-chat'],
        ['n', name],
      ],
      content,
      created_at: now - minutes * 60,
      pubkey: key,
      id: (++n).toString(16).padStart(64, '0'),
    };
    if (!events.has(id)) events.set(id, []);
    events.get(id).push(e);
  }
  const addressed = (options) => rooms.find((r) => r.address === options.relays[0]);
  const notify = () => listeners.forEach((f) => f());
  window.napplet = {
    identity: {
      getPublicKey: async () => owner,
      getProfile: async () => ({ name: 'Mira' }),
      onChanged: () => ({ close() {} }),
    },
    storage: {
      keys: async () => [...memory.keys()],
      getItem: async (k) => memory.get(k) ?? null,
      setItem: async (k, v) => {
        memory.set(k, v);
      },
      removeItem: async (k) => {
        memory.delete(k);
      },
    },
    neighbor: {
      list: async () => directory(),
      info: async () => ({ features: ['create', 'invite'] }),
      onEvent: (f) => {
        listeners.add(f);
        return { close: () => listeners.delete(f) };
      },
      create: async ({ name }) => {
        const id = 'room-' + ++n;
        const r = { id, name, reachable: 0, address: 'neighborhood://' + id, offer: {} };
        rooms.push(r);
        notify();
        return r;
      },
      invite: async () => ({ status: 'cancelled' }),
    },
    outbox: {
      query: async (filters, options) => ({
        events: (events.get(addressed(options)?.id) ?? []).map((event) => ({ event })),
      }),
      subscribe: (filters, options) => {
        const row = { room: addressed(options)?.id };
        streams.add(row);
        return {
          on(type, f) {
            if (type === 'event') row.receive = f;
          },
          close() {
            streams.delete(row);
          },
        };
      },
      publish: async (template, options) => {
        const room = addressed(options);
        if (!room?.reachable || options.toOutbox !== false) throw Error('Room unavailable');
        const match = (events.get(room.id) ?? []).find(
          (e) => e.pubkey === owner && JSON.stringify(e.tags) === JSON.stringify(template.tags),
        );
        const e = match ?? { ...template, pubkey: owner, id: (++n).toString(16).padStart(64, '0') };
        if (!events.has(room.id)) events.set(room.id, []);
        if (!match) events.get(room.id).push(e);
        for (const s of streams) if (s.room === room.id) s.receive?.({ event: e });
        return { ok: true, event: e, eventId: e.id, relays: { [room.address]: true } };
      },
    },
  };
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'shortwave-demo-physics') return;
    const room = rooms.find((r) => r.id === 'physics');
    room.reachable = e.data.connected === true ? 3 : 0;
    notify();
  });
}
