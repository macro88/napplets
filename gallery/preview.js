import { installActivityHost, activityPhotos } from "./activity-host.js";
import { installPeopleHost, peoplePhotos } from "./people-host.js";
import { installPodcastHost } from "./podcast-host.js";
import { installProfileHost, samplePhotos } from "./profile-host.js";

import { installNotesHost, notesPhotos } from "./notes-host.js";
import { installShortwaveHost } from "./shortwave-host.js";

function installDiscoveryHost({ events, resources }) {
  window.napplet = {
    shell: { ready: async () => {} },
    resource: {
      async bytes(url) {
        const sample = resources[url];
        if (!sample) throw Error("Artwork is outside the sample catalog");
        const [type, data] = sample;
        return new Blob([Uint8Array.from(atob(data), char => char.charCodeAt(0))], { type });
      },
    },
    relay: {
      async query(filters) {
        const matches = new Map();
        for (const filter of filters) {
          const rows = events.filter(
            (event) =>
              filter.kinds.includes(event.kind) &&
              (!filter.authors || filter.authors.includes(event.pubkey)) &&
              (!filter["#d"] || event.tags.some(tag => tag[0] === "d" && filter["#d"].includes(tag[1]))) &&
              event.created_at <= (filter.until ?? Infinity) &&
              event.created_at >= (filter.since ?? 0),
          );
          rows.sort((a, b) => b.created_at - a.created_at);
          for (const event of rows.slice(0, filter.limit ?? rows.length))
            matches.set(event.id, { event });
        }
        return [...matches.values()];
      },
    },
  };
}

// Each repository-built preview receives its own offline host after verification.
async function launch(frame) {
  const response = await fetch("guest.txt");
  if (!response.ok) throw new Error("Could not load the preview");
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = Array.from(digest, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== frame.dataset.hash)
    throw new Error("The preview failed its integrity check");

  const sample = await fetch("sample.json");
  if (!sample.ok) throw new Error("Could not load the sample catalog");
  const events = await sample.json();
  const profile = frame.dataset.preview === "profile";
  if (profile) Object.assign(events.resources, await samplePhotos());
  if (frame.dataset.preview === "notes") events.images = await notesPhotos();
  if (frame.dataset.preview === "people") events.images = await peoplePhotos();
  if (frame.dataset.preview === "activity") events.images = await activityPhotos();
  const hosts = {
    chessmesh: function () {
      const records = new Map();
      window.napplet = {
        storage: {
          getItem: async (key) => records.get(key) ?? null,
          setItem: async (key, value) => { records.set(key, value); },
          removeItem: async (key) => { records.delete(key); },
        },
      };
    },
    activity: installActivityHost,
    people: installPeopleHost,
    notes: installNotesHost,
    podcast: installPodcastHost,
    profile: installProfileHost,
    "nearby-group-chat": installShortwaveHost,
  };
  const previewHost = hosts[frame.dataset.preview] ?? installDiscoveryHost;
  const setup =
    "(" +
    previewHost.toString() +
    ")(" +
    JSON.stringify(events).replaceAll("<", "\\u003c") +
    ");";
  const policy =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob:; form-action 'none'; base-uri 'none'";
  const html = new TextDecoder().decode(bytes);
  frame.srcdoc = html.replace(
    "<head>",
    () =>
      '<head><meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '"><script>' +
      setup +
      "</script>",
  );
}
const frame = document.querySelector("iframe");
const demoChat = document.querySelector("#demo-chat-connected");
demoChat?.addEventListener("change", () => {
  frame.contentWindow.postMessage({type:"shortwave-demo-physics",connected:demoChat.checked},"*");
});
const demoProfile = document.querySelector("#demo-profile");
if (demoProfile) {
  window.addEventListener("message", (event) => {
    if (
      event.source === frame.contentWindow &&
      event.data?.type === "profile-demo-ready"
    )
      demoProfile.disabled = false;
  });
  demoProfile.addEventListener("change", () => {
    frame.contentWindow.postMessage(
      { type: "profile-demo-open", profile: demoProfile.value },
      "*",
    );
  });
}
if (frame)
  launch(frame).catch((error) => {
    document.querySelector("[role=status]").textContent = error.message;
  });
const copy = document.querySelector("[data-copy]");
if (copy)
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
      copy.textContent = "Copied";
    } catch {
      document.querySelector("[role=status]").textContent =
        "Select and copy the address shown below.";
    }
  });

const picker = document.querySelector(".view-switch");
if (picker) {
  const device = matchMedia("(max-width: 640px)");
  const key = "napplet-studio:view";
  let preference;
  try {
    preference = sessionStorage.getItem(key);
  } catch {}
  function applyView() {
    const automatic = device.matches ? "mobile" : "desktop";
    const view = ["mobile", "desktop"].includes(preference)
      ? preference
      : automatic;
    document.documentElement.dataset.view = view;
    picker.querySelector(`input[value="${view}"]`).checked = true;
  }
  picker.addEventListener("change", (event) => {
    preference = event.target.value;
    try {
      sessionStorage.setItem(key, preference);
    } catch {}
    applyView();
  });
  device.addEventListener("change", applyView);
  applyView();
  picker.hidden = false;
}
