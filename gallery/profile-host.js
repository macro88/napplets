// Studio's offline Profile fixture. Every mutation lives in this frame until reload.
export function installProfileHost(sample) {
  const [owner, visitor] = sample.authors;
  const events = [...sample.events];
  const images = new Map();
  const follows = new Set();
  const intents = new Set();
  let sequence = 0;
  document.addEventListener("DOMContentLoaded", () =>
    parent.postMessage({ type: "profile-demo-ready" }, "*"),
  );
  window.addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.type !== "profile-demo-open")
      return;
    const pubkey = event.data.profile === "visitor" ? visitor : owner;
    for (const deliver of intents)
      deliver({
        sender: "studio",
        archetype: "profile",
        action: "open",
        convention: "napplet:profile/open",
        payload: { pubkey },
      });
  });
  window.napplet = {
    shell: { ready: async () => ({ capabilities: {}, services: [] }) },
    identity: {
      getPublicKey: async () => owner,
      getFollows: async () => [...follows],
      onChanged: () => ({ close() {} }),
    },
    intent: {
      onDelivery(fn) {
        intents.add(fn);
        return { close: () => intents.delete(fn) };
      },
    },
    common: {
      async follow(key) {
        follows.add(key);
        return { ok: true };
      },
      async unfollow(key) {
        follows.delete(key);
        return { ok: true };
      },
    },
    outbox: {
      async query(filters) {
        const selected = new Map();
        for (const f of filters) {
          const matches = events.filter(
            (e) =>
              (!f.kinds || f.kinds.includes(e.kind)) &&
              (!f.authors || f.authors.includes(e.pubkey)) &&
              Object.keys(f)
                .filter((k) => k.startsWith("#"))
                .every((k) =>
                  e.tags.some(
                    (t) => t[0] === k.slice(1) && f[k].includes(t[1]),
                  ),
                ),
          );
          matches.sort(
            (a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id),
          );
          matches
            .slice(0, f.limit ?? matches.length)
            .forEach((e) => selected.set(e.id, { event: e }));
        }
        return { events: [...selected.values()] };
      },
      async publish(template) {
        const event = {
          ...template,
          pubkey: owner,
          id: "f" + (++sequence).toString(16).padStart(63, "0"),
          sig: "",
        };
        events.push(event);
        return { ok: true, event };
      },
    },
    upload: {
      async upload({ data }) {
        const url = "https://sample.invalid/upload/" + ++sequence;
        images.set(url, data);
        return { ok: true, status: "complete", url };
      },
    },
    resource: {
      async bytes(url) {
        if (images.has(url)) return images.get(url);
        const data = sample.resources?.[url];
        if (!data) throw Error("This resource is outside the offline sample.");
        const [type, bytes] = data;
        return new Blob(
          [Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))],
          { type },
        );
      },
    },
  };
}

// Use the illustration from the approved Studio concept as the sample photo atlas.
export async function samplePhotos() {
  const image = new Image();
  image.src = "sample-art.png";
  await image.decode();
  const resources = {};
  for (const [key, x, y, w, h] of [
    ["ridge-banner", 6, 5, 613, 148],
    ["coast-banner", 637, 5, 610, 148],
    ["ridge-avatar", 35, 171, 145, 147],
    ["coast-avatar", 665, 171, 142, 147],
    ["ridge-post", 34, 807, 560, 267],
    ["coast-post", 664, 807, 557, 267],
  ]) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(image, x, y, w, h, 0, 0, w, h);
    resources["https://sample.invalid/" + key + ".jpg"] = [
      "image/jpeg",
      canvas.toDataURL("image/jpeg", 0.91).split(",")[1],
    ];
  }
  return resources;
}
