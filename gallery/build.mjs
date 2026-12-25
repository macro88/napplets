import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  digest,
  KIND,
  parsePublication,
  verifySignedEvent,
} from "../apps/discovery/src/catalog.ts";

import { podcastSample } from "./podcast-sample.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = path.join(root, "gallery/dist");
const read = (file) => readFile(path.join(root, file), "utf8");
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const viewSwitch = `<fieldset class="view-switch" hidden><legend>View</legend>
  <label><input type="radio" name="view" value="mobile">Mobile</label>
  <label><input type="radio" name="view" value="desktop">Desktop</label>
</fieldset>`;
function page(title, base, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · Napplet Studio</title><link rel="stylesheet" href="${base}style.css"></head><body><header><a class="brand" href="${base}"><span class="mark" aria-hidden="true">✳</span> Napplet Studio</a><a href="https://github.com/macro88/napplets">Source on GitHub</a></header><main>${body}</main><script type="module" src="${base}preview.js"></script></body></html>`;
}
await rm(out, { force: true, recursive: true });
await mkdir(out, { recursive: true });
await cp(path.join(root, "gallery/assets"), path.join(out, "assets"), {
  recursive: true,
});
for (const name of ["style.css", "preview.js", "activity-host.js", "profile-host.js", "shortwave-host.js", "notes-host.js", "people-host.js", "podcast-host.js"])
  await cp(path.join(root, "gallery", name), path.join(out, name));
const cards = [];
const catalog = [];
for (const slug of (await readdir(path.join(root, "apps"))).sort()) {
  const dir = "apps/" + slug;
  const files = await readdir(path.join(root, dir));
  if (!files.includes("gallery.json") && !files.includes("release.json"))
    continue;
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error("Invalid app slug");
  const meta = files.includes("gallery.json")
    ? JSON.parse(await read(dir + "/gallery.json"))
    : {};
  let release;
  if (files.includes("release.json")) {
    const signed = verifySignedEvent(
      JSON.parse(await read(dir + "/release.json")),
      { kinds: [KIND] },
      Math.floor(Date.now() / 1000),
    );
    release = signed && parsePublication(signed);
    if (!release) throw new Error("Invalid signed release for " + slug);
  }
  const title = escape(release?.title || meta.title || slug);
  const description = escape(release?.description || meta.description || "");
  const target = path.join(out, slug);
  await mkdir(target);
  let player = "";
  if (release) {
    const coord = [KIND, release.publisher, release.identifier].join(":");
    const url =
      "https://nostrocket.github.io/rocketshell/?napplet=" +
      encodeURIComponent(coord);
    await writeFile(
      path.join(target, "release.json"),
      JSON.stringify(release.signed.event, null, 2) + "\n",
    );
    player = `<a class="action" href="${escape(url)}">Try in RocketShell</a><details><summary>Release details</summary><p>Nostr address</p><code>${escape(release.address)}</code><p><button data-copy="${escape(release.address)}">Copy Nostr address</button></p><p>Reviewed event</p><code>${release.signed.event.id}</code><p>Artifact SHA-256</p><code>${release.artifactHash}</code></details>`;
  }
  if (["activity", "chessmesh", "discovery", "profile", "nearby-group-chat", "notes", "people", "podcast"].includes(slug) && meta.preview === slug) {
    if (!process.argv.includes("--use-built-guests")) {
      execFileSync("pnpm", ["run", "build"], {
        cwd: path.join(root, dir),
        stdio: "inherit",
      });
    }
    const bytes = await readFile(path.join(root, dir, "dist/index.html"));
    await writeFile(path.join(target, "guest.txt"), bytes);
    if (slug === "chessmesh") {
      await cp(path.join(root, dir, "design/duel.png"), path.join(out, "assets/chessmesh.png"));
      await cp(path.join(root, dir, "dist/.nip5a-manifest.json"), path.join(target, "unsigned-manifest.json"));
      await writeFile(path.join(target, "sample.json"), "{}");
      player += '<p class="hint">Try Pass and Play or practise offline. Games last until you reload. Nearby play requires a compatible shell.</p>';
    } else if (slug === "podcast") {
      await cp(path.join(root, dir, "artwork/podcast-playing.png"), path.join(out, "assets/podcast-playing.png"));
      await cp(path.join(root, dir, "dist/.nip5a-manifest.json"), path.join(target, "unsigned-manifest.json"));
      await writeFile(path.join(target, "sample.json"), JSON.stringify(await podcastSample()));
      player += '<p class="hint">Three original 24-second sound studies. Try a bookmark or add the sample feed <code>https://fieldnotes.example/feed.xml</code>. Preview changes last until reload.</p>';
    } else if (slug === "profile") {
      await cp(
        path.join(root, "gallery/profile-sample.json"),
        path.join(target, "sample.json"),
      );
      await cp(
        path.join(root, dir, "design/mobile-profile-v1.png"),
        path.join(target, "sample-art.png"),
      );
      await cp(
        path.join(root, dir, "dist/.nip5a-manifest.json"),
        path.join(target, "unsigned-manifest.json"),
      );
      player +=
        '<p class="hint">Try a sample account. Changes last until you reload.</p><label class="demo-account">Demo profile <select disabled id="demo-profile"><option value="owner">Your profile</option><option value="visitor">Visiting Mira</option></select></label>';
    } else if (slug === "people") {
      await cp(path.join(root, dir, "artwork/members.png"), path.join(out, "assets/people.png"));
      await writeFile(path.join(target, "sample.json"), "{}");
      await cp(path.join(root, dir, "design/coast-journal.png"), path.join(target, "sample-art.png"));
      await cp(path.join(root, dir, "dist/.nip5a-manifest.json"), path.join(target, "unsigned-manifest.json"));
      player += '<p class="hint">Open Discover and try Coastal photographers. This offline account simulates approvals. Changes last until reload.</p>';
    } else if (slug === "activity") {
      await cp(path.join(root, dir, "artwork/conversations.png"), path.join(out, "assets/activity.png"));
      await cp(path.join(root, dir, "design/coast-journal.png"), path.join(target, "sample-art.png"));
      await writeFile(path.join(target, "sample.json"), JSON.stringify({ arrivals: true }));
      await cp(path.join(root, dir, "dist/.nip5a-manifest.json"), path.join(target, "unsigned-manifest.json"));
      player += '<p class="hint">Answer Maya, catch up on five replies or expand reactions in All. This sample account stays offline and resets on reload.</p>';
    } else if (slug === "notes") {
      await cp(path.join(root,dir,"artwork/following.webp"),path.join(out,"assets/notes.webp"));
      await writeFile(path.join(target, "sample.json"), JSON.stringify({arrivals:true}));
      await cp(path.join(root, dir, "design/following-thread.png"), path.join(target, "sample-art.png"));
      await cp(path.join(root, dir, "dist/.nip5a-manifest.json"), path.join(target, "unsigned-manifest.json"));
      player += '<p class="hint">Read a sample feed, catch up on new notes and try a reply. Changes stay in this preview.</p>';
    } else if (slug === "nearby-group-chat") {
      await cp(path.join(root, "gallery/shortwave-sample.json"), path.join(target, "sample.json"));
      player += '<p class="hint">Sample rooms and messages. Disconnect Physics lab to try queueing a message, then reconnect to send it.</p><label class="demo-account"><input id="demo-chat-connected" type="checkbox" checked> Physics lab connected</label>';
    } else {
      const events = JSON.parse(await read("gallery/discovery-sample.json"));
      const resources = {};
      const artwork = path.join(root, "gallery/discovery-art");
      for (const name of await readdir(artwork)) {
        const image = await readFile(path.join(artwork, name));
        const url = "https://media.example.org/" + digest(image);
        resources[url] = [name.endsWith(".png") ? "image/png" : "image/jpeg", image.toString("base64")];
      }
      await writeFile(path.join(target, "sample.json"), JSON.stringify({ events, resources }));
      await cp(path.join(root, dir, "dist/.nip5a-manifest.json"), path.join(target, "unsigned-manifest.json"));
      player +=
        '<p class="hint">Offline preview · Browse sample recommendations, search the catalog or inspect a publication.</p>';
    }
    player += `${viewSwitch}<div class="player-port"><iframe sandbox="allow-scripts" data-preview="${slug}" data-hash="${digest(bytes)}" title="${title} preview"></iframe></div>`;
  }
  if (!player)
    throw new Error("Missing signed release or supported preview for " + slug);
  const bundledWith = meta.bundledWith ?? [];
  const distribution = bundledWith.length
    ? '<p class="distribution">Bundled with ' +
      bundledWith.map(escape).join(", ") +
      "</p>"
    : "";
  catalog.push({
    slug,
    bundledWith,
    release: release
      ? {
          address: release.address,
          eventId: release.signed.event.id,
          artifactHash: release.artifactHash,
          manifest: slug + "/release.json",
        }
      : null,
  });
  const category = escape(meta.category || "Napplet");
  const state = release ? "Published release" : "Studio preview";
  if (meta.image) {
    if (path.basename(meta.image) !== meta.image)
      throw new Error("Invalid screenshot path for " + slug);
    await readFile(path.join(out, "assets", meta.image));
  }
  const image = meta.image
    ? `<img loading="lazy" src="assets/${encodeURIComponent(meta.image)}" alt="${title} interface" width="640" height="420">`
    : "";
  cards.push(
    `<article><div class="art">${image}</div><div class="info"><p class="label">${category} <span> / </span> ${state}</p><h2>${title}</h2><p>${description}</p><a class="action" href="${slug}/">Try ${title}</a></div></article>`,
  );
  await writeFile(
    path.join(target, "index.html"),
    page(
      title,
      "../",
      `<a class="back" href="../">All napplets</a><p class="label">${category} / ${state}</p><h1>${title}</h1>${distribution}${player}<p role="status"></p>`,
    ),
  );
}
await writeFile(
  path.join(out, "index.html"),
  page(
    "Playground",
    "./",
    `<section class="intro"><h1>Playground<span>.</span></h1><p>Open a napplet and try it in your browser.</p></section><div class="catalog-bar"><p>${cards.length} ${cards.length === 1 ? "napplet" : "napplets"}</p>${viewSwitch}</div><div class="cards">${cards.join("")}</div>`,
  ),
);
await writeFile(
  path.join(out, "catalog.json"),
  JSON.stringify(catalog, null, 2) + "\n",
);
