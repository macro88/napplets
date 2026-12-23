// Studio-only starter curation. Reading candidates, signing and publishing are
// separate operations. Neither the build nor the offline check contacts relays.
import assert from "node:assert/strict";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { nostrEpisodes } from "../../apps/podcast/src/catalog.ts";
import {
  STARTER_SET_D, STARTER_SET_KIND, signedStarterEvent, verifiedStarterIds,
  verifyStarters, starterQuery,
} from "../../apps/podcast/src/starters.ts";
import policy from "../releases/podcast.json" with { type: "json" };

const destination = new URL("../../apps/podcast/src/starters/release.json", import.meta.url);
const options = { maxWait: 12000 };
const placeholder = "Starter set is the placeholder. Matt must choose and sign the starters (release blocker).";

export async function checkPodcastRelease(file = destination, publisher = policy.publisher) {
  const bundle = JSON.parse(await readFile(file, "utf8"));
  if (bundle.set === null) throw Error(placeholder);
  const valid = verifyStarters(bundle, publisher);
  assert(valid, "Podcast needs a valid starter set signed by its publisher");
  // Refreshes can omit unavailable items. Release builds must be complete.
  const ids = verifiedStarterIds(bundle.set, publisher);
  assert.equal(valid.episodes.length, ids.length, "Missing or invalid starter episode");
  assert.equal(bundle.episodes.length, ids.length, "Unexpected or duplicated starter episode");
  const authors = new Set(bundle.episodes.map(event => event.pubkey));
  for (const show of bundle.shows) {
    assert(signedStarterEvent(show, 10154) && authors.delete(show.pubkey), "Unexpected or invalid starter show");
  }
  assert.equal(authors.size, 0, "Missing starter show");
  return bundle;
}

export function checkCandidate(bytes, bundle) {
  for (const event of [bundle.set, ...bundle.episodes, ...bundle.shows]) {
    assert(bytes.includes(event.id) && bytes.includes(event.sig), "CI artifact does not include the reviewed Podcast starter bundle");
  }
}

function parse(args) {
  const [mode, ...rest] = args;
  if (mode === "check" && !rest.length) return { mode };
  if (mode === "propose") {
    if (!rest.length) return { mode, limit: 30 };
    if (rest.length === 2 && rest[0] === "--limit" && /^[1-9]\d*$/.test(rest[1]) && Number.isSafeInteger(+rest[1]))
      return { mode, limit: Number(rest[1]) };
  }
  if (mode === "sign") {
    const publish = rest.at(-1) === "--publish";
    const ids = publish ? rest.slice(0, -1) : rest;
    if (ids.length && ids.every(id => /^[a-f0-9]{64}$/.test(id)) && new Set(ids).size === ids.length)
      return { mode, ids, publish };
  }
  throw Error("Usage: pnpm starters check | propose [--limit 30] | sign <id…> [--publish]");
}

function latest(a, b) {
  return b.created_at - a.created_at || a.id.localeCompare(b.id);
}

async function collect(pool, relays, filter) {
  const results = await Promise.allSettled(relays.map(relay =>
    pool.querySync([relay], filter, options)));
  const found = new Map();
  for (const [i, result] of results.entries()) {
    if (result.status !== "fulfilled") continue;
    for (const event of result.value) {
      if (!signedStarterEvent(event, filter.kinds[0]) || found.has(event.id)) continue;
      if (filter.ids && !filter.ids.includes(event.id)) continue;
      if (filter.authors && !filter.authors.includes(event.pubkey)) continue;
      found.set(event.id, { event, relay: relays[i] });
    }
  }
  return [...found.values()].sort((a, b) => latest(a.event, b.event));
}

async function publishSet(pool, relays, set, log) {
  const failures = [];
  for (const relay of relays) {
    try {
      await Promise.all(pool.publish([relay], set, options));
      const [filter] = starterQuery(set.pubkey);
      const [head] = (await pool.querySync([relay], filter, options))
        .filter(event => verifiedStarterIds(event, set.pubkey).length)
        .sort(latest);
      assert(head?.id === set.id, "Starter set was not the current event on readback");
      log("Verified", relay, set.id);
    } catch {
      log("Publication unconfirmed", relay, set.id);
      failures.push(relay);
    }
  }
  if (failures.length) throw Error("Check the retained set and relay results before retrying");
}

async function saveBundle(file, bundle, publisher) {
  const temporary = new URL(file.href + "." + process.pid + ".tmp");
  await writeFile(temporary, JSON.stringify(bundle, null, 2) + "\n", { flag: "wx" });
  try {
    await checkPodcastRelease(temporary, publisher);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function runStarters(args, {
  release = destination, config = policy, log = console.log,
  connect = async () => new (await import("nostr-tools/pool")).SimplePool(),
  openSigner = async publisher => (await import("./amber-publisher.mjs")).openAmber(publisher),
} = {}) {
  const { mode, ids, limit, publish } = parse(args);
  const { publisher, relays } = config;
  if (mode === "check") {
    const bundle = await checkPodcastRelease(release, publisher);
    log("Verified Podcast starter set", bundle.set.id);
    return;
  }
  const pool = await connect();
  try {
    const rows = await collect(pool, relays, { kinds: [54], ...(ids ? { ids } : { limit }) });
    const authors = [...new Set(rows.map(row => row.event.pubkey))];
    assert(authors.length, "No verified episodes found");
    const byAuthor = new Map();
    for (const { event } of await collect(pool, relays, { kinds: [10154], authors })) {
      if (!byAuthor.has(event.pubkey)) byAuthor.set(event.pubkey, event);
    }
    const shows = [...byAuthor.values()];
    const playable = nostrEpisodes(rows, shows);
    if (mode === "propose") {
      for (const ep of playable.slice(0, limit)) {
        const id = ep.id.slice(6);
        const tags = rows.find(row => row.event.id === id).event.tags;
        const duration = tags.find(tag => tag[0] === "duration")?.[1] ?? null;
        log(JSON.stringify({ id, show: ep.show, title: ep.title, duration, published: ep.published }));
      }
      return;
    }
    assert.equal(playable.length, ids.length, "Some selected episodes are missing or unplayable");
    assert.equal(shows.length, authors.length, "Missing show for a selected episode");
    const ordered = ids.map(id => rows.find(row => row.event.id === id));
    const request = {
      kind: STARTER_SET_KIND, created_at: Math.floor(Date.now() / 1000), content: "",
      tags: [["d", STARTER_SET_D], ...ordered.map(({ event, relay }) => ["e", event.id, relay])],
    };
    log("Review Podcast starter set in Amber", JSON.stringify(request));
    const signer = await openSigner(publisher);
    let set;
    try {
      set = await signer.signEvent(structuredClone(request));
      for (const [key, value] of Object.entries(request)) assert.deepEqual(set[key], value);
      assert.deepEqual(verifiedStarterIds(set, publisher), ids);
    } finally {
      await signer.close();
    }
    await saveBundle(release, { set, episodes: ordered.map(row => row.event), shows }, publisher);
    log("Saved Podcast starter set", set.id);
    if (publish) await publishSet(pool, relays, set, log);
  } finally {
    pool.destroy();
  }
}

if (import.meta.main) {
  runStarters(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
