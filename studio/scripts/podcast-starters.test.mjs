import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { finalizeEvent } from "nostr-tools/pure";
import fixture from "../../apps/podcast/src/starters/fixture.json" with { type: "json" };
import pending from "../../apps/podcast/src/starters/release.json" with { type: "json" };
import { checkCandidate, checkPodcastRelease, runStarters } from "./podcast-starters.mjs";

const ids = fixture.episodes.map(e => e.id);
const keys = new Uint8Array(32).fill(1);

async function environment(t) {
  const dir = await mkdtemp(join(tmpdir(), "podcast-starters-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const release = pathToFileURL(join(dir, "release.json"));
  const config = { publisher: fixture.set.pubkey, relays: ["wss://first.example", "wss://second.example"] };
  const calls = [];
  const published = new Map();
  const pool = {
    async querySync([relay], filter) {
      calls.push(["query", relay]);
      if (filter.kinds[0] === 10154) return fixture.shows;
      if (filter.kinds[0] === 30004) return [published.get(relay)];
      return relay === config.relays[0] ? fixture.episodes.slice(0, 1) : fixture.episodes;
    },
    publish([relay], set) {
      calls.push(["publish", relay]);
      published.set(relay, set);
      return [Promise.resolve("ok")];
    },
    destroy: () => calls.push(["destroy"]),
  };
  return {
    calls, pool, config, release,
    log: (...message) => calls.push(["log", ...message]),
    connect: async () => pool,
    openSigner: async () => ({
      signEvent(request) {
        calls.push(["sign"]);
        return finalizeEvent(request, keys);
      },
      close: () => calls.push(["close"]),
    }),
  };
}

test("offline gate rejects placeholders, partial or tampered bundles and stale candidate bytes", async t => {
  const env = await environment(t);
  const check = async bundle => {
    await writeFile(env.release, JSON.stringify(bundle));
    return runStarters(["check"], env);
  };
  await assert.rejects(check({ set: null, episodes: [], shows: [] }), /Matt must choose and sign/);
  await assert.rejects(check({ ...fixture, episodes: fixture.episodes.slice(1) }), /starter episode/);
  await assert.rejects(check({ ...fixture, shows: [] }), /starter show/);
  await assert.rejects(check({ ...fixture, set: { ...fixture.set, content: "tampered" } }), /valid starter set/);
  await check(fixture);
  assert.deepEqual(env.calls.map(row => row[0]), ["log"]);
  assert.throws(() => checkCandidate(Buffer.from(fixture.set.id), fixture), /CI artifact/);
  checkCandidate(Buffer.from(JSON.stringify(fixture)), fixture);
});

test("prepare-release rejects a placeholder before looking up a GitHub run", {
  skip: pending.set !== null,
}, () => {
  const result = spawnSync(process.execPath,
    ["studio/scripts/prepare-release.mjs", "podcast", "0.3.0", "0"],
    { encoding: "utf8", env: { PATH: "" }, cwd: new URL("../../", import.meta.url) });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Starter set is the placeholder/);
});

test("invalid arguments never trigger network access or signing", async t => {
  const env = await environment(t);
  for (const args of [
    [], ["sign"], ["sign", "not-a-key"], ["sign", ids[0], ids[0]],
    ["propose", "--publish"], ["check", "--publish"], ["propose", "--limit", "0"],
  ]) {
    await assert.rejects(runStarters(args, env), /Usage/);
  }
  assert.deepEqual(env.calls, []);
});

test("candidate list honours limit and uses newest verified show metadata without signing", async t => {
  const env = await environment(t);
  const replacement = finalizeEvent({
    kind: 10154, created_at: fixture.shows[1].created_at + 1,
    tags: [["title", "Updated show"]], content: "",
  }, new Uint8Array(32).fill(3));
  const query = env.pool.querySync;
  env.pool.querySync = async (relays, filter) => [
    ...await query(relays, filter), replacement,
    { ...fixture.shows[1], created_at: replacement.created_at + 1 },
  ];
  await runStarters(["propose", "--limit", "1"], env);
  const reports = env.calls.filter(([op]) => op === "log");
  assert.equal(reports.length, 1);
  const result = JSON.parse(reports[0][1]);
  assert.equal(result.id, ids[1]);
  assert.equal(result.show, "Updated show");
  assert.equal(env.calls.some(([op]) => op === "sign" || op === "publish"), false);
});

test("fixture signer must preserve order and hints, publishing requires the explicit flag", async t => {
  const env = await environment(t);
  await runStarters(["sign", ids[2], ids[0]], env);
  const saved = await checkPodcastRelease(env.release, env.config.publisher);
  assert.deepEqual(saved.episodes.map(event => event.id), [ids[2], ids[0]]);
  assert.deepEqual(saved.set.tags.slice(1), [
    ["e", ids[2], env.config.relays[1]], ["e", ids[0], env.config.relays[0]],
  ]);
  assert.deepEqual(env.calls.filter(([op]) => op !== "query" && op !== "log"),
    [["sign"], ["close"], ["destroy"]]);
  await runStarters(["sign", ...ids, "--publish"], env);
  assert.deepEqual(env.calls.filter(([op]) => op === "publish"),
    env.config.relays.map(relay => ["publish", relay]));
  assert.equal(env.calls.filter(([, message]) => message === "Verified").length, 2);
});

test("unexpected signed fields never reach disk or a relay", async t => {
  const env = await environment(t);
  const signer = await env.openSigner();
  env.openSigner = async () => ({
    ...signer, signEvent: request => signer.signEvent({ ...request, content: "changed" }),
  });
  await assert.rejects(runStarters(["sign", ...ids, "--publish"], env), assert.AssertionError);
  await assert.rejects(readFile(env.release), { code: "ENOENT" });
  assert.equal(env.calls.some(([op]) => op === "publish"), false);
});

test("relay readback failure preserves the signed copy and reports both destinations", async t => {
  const env = await environment(t);
  const query = env.pool.querySync;
  env.pool.querySync = async (relays, filter) =>
    filter.kinds[0] === 30004 && relays[0] === env.config.relays[0] ? [] : query(relays, filter);
  await assert.rejects(runStarters(["sign", ...ids, "--publish"], env), /retained set/);
  await checkPodcastRelease(env.release, env.config.publisher);
  assert.deepEqual(env.calls.filter(([op]) => op === "log").slice(-2).map(row => row[1]),
    ["Publication unconfirmed", "Verified"]);
});
