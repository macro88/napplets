// Gallery-only host. Original sound studies and all state stay inside this preview.
export function installPodcastHost(sample) {
  const saved = new Map(),
    sessions = new Map(),
    changes = new Set();
  let account = sample.identity;
  const now = Math.floor(Date.now() / 1000);
  // Keep the offline preview's recent posts within the two-week feed window.
  const events = sample.events.map(event => event.kind === 1 && sample.sampleTime
    ? { ...event, created_at: now - (sample.sampleTime - event.created_at) }
    : event);
  function matches(e, f) {
    return (!f.kinds || f.kinds.includes(e.kind)) &&
      (!f.authors || f.authors.includes(e.pubkey)) &&
      (!f.ids || f.ids.includes(e.id)) &&
      (!f["#d"] || e.tags.some(([k, v]) => k === "d" && f["#d"].includes(v))) &&
      e.created_at >= (f.since ?? 0) && e.created_at <= (f.until ?? Infinity);
  }
  let next = 0;
  function decode(data, type) {
    return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
      type,
    });
  }
  function state(s) {
    return {
      status: s.audio.ended ? "stopped" : s.audio.paused ? "paused" : "playing",
      position: s.audio.currentTime,
      duration: Number.isFinite(s.audio.duration) ? s.audio.duration : 24,
      ...(s.audio.ended ? { reason: "ended" } : {}),
    };
  }
  function emit(s) {
    const value = state(s);
    for (const fn of s.state) fn(value);
  }
  function close(id, reason) {
    const s = sessions.get(id);
    if (!s) return;
    sessions.delete(id);
    s.audio.pause();
    s.audio.removeAttribute("src");
    s.audio.load();
    s.audio.remove();
    URL.revokeObjectURL(s.url);
    for (const fn of s.ended) fn({ sessionId: id, reason });
  }
  function listen(id, channel, fn) {
    const s = sessions.get(id);
    if (!s) return { close() {} };
    s[channel].add(fn);
    if (channel === "caps") fn(["play", "pause", "seek", "stop"]);
    if (channel === "state") fn(state(s));
    return { close: () => s[channel].delete(fn) };
  }
  window.napplet = {
    storage: {
      getItem: async (k) => saved.get(k) ?? null,
      setItem: async (k, v) => {
        saved.set(k, v);
      },
      removeItem: async (k) => {
        saved.delete(k);
      },
    },
    outbox: {
      async query(filters) {
        const found = new Map();
        for (const filter of filters) {
          const rows = events.filter(event => matches(event, filter))
            .sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id));
          for (const event of rows.slice(0, filter.limit ?? rows.length)) {
            found.set(event.id, { event });
          }
        }
        return { events: [...found.values()] };
      },
      async publish() {
        return {
          ok: false,
          error: "Public posting declined in the gallery preview",
        };
      },
    },
    resource: {
      async bytes(url) {
        const row = sample.resources[url];
        if (!row) throw Error("Outside the gallery sample.");
        return decode(row[1], row[0]);
      },
    },
    media: {
      async createSession(opts) {
        const file = sample.audio[opts.source.url];
        if (!file) return { error: "Unsupported sample" };
        for (const id of [...sessions.keys()]) close(id, "preempted");
        const id = "sample-" + ++next,
          url = URL.createObjectURL(decode(file, "audio/mp4"));
        const audio = new Audio(url);
        audio.preload = "auto";
        const s = {
          audio,
          url,
          state: new Set(),
          caps: new Set(),
          ended: new Set(),
        };
        sessions.set(id, s);
        for (const event of [
          "loadedmetadata",
          "timeupdate",
          "pause",
          "playing",
          "seeked",
          "ended",
        ])
          audio.addEventListener(event, () => {
            if (sessions.has(id)) emit(s);
          });
        return { sessionId: id, owner: "shell" };
      },
      sendCommand(id, act, value) {
        const s = sessions.get(id);
        if (!s) return;
        if (act === "play")
          void s.audio.play().catch(() => {
            s.audio.controls = true;
            s.audio.setAttribute("aria-label", "Gallery audio player");
            s.audio.style.cssText =
              "position:fixed;z-index:5;top:0;right:0;max-width:100%";
            document.body.append(s.audio);
            s.audio.addEventListener("playing", () => s.audio.remove(), {
              once: true,
            });
          });
        else if (act === "pause") s.audio.pause();
        else if (act === "seek") s.audio.currentTime = value;
        else if (act === "stop") close(id, "user");
      },
      onState: (id, fn) => listen(id, "state", fn),
      onCapabilities: (id, fn) => listen(id, "caps", fn),
      onEnded: (id, fn) => listen(id, "ended", fn),
      destroySession: (id) => close(id, "destroyed"),
    },
  };
  if (account) {
    window.napplet.identity = {
      getPublicKey: async () => account?.pubkey ?? "",
      getFollows: async () => [...(account?.follows ?? [])],
      onChanged(fn) {
        changes.add(fn);
        return { close: () => changes.delete(fn) };
      },
    };
    window.podcastDemo = {
      setIdentity(identity) {
        account = identity;
        for (const fn of changes) fn(account?.pubkey ?? "");
      },
    };
  }
}
