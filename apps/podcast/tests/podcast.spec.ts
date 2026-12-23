import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import { bech32 } from "@scure/base";
import { createHash } from "node:crypto";
import { podcastSample } from "../../../gallery/podcast-sample.mjs";
import { installPodcastHost } from "../../../gallery/podcast-host.js";
import traces from "./model-traces.json" with { type: "json" };

const html = readFileSync(
  new URL("../dist/index.html", import.meta.url),
  "utf8",
);
const manifest = JSON.parse(
  readFileSync(
    new URL("../dist/.nip5a-manifest.json", import.meta.url),
    "utf8",
  ),
);
const data = await podcastSample();
const A = "The harbour after dark",
  B = "A city tuned by ear",
  C = "What clay remembers";
async function open(page: Page, setup = "", saved: string | null = null) {
  const script =
    "(" +
    installPodcastHost.toString() +
    ")(" +
    JSON.stringify(data).replaceAll("<", "\\u003c") +
    ");" +
    (saved
      ? 'window.napplet.storage.setItem("podcast.library.v1",' +
        JSON.stringify(saved).replaceAll("<", "\\u003c") +
        ");"
      : "") +
    setup;
  const inside = html.replace(
    "<head>",
    () =>
      '<head><meta http-equiv="Content-Security-Policy" content="default-src ' +
      "'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; media-src blob:; form-action 'none'" +
      '"><script>' +
      script +
      "</script>",
  );
  await page.setContent(
    '<iframe title="Podcast" sandbox="allow-scripts" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>',
  );
  await page.locator("iframe").evaluate((el: HTMLIFrameElement, src) => {
    el.srcdoc = src;
  }, inside);
  return page.frameLocator("iframe");
}
const controlled = `
 const media=window.napplet.media;let n=0,cur,st=new Map(),caps=new Map(),ends=new Map();
 window.commands=[];window.opens=[];
 media.createSession=async opts=>{cur="s"+ ++n;window.opens.push(opts);return {sessionId:cur,owner:"shell"}};
 media.onState=(id,fn)=>{st.set(id,fn);return {close(){st.delete(id)}}};
 media.onCapabilities=(id,fn)=>{caps.set(id,fn);fn(["play","pause","seek","stop"]);return {close(){caps.delete(id)}}};
 media.onEnded=(id,fn)=>{ends.set(id,fn);return {close(){ends.delete(id)}}};
 media.sendCommand=(id,action,value)=>{window.commands.push({id,action,value});if(action==="play" || action==="seek")st.get(id)?.({status:"playing",position:action==="seek"?value:0,duration:4700});if(action==="pause")st.get(id)?.({status:"paused",duration:4700})};
 media.destroySession=(id)=>ends.get(id)?.({sessionId:id,reason:"destroyed"});
 window.tick=(position)=>st.get(cur)?.({status:"playing",position,duration:4700});
 window.errorSample=()=>st.get(cur)?.({status:"stopped",position:0,reason:"error"});
 window.finish=()=>st.get(cur)?.({status:"stopped",position:4700,duration:4700,reason:"ended"});
 window.retire=(reason)=>ends.get(cur)?.({sessionId:cur,reason});
`;
test("the unsigned manifest addresses the exact standalone guest", () => {
  expect(manifest.sig).toBeUndefined();
  expect(manifest.tags).toContainEqual([
    "x",
    createHash("sha256").update(html).digest("hex"),
  ]);
  expect(
    manifest.tags
      .filter((t) => t[0] === "R")
      .map((t) => t[1])
      .sort(),
  ).toEqual(["media", "storage"]);
  expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+rel="stylesheet"/i);
});
test("a discovery completes, resumes A at 20 minutes then moves through the edited queue", async ({
  page,
}) => {
  const f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  const body = f.locator("body");
  await body.evaluate(() => window.tick(1200));
  await f.getByRole("button", { name: "Home", exact: true }).click();
  await f.getByRole("button", { name: "Open " + C, exact: true }).click();
  await f.getByRole("button", { name: "Add last", exact: true }).click();
  await f.getByRole("button", { name: "Home", exact: true }).click();
  await f.getByRole("button", { name: "Play " + B, exact: true }).click();
  await f.getByRole("button", { name: "Open queue", exact: true }).click();
  await expect(
    f.getByRole("button", { name: "Resume at 20:00", exact: true }),
  ).toBeVisible();
  await body.evaluate(() => window.finish());
  await expect
    .poll(() => body.evaluate(() => window.opens.at(-1).metadata.title))
    .toBe(A);
  await expect
    .poll(() =>
      body.evaluate(() =>
        window.commands.some((c) => c.action === "seek" && c.value === 1200),
      ),
    )
    .toBe(true);
  await body.evaluate(() => window.finish());
  await expect
    .poll(() => body.evaluate(() => window.opens.at(-1).metadata.title))
    .toBe(C);
});
test("private moment restores after relaunch and explicit public sharing distinguishes refusal and success", async ({
  page,
}) => {
  let f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  await f.locator("body").evaluate(() => window.tick(1122));
  await f.getByRole("button", { name: "Bookmark this moment" }).click();
  await expect(f.getByRole("status")).toHaveText("Saved at 18:42");
  const snap = await f
    .locator("body")
    .evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  f = await open(page, controlled, snap);
  await f.getByRole("button", { name: "Library", exact: true }).click();
  await f.getByRole("button", { name: "Bookmarks", exact: true }).click();
  await f.getByRole("button", { name: "Play at 18:42" }).click();
  await f.getByRole("button", { name: "Share moment", exact: true }).click();
  await expect(f.getByText(/Start at 18:42/)).toBeVisible();
  await f.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(f.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await f.getByRole("button", { name: "Share moment", exact: true }).click();
  await f.getByRole("button", { name: "Review post in shell" }).click();
  await expect(f.getByRole("status")).toContainText("declined");
  await f.locator("body").evaluate((_el, result) => {
    window.napplet.outbox.publish = async (event) => ({
      ...result,
      event: { ...result.event, ...event },
    });
  }, traces.published);
  await f.getByRole("button", { name: "Review post in shell" }).click();
  await expect(f.getByRole("status")).toContainText("shared");
});
test("public RSS, chapter navigation, timed search and refused feed recovery", async ({
  page,
}) => {
  const f = await open(page, controlled);
  await f.getByRole("button", { name: "Add RSS feed", exact: true }).click();
  await f
    .getByLabel("Public feed URL")
    .fill("https://fieldnotes.example/no.xml");
  await f.getByRole("button", { name: "Preview feed" }).click();
  await expect(f.getByText(/Could not read this public feed/)).toBeVisible();
  await f
    .getByLabel("Public feed URL")
    .fill("https://fieldnotes.example/feed.xml");
  await f.getByRole("button", { name: "Preview feed" }).click();
  await expect(
    f.getByRole("heading", { name: "Harbour Sound Journal" }),
  ).toBeVisible();
  await f.getByRole("button", { name: "Follow show", exact: true }).click();
  await f.getByRole("button", { name: "Open The last crossing" }).click();
  await f.getByRole("button", { name: "Transcript", exact: true }).click();
  await f.getByLabel("Find a phrase").fill("higher");
  await expect(f.getByText("A higher horn answers the first.")).toBeVisible();
  await f.getByRole("button", { name: "Play from 0:08" }).click();
  await f.getByRole("button", { name: "Chapters", exact: true }).click();
  await expect(f.getByText("Between two shores")).toBeVisible();
});
test("a destroyed session does not complete an episode and missing download support stays explicit", async ({
  page,
}) => {
  const f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  await f
    .locator("body")
    .evaluate((_el, reason) => window.retire(reason), traces.retirement.reason);
  await expect
    .poll(() => f.locator("body").evaluate(() => window.opens.length))
    .toBe(1);
  await f.getByRole("button", { name: "Back", exact: true }).click();
  await f.getByRole("button", { name: "Library", exact: true }).click();
  await f.getByRole("button", { name: "Downloads", exact: true }).click();
  await expect(f.getByRole("checkbox")).toHaveCount(0);
  await expect(f.getByText(/choose Save offline/)).toBeVisible();
  await expect(f.getByText(/Remove offline audio/)).toBeVisible();
});
test("real gallery audio decodes, advances and responds to pause", async ({
  page,
}) => {
  const f = await open(page);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  const fallback = f.getByLabel("Gallery audio player");
  if (await fallback.isVisible())
    await fallback.evaluate((el: HTMLAudioElement) => el.play());
  await expect(f.locator("[data-position]").first()).not.toHaveText("0:00", {
    timeout: 10000,
  });
  await f.getByRole("button", { name: "Pause", exact: true }).first().click();
  await expect(f.locator(".playerState")).toHaveText("Paused");
});
test("all four planned sizes expose a working primary control without horizontal overflow", async ({
  page,
}) => {
  const f = await open(page, controlled);
  for (const [width, height] of [
    [200, 160],
    [320, 560],
    [900, 600],
    [2400, 1200],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(f.locator("button:visible").first()).toBeVisible();
    expect(
      await f.locator("body").evaluate((el) => el.scrollWidth <= innerWidth),
    ).toBe(true);
  }
});

test("a mixed queue survives relaunch and can be reordered with the relay offline", async ({
  page,
}) => {
  let f = await open(page, controlled);
  await f.getByRole("button", { name: "Open " + C }).click();
  await f.getByRole("button", { name: "Add last" }).click();
  await f.getByRole("button", { name: "Home", exact: true }).click();
  await f.getByRole("button", { name: "Add RSS feed" }).click();
  await f
    .getByLabel("Public feed URL")
    .fill("https://fieldnotes.example/feed.xml");
  await f.getByLabel("Public feed URL").press("Enter");
  await f.getByRole("button", { name: "Open The last crossing" }).click();
  await f.getByRole("button", { name: "Add last" }).click();
  const snapshot = await f
    .locator("body")
    .evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  f = await open(page, controlled + ";delete window.napplet.outbox;", snapshot);
  await f.getByRole("button", { name: "Queue", exact: true }).click();
  const list = f.locator("[data-main] .queueList .rowTitle > span:first-child");
  await expect(list).toHaveText([C, "The last crossing"]);
  await expect(f.getByRole("button", { name: "Open " + C })).toHaveAccessibleDescription(/Queued #1/);
  const up = f.getByRole("button", { name: "Move The last crossing up" });
  await expect(up).toHaveCount(0);
  await f.getByRole("button", { name: "Edit", exact: true }).click();
  await up.click();
  await f.getByRole("button", { name: "Done", exact: true }).click();
  await expect(up).toHaveCount(0);
  await expect(list).toHaveText(["The last crossing", C]);
  await f
    .getByRole("button", { name: "Play The last crossing", exact: true })
    .click();
  await expect(f.locator(".episodeTitle")).toHaveText("The last crossing");
});

test("a queued RSS episode reopens with the refreshed audio and its saved position", async ({
  page,
}) => {
  const url = "https://fieldnotes.example/feed.xml";
  const oldAudio = "https://fieldnotes.example/harbour.m4a";
  const newAudio = "https://fieldnotes.example/harbour-v2.mp3";
  let f = await open(page, controlled);
  const button = (name: string) => f.getByRole("button", { name, exact: true });
  const previewFeed = async () => {
    await button("Home").click();
    await button("Add RSS feed").click();
    await f.getByLabel("Public feed URL").fill(url);
    await button("Preview feed").click();
  };
  const saved = () =>
    f
      .locator("body")
      .evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));

  await previewFeed();
  await button("Follow show").click();
  await button("Open The last crossing").click();
  await button("Play episode").click();
  await f.locator("body").evaluate(() => window.tick(8));
  await button("Bookmark this moment").click();
  for (const title of [B, C]) {
    await button("Home").click();
    await button("Open " + title).click();
    await button("Add last").click();
  }
  await button("Queue").click();
  await button("Play " + B).click();
  await previewFeed();
  await button("Open The last crossing").click();
  await button("Add last").click();
  const before = JSON.parse(await saved());
  const id = before.queue[1];
  expect(before.episodes[id].audio).toBe(oldAudio);

  await f.locator("body").evaluate(
    async (_el, { url, oldAudio, newAudio }) => {
      const bytes = window.napplet.resource.bytes;
      const xml = await (await bytes(url)).text();
      const updated = xml
        .replace(oldAudio, newAudio)
        .replace('type="audio/mp4"', 'type="audio/mpeg"');
      window.napplet.resource.bytes = async (u) =>
        u === url
          ? new Blob([updated], { type: "application/rss+xml" })
          : bytes(u);
      const setItem = window.napplet.storage.setItem;
      window.napplet.storage.setItem = async () => {
        window.napplet.storage.setItem = setItem;
        throw Error("Storage temporarily unavailable");
      };
    },
    { url, oldAudio, newAudio },
  );
  await previewFeed();
  await expect(
    f.getByText(/Could not save the updated episodes/),
  ).toBeVisible();
  expect(JSON.parse(await saved())).toEqual(before);
  await button("Preview feed").click();
  await expect(button("Open The last crossing")).toBeVisible();
  const snapshot = await saved();
  const after = JSON.parse(snapshot);
  expect(after).toEqual({
    ...before,
    episodes: {
      ...before.episodes,
      [id]: { ...before.episodes[id], audio: newAudio, mime: "audio/mpeg" },
    },
  });
  expect(after.bookmarks).toContainEqual({ id, time: 8 });
  expect(after.positions[id]).toBe(8);

  f = await open(
    page,
    `${controlled}
    const create = media.createSession;
    window.sources = [];
    media.createSession = opts => {
      window.sources.push(opts.source);
      return opts.source.url === ${JSON.stringify(oldAudio)}
        ? {error: "Publisher retired the original URL"} : create(opts);
    };
    delete window.napplet.resource;
  `,
    snapshot,
  );
  await button("Queue").click();
  await expect(f.locator("[data-main] .queueList .rowTitle > span:first-child")).toHaveText([
    B,
    C,
    "The last crossing",
  ]);
  await button("Play The last crossing").click();
  await expect(f.locator(".episodeTitle")).toHaveText("The last crossing");
  expect(await f.locator("body").evaluate(() => window.sources)).toEqual([
    { url: newAudio, mimeType: "audio/mpeg" },
  ]);
  await expect(f.locator("[data-main] [data-position]")).toHaveText("0:08");
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, viewport: { width: 352, height: 526 } });
  test("large text keeps Play beside the full featured title", async ({ page }) => {
    const f = await open(page, controlled);
    const title = f.getByRole("button", { name: A, exact: true });
    await title.evaluate((el) => {
      el.ownerDocument.documentElement.style.fontSize = "34px";
      el.textContent = "A long episode title that needs several lines at the largest text size";
    });
    const play = f.getByRole("button", { name: "Play episode", exact: true });
    await expect(play).toBeInViewport({ ratio: 1 });
    const t = (await title.boundingBox())!;
    const p = (await play.boundingBox())!;
    expect(t.x + t.width).toBeLessThanOrEqual(p.x);
    expect(p.y).toBeLessThan(t.y + t.height);
    expect(p.width).toBeGreaterThanOrEqual(48);
    expect(await title.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  });
  test("episode titles have a 48-pixel tap target on Home, Queue and the mini-player", async ({
    page,
  }) => {
    const f = await open(page, controlled);
    const button = (name: string) =>
      f.getByRole("button", { name, exact: true });
    const checkTarget = async (target: Locator) => {
      await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const size = await target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const ownsPoint = (x: number, y: number) =>
          el.contains(document.elementFromPoint(x, y));
        return {
          width: r.width,
          height: r.height,
          top: ownsPoint(r.x + r.width / 2, r.top + 2),
          bottom: ownsPoint(r.x + r.width / 2, r.bottom - 2),
        };
      });
      expect(size.width).toBeGreaterThanOrEqual(48);
      expect(size.height).toBeGreaterThanOrEqual(48);
      expect(size.top && size.bottom).toBe(true);
    };

    const search = button("Search");
    const feed = f.locator(".homeAdd [data-action=feed]");
    await checkTarget(search);
    await checkTarget(feed);
    const bounds = await Promise.all([search.boundingBox(), feed.boundingBox()]);
    expect(bounds[0]!.y).toBeCloseTo(bounds[1]!.y, 0);
    expect(bounds[0]!.height).toBeCloseTo(bounds[1]!.height, 0);
    await checkTarget(button(A));
    await checkTarget(button("Open " + C));
    await button("Open " + C).tap({ position: { x: 6, y: 44 } });
    await button("Add last").tap();
    await button("Home").tap();
    await button("Play episode").tap();
    const info = button("Speed and sleep timer");
    await checkTarget(info);
    expect(await info.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await button("Open queue").tap();
    await checkTarget(button("Open " + C));
    await checkTarget(button("Play " + C));
    await checkTarget(button("Open player for " + A));
    await button("Open player for " + A).tap({ position: { x: 6, y: 44 } });
    await expect(f.getByRole("heading", { name: "Now playing" })).toBeVisible();
  });
});

test("a failed library write or refused source keeps the original episode and its position", async ({
  page,
}) => {
  const f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  const body = f.locator("body");
  await body.evaluate(() => window.tick(1142));
  await f.getByRole("button", { name: "Home", exact: true }).click();
  await body.evaluate(() => {
    window.originalWrite = window.napplet.storage.setItem;
    window.napplet.storage.setItem = async () => {
      throw Error("Storage quota exceeded.");
    };
  });
  await f.getByRole("button", { name: "Play " + B, exact: true }).click();
  await expect(f.getByRole("status")).toContainText("quota");
  expect(await body.evaluate(() => window.opens.length)).toBe(1);
  await body.evaluate(() => {
    window.napplet.storage.setItem = window.originalWrite;
    window.napplet.media.createSession = async () => ({
      error: "Source refused.",
    });
  });
  await f.getByRole("button", { name: "Play " + B, exact: true }).click();
  await expect(f.getByRole("status")).toContainText("Source refused");
  const saved = await body.evaluate(async () =>
    JSON.parse(await window.napplet.storage.getItem("podcast.library.v1")),
  );
  expect(saved.episodes[saved.current].title).toBe(A);
  expect(saved.positions[saved.current]).toBe(1142);
  expect(saved.returning).toBe(null);
});

test("bookmarks and shares use the saved time until the shell confirms resume", async ({
  page,
}) => {
  let f = await open(page, controlled);
  const button = (name: string) => f.getByRole("button", { name, exact: true });
  await button("Play episode").click();
  await f.locator("body").evaluate(() => window.tick(53));
  const snapshot = await f
    .locator("body")
    .evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  f = await open(
    page,
    controlled + `
      media.onCapabilities=(id,fn)=>{fn(["seek"]);return {close(){}}};
      media.sendCommand=(id,action,value)=>window.commands.push({id,action,value});
    `,
    snapshot,
  );
  await button("Resume at 0:53").click();
  const body = f.locator("body");
  await expect(f.getByText(/Awaiting player/)).toBeVisible();
  await button("Bookmark 0:53").click();
  await expect(f.getByRole("status")).toContainText("Saved at 0:53");
  await button("Share 0:53").click();
  await expect(f.locator(".shareBody")).toContainText("Start at 0:53");
  await button("Cancel").click();

  await body.evaluate(() => window.tick(0));
  expect(await body.evaluate(() => window.commands)).toEqual([
    { id: "s1", action: "seek", value: 53 },
  ]);
  await button("Share 0:53").click();
  await body.evaluate(() => window.tick(53));
  await body.evaluate(() => window.tick(68));
  await expect(f.locator(".shareBody")).toContainText("Start at 0:53");
  await button("Cancel").click();
  await button("Bookmark this moment").click();
  const saved = JSON.parse(
    await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1")),
  );
  expect(saved.bookmarks).toEqual([
    { id: saved.current, time: 68 },
    { id: saved.current, time: 53 },
  ]);
  await button("Share moment").click();
  await expect(f.locator(".shareBody")).toContainText("Start at 1:08");
});

test("native Play approval and a non-seekable stream preserve the recorded resume point", async ({
  page,
}) => {
  let f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  await f.locator("body").evaluate(() => window.tick(3722));
  const snapshot = await f
    .locator("body")
    .evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  f = await open(
    page,
    controlled + "media.onCapabilities=(id,fn)=>{fn([]);return {close(){}}};",
    snapshot,
  );
  await f
    .getByRole("button", { name: "Resume at 1:02:02", exact: true })
    .click();
  await expect(f.getByText(/Use Play on the shell player/)).toBeVisible();
  await f.locator("body").evaluate(() => window.tick(2));
  await expect(f.locator(".times [data-position]")).toHaveText("0:02");
  await expect(f.getByText(/Saved position 1:02:02/)).toBeVisible();
  await expect(f.getByRole("slider")).toBeDisabled();
  await f.getByRole("button", { name: "Bookmark this moment" }).click();
  await expect(f.getByRole("status")).toContainText("Saved at 0:02");
  await f.getByRole("button", { name: "Share moment" }).click();
  await expect(f.locator(".shareBody")).toContainText("Start at 0:02");
  expect(await f.locator("body").evaluate(() => window.commands)).toEqual([]);
});

test("publisher markup stays readable text and an uncertain delivery cannot be retried on the same draft", async ({
  page,
}) => {
  const f = await open(
    page,
    controlled +
      `
    const query = window.napplet.outbox.query;
    window.napplet.outbox.query = async (...args) => {
      const result = await query(...args);
      for (const {event} of result.events) {
        if (event.kind === 54) event.tags.find(t => t[0] === "title")[1] = "A <em>literal</em> title";
      }
      return result;
    };
    window.napplet.outbox.publish = async () => ({ok:false,error:"relay response timed out"});
  `,
  );
  await expect(
    f.getByRole("heading", { name: "A <em>literal</em> title", exact: true }),
  ).toBeVisible();
  await expect(f.locator(".feature em")).toHaveCount(0);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  await f.getByRole("button", { name: "Share moment", exact: true }).click();
  await f.getByRole("button", { name: "Review post in shell" }).click();
  await expect(f.getByRole("status")).toContainText("unconfirmed");
  await expect(
    f.getByRole("button", { name: "Review post in shell" }),
  ).toBeDisabled();
});

const captureShare = `
  window.reviewed = [];
  window.napplet.outbox.publish = async (template) => {
    window.reviewed.push(structuredClone(template));
    return {ok:false,error:"Declined by test reviewer"};
  };
`;
const itemGuid = "d98d189b-dc7b-45b1-8720-d4b98690f31f";
for (const entry of ["recent", "followed show", "RSS"]) {
  test(`the reviewed kind 1 template references the exact episode from ${entry}`, async ({
    page,
  }) => {
    const setup =
      controlled +
      captureShare +
      `
      const query = window.napplet.outbox.query;
      window.napplet.outbox.query = async (filters) => {
        const result = await query(filters);
        for(const row of result.events) row.sidecar = {relayHints: row.event.kind === 54
          ? ["wss://user:pass@elsewhere.example", "wss://relay.example/private/access-key", filters[0].authors ? "wss://show-relay.example" : "wss://recent-relay.example"]
          : ["wss://metadata-only.example"]};
        return result;
      };
      const read = window.napplet.resource.bytes;
      window.napplet.resource.bytes = async (url) => {
        const bytes = await read(url);
        if (url !== "https://fieldnotes.example/feed.xml") return bytes;
        return new Blob([(await bytes.text()).replace("crossing-one", ${JSON.stringify(itemGuid)})], {type:bytes.type});
      };
    `;
    const f = await open(page, setup);
    const button = (name: string) =>
      f.getByRole("button", { name, exact: true });
    let reference: string, tags: string[][];
    if (entry === "RSS") {
      await button("Add RSS feed").click();
      await f
        .getByLabel("Public feed URL")
        .fill("https://fieldnotes.example/feed.xml");
      await button("Preview feed").click();
      await button("Open The last crossing").click();
      reference = "https://fieldnotes.example/episodes/last-crossing";
      tags = [
        ["i", "podcast:item:guid:" + itemGuid],
        ["k", "podcast:item:guid"],
      ];
    } else {
      await button("Open " + B).click();
      if (entry === "followed show") {
        await button("Follow show").click();
        await button("Library").click();
        await button("Room Tone").click();
        await button("Open " + B).click();
      }
      const event = data.events.find(
        (e) =>
          e.kind === 54 && e.tags.some((t) => t[0] === "title" && t[1] === B),
      )!;
      reference =
        "nostr:" +
        bech32.encode("note", bech32.toWords(Buffer.from(event.id, "hex")));
      tags = [
        [
          "q",
          event.id,
          entry === "recent"
            ? "wss://recent-relay.example"
            : "wss://show-relay.example",
          event.pubkey,
        ],
      ];
    }
    await button("Play episode").click();
    const body = f.locator("body");
    await body.evaluate(() => window.tick(1122));
    await button("Bookmark this moment").click();
    await button("Share moment").click();
    await button("Cancel").click();
    expect(await body.evaluate(() => window.reviewed)).toEqual([]);
    await button("Share moment").click();
    const content =
      (entry === "RSS" ? "The last crossing" : B) +
      "\nStart at 18:42 (seek manually if needed)\n" +
      reference;
    await expect(f.locator(".shareBody")).toHaveText(content, {
      useInnerText: true,
    });
    await body.evaluate(() => window.tick(1150));
    await button("Review post in shell").click();
    await expect(f.getByRole("status")).toContainText("declined");
    expect(await body.evaluate(() => window.reviewed)).toEqual([
      { kind: 1, content, tags, created_at: expect.any(Number) },
    ]);
  });
}

test("search the singular show name and play a publisher's audio note", async ({
  page,
}) => {
  const f = await open(
    page,
    controlled +
      `
    const original = window.napplet.outbox.query;
    const author = "b".repeat(64);
    window.napplet.outbox.query = async (filters, options) => {
      const filter = filters[0];
      const common = {pubkey: author, created_at: 1, tags: []};
      if (filter.search === "no solution") return {events:[],incomplete:true};
      if (filter.search === "nosolution" && options.relays[0] === "wss://search.nos.today")
        return {events:[{event:{...common,kind:0,id:"c".repeat(64),content:JSON.stringify({display_name:"No Solutions"})}}]};
      if (options?.authors?.includes(author) && filter.kinds.includes(1)) return {events:[],incomplete:true};
      if (filter.search === "nosolutions" && filter.authors?.includes(author) && options.relays[0] === "wss://search.nos.today")
        return {events:[{event:{...common,kind:1,id:"d".repeat(64),content:"30: Napplets w/ Sandwich\\nhttps://example.org/episode.m4a\\n#NoSolutions"}}]};
      return original(filters,options);
    };`,
  );
  await f.getByRole("button", { name: "Search", exact: true }).click();
  const field = f.getByLabel("Show name");
  const result = f.getByRole("button", { name: "No Solutions", exact: true });
  await field.fill("no solution");
  await expect(field).toBeFocused();
  await field.press("Enter");
  await expect(result).toBeVisible();
  await expect(field).not.toBeFocused();
  await field.fill("another show");
  await expect(result).toHaveCount(0);
  await field.fill("no solution");
  await f.getByRole("button", { name: "Search shows" }).click();
  await result.click();
  await f
    .getByRole("button", { name: "Open 30: Napplets w/ Sandwich" })
    .click();
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  await expect(
    f.getByRole("heading", { name: "Now playing", exact: true }),
  ).toBeVisible();
});

test("late relay results do not move a visible episode under a tap", async ({
  page,
}) => {
  const f = await open(
    page,
    controlled +
      `
    const original = window.napplet.outbox.query;
    const author = "b".repeat(64);
    window.napplet.outbox.query = async (filters, options) => {
      const filter = filters[0];
      const common = {pubkey: author, created_at: 1, tags: []};
      if (filter.search === "no solution") return {events:[],incomplete:true};
      if (filter.search === "nosolution" && options.relays[0] === "wss://search.nos.today")
        return {events:[{event:{...common,kind:0,id:"c".repeat(64),content:JSON.stringify({display_name:"No Solutions"})}}]};
      if (options?.authors?.includes(author) && filter.kinds.includes(1))
        return {events:[{event:{...common,kind:1,id:"d".repeat(64),content:"30: Napplets w/ Sandwich\\nhttps://example.org/episode.m4a\\n#NoSolutions"}}], incomplete:true};
      if (filter.search === "nosolutions" && filter.authors?.includes(author) && options.relays[0] === "wss://search.nos.today") {
        await new Promise(resolve => { window.finishLookup = resolve; });
        return {events:[{event:{...common,created_at:2,kind:1,id:"e".repeat(64),content:"40: Another episode\\nhttps://example.org/other.m4a\\n#NoSolutions"}}]};
      }
      return original(filters,options);
    };`,
  );
  await f.getByRole("button", { name: "Search", exact: true }).click();
  await f.getByLabel("Show name").fill("no solution");
  await f.getByRole("button", { name: "Search shows" }).click();
  await f.getByRole("button", { name: "No Solutions", exact: true }).click();
  const target = f.getByRole("button", { name: "Open 30: Napplets w/ Sandwich" });
  await expect(target).toBeVisible();
  const before = await target.boundingBox();
  await f.locator("body").evaluate(() => window.finishLookup());
  await expect(f.getByRole("button", { name: "Open 40: Another episode" })).toBeVisible();
  await expect(f.getByRole("button", { name: "Retry episodes" })).toBeVisible();
  expect(await target.boundingBox()).toEqual(before);
  await target.click();
  await expect(f.getByRole("heading", { name: "30: Napplets w/ Sandwich" })).toBeVisible();
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  await expect(
    f.getByRole("heading", { name: "Now playing", exact: true }),
  ).toBeVisible();
});

test("membership XML stays local through follow and manual Atom refresh", async ({ page }) => {
  const f = await open(page, previewHost + captureShare + `
    window.calls = [];
    for (const [service, operation] of [["outbox","publish"],["outbox","query"],["resource","bytes"]]) {
      const original = window.napplet[service][operation];
      window.napplet[service][operation] = (...args) => {
        window.calls.push([operation, args]);
        return original(...args);
      };
    }`);
  const button = (name: string) => f.getByRole("button", { name, exact: true });
  const body = f.locator("body");
  const saved = async () => JSON.parse(await body.evaluate(() =>
    window.napplet.storage.getItem("podcast.library.v1")));
  const audio = "https://cdn.example/" + "a".repeat(64);
  const rss = `<rss xmlns:psc="http://podlove.org/simple-chapters"><channel><title>Crew</title>
    <link rel="self" href="https://example.org/FAKEPATH/feed?token=FAKEFEED"/>
    <item><title>Interview</title><link>https://example.org/episode?access=FAKEPAGE</link>
      <guid>FAKEGUID</guid><description>FAKEDESC</description>
      <enclosure url="https://example.org/audio?key=FAKEAUDIO"/>
      <enclosure url="${audio}" type="Audio/MP4; extra=FAKEVALUE"/>
      <transcript url="https://example.org/FAKETEXT"/>
      <psc:chapters>
        <psc:chapter start="0" title="Opening"/>
        <psc:chapter start="8" title="FAKEPATH"/>
        <psc:chapter start="9" title="FAKEPAGE"/>
        <psc:chapter start="10" title="FAKEKEY"/>
      </psc:chapters>
    </item>
    <item><title>FAKEPAGE</title><enclosure url="https://example.org/FAKEFEED.mp3"/></item>
    <item><title>FAKEPATH</title><enclosure url="../FAKE.mp3"/></item>
    <item><title>Restricted path</title><enclosure url="https://cdn.example/FAKEKEY/file.mp3"/></item>
    <item><title>Restricted</title><enclosure url="https://user:FAKEPASS@example.org/file"/></item>
  </channel></rss>`;
  await button("Add RSS feed").click();
  await body.evaluate(() => { window.calls = []; });
  await f.getByLabel("Public feed URL").fill("https://example.org/feed?token=FAKEFEED");
  await button("Preview feed").click();
  await expect(f.getByText(/without keys, queries/)).toBeVisible();
  expect(await body.evaluate(() => window.calls)).toEqual([]);
  await f.getByLabel("RSS or Atom XML").fill(rss);
  await button("Import feed").click();
  await expect(f.locator("#importProblem")).toContainText("public HTTPS");
  await body.evaluate(() => { window.calls = []; });
  await button("Import privately").click();
  await button("Follow show").click();
  await expect(button("Unfollow show")).toBeVisible();
  const before = await saved();
  expect(JSON.stringify(before)).not.toContain("FAKE");
  const [show] = Object.keys(before.followed);
  expect(show).toMatch(/^import:private:[a-f0-9]{32}$/);
  expect(Object.values(before.episodes)).toEqual([
    expect.objectContaining({ title: "Interview", audio, mime: "audio/mp4", embeddedChapters: [{ time: 0, text: "Opening" }] }),
  ]);
  await button("Refresh from XML").click();
  await expect(f.locator("#importURL")).toHaveCount(0);
  await f.getByLabel("RSS or Atom XML").fill(`<feed xmlns="http://www.w3.org/2005/Atom">
    <title>Crew</title><link rel="self" href="https://example.org/feed?key=FAKE2"/>
    <entry><title>Interview</title><link rel="enclosure" href="${audio}" type="audio/mp4"/></entry>
    <entry><title>FAKE2</title><link rel="enclosure" href="https://cdn.example/new.mp3"/></entry>
  </feed>`);
  await button("Update privately").click();
  await expect(button("Open Interview")).toBeVisible();
  const after = await saved();
  expect(after.imported[show]).toHaveLength(2);
  expect(after.imported[show][0]).toEqual(before.imported[show][0]);
  expect(JSON.stringify(after)).not.toContain("FAKE");
  expect(await body.evaluate(() => [window.calls, window.opens])).toEqual([[], []]);
  await button("Play Interview").click();
  const source = await body.evaluate(() => window.opens.at(-1).source);
  expect(source).toEqual({ url: audio, mimeType: "audio/mp4" });
  expect(JSON.stringify(await body.evaluate(() => window.opens))).not.toMatch(/FAKE|import:private:/);
  await expect(button("Share moment")).toHaveCount(0);
  await body.evaluate(() => window.tick(13));
  await button("Bookmark this moment").click();
  await button("Library").click();
  await button("Bookmarks").click();
  await expect(button("Play at 0:13")).toBeVisible();
  await expect(f.locator('[data-action="share-bookmark"]')).toHaveCount(0);
  await button("Home").click();
  await button("Play " + B).click();
  await body.evaluate(() => window.tick(45));
  await button("Share moment").click();
  await expect(f.locator(".shareBody")).toContainText(B);
  await button("Cancel").click();
  expect(await body.evaluate(() => window.reviewed)).toEqual([]);
  // CI host only. Capture and decline the full template before signing.
  await button("Share moment").click();
  await button("Review post in shell").click();
  await expect.poll(() => body.evaluate(() => window.reviewed.length)).toBe(1);
  const [review] = await body.evaluate(() => window.reviewed);
  const event = data.events.find(e => e.kind === 54 &&
    e.tags.some(t => t[0] === "title" && t[1] === B))!;
  expect(review.tags[0].slice(0, 2)).toEqual(["q", event.id]);
  expect(review.content).toContain(B + "\nStart at 0:45");
  expect(JSON.stringify(await body.evaluate(() => [window.calls, window.reviewed])))
    .not.toMatch(/FAKE|import:private:|Interview/);

});

test("immediate reconnect waits for the last good position after a decoder error", async ({ page }) => {
  const f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  const body = f.locator("body");
  await body.evaluate(() => {
    const store = window.napplet.storage, write = store.setItem.bind(store);
    let once = true;
    store.setItem = async (...args) => {
      if (once) {
        once = false;
        await new Promise(resolve => { window.releaseWrite = resolve; });
        throw Error("temporarily busy");
      }
      return write(...args);
    };
    window.tick(1142);
    window.errorSample();
    window.retire("error");
  });
  await f.getByRole("button", { name: "Resume", exact: true }).click();
  await body.evaluate(() => window.releaseWrite());
  await expect.poll(() => body.evaluate(() => window.commands)).toContainEqual({
    id: "s2", action: "seek", value: 1142,
  });
});

test("removing a bookmark leaves focus on a safe action", async ({ page }) => {
  const f = await open(page, controlled);
  const button = (name: string) => f.getByRole("button", { name, exact: true });
  await button("Play episode").click();
  for (const time of [19, 62]) {
    await f.locator("body").evaluate((_, time) => window.tick(time), time);
    await button("Bookmark this moment").click();
    await expect(f.getByRole("status")).toHaveText(time === 19 ? "Saved at 0:19" : "Saved at 1:02");
  }
  await button("Library").click();
  await button("Bookmarks").click();
  await button("Remove bookmark").first().press("Enter");
  await expect(button("Remove bookmark")).toHaveCount(1);
  await expect(f.locator('[data-main] [data-action="moment"]')).toBeFocused();
});

test("retiring before a delayed final save refreshes both the stopped clock and Home", async ({ page }) => {
  const f = await open(page, controlled);
  await f.getByRole("button", { name: "Play episode", exact: true }).click();
  const body = f.locator("body");
  await body.evaluate(() => window.tick(22));
  const clock = f.locator("[data-main] [data-position]");
  await expect(clock).toHaveText("0:22");
  await body.evaluate(() => {
    const store = window.napplet.storage, write = store.setItem.bind(store);
    store.setItem = async (...args) => {
      await new Promise(resolve => { window.releaseWrite = resolve; });
      return write(...args);
    };
    window.tick(1801.481);
    window.retire("error");
  });
  await expect(f.getByText("Playback stopped. Resume to reconnect.")).toBeVisible();
  await body.evaluate(() => window.releaseWrite());
  await expect(clock).toHaveText("30:01");
  await f.getByRole("button", { name: "Home", exact: true }).click();
  await expect(f.getByRole("button", { name: "Resume at 30:01" })).toBeVisible();
});

test("sampling twice preserves both the original return and the intermediate resume after relaunch", async ({ page }) => {
  let f = await open(page, controlled);
  const button = (name: string) => f.getByRole("button", { name, exact: true });
  await button("Play episode").click();
  await f.locator("body").evaluate(() => window.tick(81));
  await button("Home").click();
  await button("Play " + B).click();
  await f.locator("body").evaluate(() => window.tick(48));
  await button("Home").click();
  await button("Play " + C).click();
  const saved = await f.locator("body").evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  f = await open(page, controlled, saved);
  await button("Library").click();
  await f.getByRole("button", { name: /Resume at 0:48 · A city tuned by ear/ }).click();
  await expect.poll(() => f.locator("body").evaluate(() => window.commands)).toContainEqual({
    id: "s1", action: "seek", value: 48,
  });
  await button("Open queue").click();
  await expect(button("Resume at 1:21")).toBeVisible();
  await expect(button("Resume at 1:21")).toHaveAccessibleDescription(A);
  await f.locator(".queueList .returnTitle").click();
  await expect(f.getByRole("heading", { name: A, exact: true })).toBeVisible();
});

test("collapsed search shows matches before the spaced query settles and keeps their titles and order", async ({ page }) => {
  const f = await open(page, controlled + `
    const original = window.napplet.outbox.query;
    const profile = (key, name) => ({event: {
      kind: 0, pubkey: key.repeat(64), tags: [], content: JSON.stringify({ name })
    }});
    window.napplet.outbox.query = async (filters, options) => {
      const term = filters[0].search;
      if (!term) return original(filters, options);
      if (term === "no solution") {
        await new Promise(resolve => window.addEventListener("release-search", resolve, {once: true}));
        return {events: [profile("a", "No Solution A"), profile("b", "No Solutions renamed")]};
      }
      return {events: term === "nosolution" ? [profile("b", "No Solutions")] : []};
    };`);
  await f.getByRole("button", { name: "Search", exact: true }).click();
  const field = f.getByLabel("Show name");
  await field.fill("no solution");
  await field.press("Enter");
  const matches = f.getByRole("button", { name: /^No Solution/ });
  await expect(matches).toHaveAccessibleName("No Solutions");
  await expect(f.getByText("Searching Nostr…")).toBeVisible();
  await f.locator("body").evaluate(() => window.dispatchEvent(new Event("release-search")));
  await expect(f.getByText("2 shows", { exact: true })).toBeVisible();
  await expect(matches).toHaveCount(2);
  await expect(matches.first()).toHaveAccessibleName("No Solutions");
  await expect(matches.last()).toHaveAccessibleName("No Solution A");
  await field.press("Enter");
  await expect(f.getByText("Searching Nostr…")).toBeVisible();
  await expect(matches).toHaveCount(2);
  await f.locator("body").evaluate(() => window.dispatchEvent(new Event("release-search")));
  await expect(f.getByText("2 shows", { exact: true })).toBeVisible();
  await field.fill("something else");
  await expect(matches).toHaveCount(0);
});

const previewHost = controlled + `
 let observer;
 media.experimentalListening={
   planVersion:1, cancelNext(){}, setRate(){}, setSleep(){},
   watch(id,fn){observer=fn; return {close(){observer=null}}}
 };
 window.receipt=(values)=>observer({revision:window.opens.at(-1).experimentalPlan.revision,
   index:0,ready:false,download:-1,saved:false,rate:1,sleep:"off",...values});
`;
const reviewHost = previewHost + `
  media.onCapabilities = (id, handler) => {
    caps.set(id, handler);
    handler(["pause", "stop"]);
    return {close() { caps.delete(id); }};
  };
  media.sendCommand = (id, action, value) => window.commands.push({id, action, value});
  window.approvePlayback = () => caps.get(cur)?.(["play", "pause", "seek", "stop"]);
`;
const savedReviewLibrary = JSON.stringify({
  version: 1,
  episodes: {review: {id: "review", title: A, show: "Listening fixture", showId: "fixture-show",
    audio: "https://fieldnotes.example/harbour.m4a", mime: "audio/mp4", description: "", published: 1, duration: 4700}},
  followed: {}, queue: [], current: "review", returning: null, positions: {review: 67},
  bookmarks: [], wifi: false, offline: ["review"],
});

async function openPlaybackReview(page: Page, downloads = false) {
  const frame = await open(page, reviewHost, savedReviewLibrary);
  const button = (name: string) => frame.getByRole("button", {name, exact: true});
  if (downloads) {
    await button("Library").click();
    await button("Downloads").click();
    await frame.locator(".mini").getByRole("button", {name: "Resume", exact: true}).click();
  } else {
    await button("Resume at 1:07").click();
  }
  const body = frame.locator("body");
  await expect.poll(() => body.evaluate(() => window.opens.length)).toBe(1);
  return {frame, button, body, notice: frame.locator("#notice")};
}

for (const time of [0, 60]) test("declining a bookmark at " + time + " keeps Home resume at its displayed time", async ({page}) => {
  const saved = {...JSON.parse(savedReviewLibrary), positions:{review:1200}, bookmarks:[{id:"review", time}]};
  const f = await open(page, reviewHost, JSON.stringify(saved));
  const tap = (name:string) => f.getByRole("button", {name, exact:true}).click();
  const body = f.locator("body");
  await tap("Library");
  await tap("Bookmarks");
  await tap(time ? "Play at 1:00" : "Play at 0:00");
  await expect.poll(() => body.evaluate(() => window.opens.length)).toBe(1);
  await body.evaluate(() => { window.errorSample(); window.retire("user"); });
  await tap("Home");
  await tap("Resume at 20:00");
  await expect.poll(() => body.evaluate(() => window.opens.length)).toBe(2);
  expect(await body.evaluate(() => window.opens.at(-1).experimentalPlan.items[0].position)).toBe(1200);
});

test.describe("native playback review focus", () => {
  for (const surface of ["full player", "Downloads mini player"]) {
    test(`Cancel returns to Resume in the ${surface} while a real error remains visible`, async ({page}) => {
      const {button, body, notice} = await openPlaybackReview(page, surface === "Downloads mini player");
      // The trusted review has closed and the platform has returned focus to Back.
      await button("Back").focus();
      await body.evaluate(() => window.retire("user"));
      await expect(notice).toBeEmpty();
      await expect(button("Resume")).toBeFocused();
      expect(await body.evaluate(() => window.commands)).toEqual([]);
      await button("Resume").press("Enter");
      await expect.poll(() => body.evaluate(() => window.opens.length)).toBe(2);
      expect(await body.evaluate(() => window.opens.at(-1).experimentalPlan.items[0].position)).toBe(67);
      await body.evaluate(() => { window.errorSample(); window.retire("error"); });
      await expect(notice).toHaveText(/Playback didn’t start/);
      await expect(button("Try again")).toBeVisible();
    });
  }

  test("confirmed Playing focuses Pause once, without moving focus on later progress", async ({page}) => {
    const {button, body, frame, notice} = await openPlaybackReview(page);
    await button("Back").focus();
    await body.evaluate(() => window.approvePlayback());
    await expect(button("Back")).toBeFocused();
    await body.evaluate(() => window.tick(67));
    await expect(button("Pause")).toBeFocused();
    await button("Back").focus();
    await body.evaluate(() => window.tick(71));
    await expect(frame.locator(".times [data-position]")).toHaveText("1:11");
    await expect(button("Back")).toBeFocused();
    await body.evaluate(() => window.retire("user"));
    await expect(frame.getByText("Playback stopped. Resume to reconnect.")).toBeVisible();
    await expect(notice).toBeEmpty();
  });

  for (const context of ["navigation", "backgrounding", "an unrelated control"]) {
    test(`late Playing leaves focus alone after ${context}`, async ({page}) => {
      const {frame, button, body} = await openPlaybackReview(page, context === "an unrelated control");
      let focused = button("Back");
      if (context === "navigation") {
        await button("Queue").click();
        focused = frame.getByRole("heading", {name: "Queue", exact: true});
      } else if (context === "backgrounding") {
        // Deliver Playing after the foreground returns, as a real host may do.
        await body.evaluate(() => {
          for (const hidden of [true, false]) {
            Object.defineProperty(document, "hidden", {configurable: true, value: hidden});
            document.dispatchEvent(new Event("visibilitychange"));
          }
        });
      } else {
        focused = frame.getByRole("checkbox");
      }
      await focused.focus();
      await body.evaluate(() => { window.approvePlayback(); window.tick(67); });
      await expect(button("Pause")).toBeVisible();
      await expect(focused).toBeFocused();
    });
  }
});

test("a save has its own status, offline row and remove confirmation without playing", async ({page}) => {
  const f = await open(page, previewHost);
  await f.getByRole("button",{name:"Open "+B,exact:true}).click();
  await f.getByRole("button",{name:"Download",exact:true}).click();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const body = f.locator("body");
  expect(await body.evaluate(() => (window as any).opens.at(-1).experimentalPlan.mode)).toBe("save");
  await body.evaluate(() => { (window as any).receipt({download:35}); });
  await expect(f.getByText(/35%/)).toBeVisible();
  await body.evaluate(() => { (window as any).receipt({saved:true}); window.retire("ended"); });
  await f.getByRole("button",{name:"Remove offline audio"}).click();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  expect(await body.evaluate(() => (window as any).opens.at(-1).experimentalPlan.mode)).toBe("remove");
  await body.evaluate(() => { (window as any).receipt({saved:false}); window.retire("ended"); });
  await expect(f.getByText("Offline audio removed")).toBeVisible();
  expect(await body.evaluate(() => window.commands)).toEqual([]);
});

test("a single final receipt after background saves covers every installed episode", async ({page}) => {
  const f = await open(page, previewHost);
  for (const title of [C, B]) {
    await f.getByRole("button",{name:"Open "+title,exact:true}).click();
    await f.getByRole("button",{name:"Add last",exact:true}).click();
    await f.getByRole("button",{name:"Home",exact:true}).click();
  }
  await f.getByRole("button",{name:"Library",exact:true}).click();
  await f.getByRole("button",{name:"Downloads",exact:true}).click();
  await f.getByRole("checkbox").check();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const body = f.locator("body");
  await body.evaluate(() => { (window as any).receipt({index:1, saved:true}); window.retire("ended"); });
  await expect.poll(async () => {
    const l = JSON.parse(await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
    return [l.offline?.length,l.pendingDownloads?.length];
  }).toEqual([2,0]);
  expect(await body.evaluate(() => window.commands)).toEqual([]);
});

test("an interrupted Wi-Fi download retries on Wi-Fi and opt-out forgets the request", async ({page}) => {
  const f = await open(page, previewHost);
  await f.getByRole("button",{name:"Open "+B,exact:true}).click();
  await f.getByRole("button",{name:"Add last"}).click();
  await f.getByRole("button",{name:"Library",exact:true}).click();
  await f.getByRole("button",{name:"Downloads",exact:true}).click();
  const toggle = f.getByRole("checkbox");
  await toggle.check();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const body=f.locator("body");
  await body.evaluate(() => { (window as any).receipt({waiting:true}); });
  await expect(f.getByText("Waiting for Wi-Fi")).toBeVisible();
  await body.evaluate(() => window.retire("error"));
  await f.getByRole("button",{name:"Retry on Wi-Fi"}).click();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  expect(await body.evaluate(() => (window as any).opens.map((o:any)=>o.experimentalPlan.mode))).toEqual(["wifi","wifi"]);
  await toggle.uncheck();
  await expect(f.getByText("Pending",{exact:true})).toHaveCount(0);
});

test("a saved point never looks like the end while the duration is unknown", async ({page}) => {
  const f = await open(page, controlled + `
    window.napplet.resource.bytes = async () => new Blob(['<rss><channel><title>News</title><item><title>Today</title><guid>today</guid><enclosure url="https://host.example/today.m4a" type="audio/mp4"/></item></channel></rss>']);
    media.sendCommand = (id, action) => {
      if (action === "play") st.get(id)?.({status:"buffering", position:19});
    };
  `);
  await f.getByRole("button", {name:"Add RSS feed"}).click();
  await f.getByLabel("Public feed URL").fill("https://host.example/rss");
  await f.getByRole("button", {name:"Preview feed"}).click();
  await f.getByRole("button", {name:"Play Today", exact:true}).click();
  await expect(f.locator(".times [data-position]")).toHaveText("0:19");
  await expect(f.getByText("Duration unavailable")).toBeVisible();
  await expect(f.getByRole("slider")).toHaveCount(0);
  await f.locator("body").evaluate(() => window.tick(20));
  await expect(f.getByRole("slider")).toHaveAttribute("max", "4700");
  await expect(f.getByRole("slider")).toHaveValue("20");
});

test("a public feed redirect supplies a directory without changing the subscription or the XML", async ({page}) => {
  // For the cross-repository proof this input comes from a real TLS redirect
  // and Hypergolic's Resource broker. The browser unit path uses the same shape.
  const capture = process.env.PODCAST_REDIRECT_PROOF;
  const feed = capture ? JSON.parse(readFileSync(capture, "utf8")) as {
    source: string; directory: string; mime: string; xml: string;
  } : {
    source:"https://original.example/rss", directory:"https://cdn.example/shows/", mime:"application/rss+xml",
    xml:'<rss><channel><title>Moved</title><item xml:base="audio/"><title>First</title><guid>one</guid><enclosure url="ep.mp3" type="audio/mpeg"/></item></channel></rss>',
  };
  expect(feed.xml).not.toContain('rel="self"');
  const f = await open(page, previewHost + `
    const feed = ${JSON.stringify(feed).replaceAll("<", "\\u003c")};
    delete window.napplet.outbox;
    const bytes = window.napplet.resource.bytes;
    window.napplet.media.experimentalListening.feedBase = async url => url === feed.source ? feed.directory : null;
    window.napplet.resource.bytes = async url => url === feed.source ? new Blob([feed.xml], {type:feed.mime}) : bytes(url);
  `);
  await f.getByRole("button",{name:"Add RSS feed"}).click();
  await f.getByLabel("Public feed URL").fill(feed.source);
  await f.getByRole("button",{name:"Preview feed"}).click();
  await f.getByRole("button",{name:"Follow show",exact:true}).click();
  await f.getByRole("button",{name:"Play First",exact:true}).click();
  const body = f.locator("body");
  await expect.poll(() => body.evaluate(() => (window as any).opens[0]?.source?.url)).toBe(feed.directory + "audio/ep.mp3");
  const state = JSON.parse(await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1"))!);
  expect(Object.keys(state.followed)).toEqual(["rss:" + feed.source]);
});

test("public relative enclosures use the declared feed base without changing the subscription", async ({page}) => {
  const f = await open(page,controlled + `
    window.napplet.resource.bytes=async ()=>new Blob(['<rss xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Moved</title><atom:link rel="self" href="https://host.example/series/feed.xml"/><item xml:base="audio/"><title>First</title><guid>one</guid><enclosure url="ep.mp3" type="audio/mpeg"/></item></channel></rss>']);
  `);
  await f.getByRole("button",{name:"Add RSS feed"}).click();
  await f.getByLabel("Public feed URL").fill("https://original.example/rss");
  await f.getByRole("button",{name:"Preview feed"}).click();
  await f.getByRole("button",{name:"Play First",exact:true}).click();
  const body=f.locator("body");
  await expect.poll(() => body.evaluate(() => (window as any).opens[0]?.source?.url)).toBe("https://host.example/series/audio/ep.mp3");
  const saved=await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  expect(saved).toContain("rss:https://original.example/rss");
});

test("cancelling one retry after a cold start preserves the other job, queue and bookmark", async ({page}) => {
  let f = await open(page,previewHost);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const saved = () => f.locator("body").evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  for (const title of [B,C]) {
    await button("Home").click();
    await button("Open " + title).click();
    await button("Add last").click();
    await button("Download").click();
    await expect(f.getByText("Review in the shell")).toBeVisible();
    await f.locator("body").evaluate(() => window.retire("error"));
  }
  const library = JSON.parse(await saved());
  expect(library.pendingDownloads).toEqual(library.queue);
  library.bookmarks = [{id:library.queue[0],time:12}];
  f = await open(page,previewHost,JSON.stringify(library));
  await button("Library").click();
  await button("Downloads").click();
  await expect(button("Open " + B)).toHaveAccessibleDescription(/Queued #1.*Bookmark saved.*Download pending/);
  await expect(button("Retry download")).toHaveCount(2);
  expect(await f.locator("body").evaluate(() => window.opens)).toEqual([]);
  await button("Retry download").first().click();
  await button("Cancel download").click();
  await expect(button("Retry download")).toHaveCount(1);
  const after = JSON.parse(await saved());
  expect(after.pendingDownloads).toEqual(library.queue.slice(1));
  expect(after.queue).toEqual(library.queue);
  expect(after.bookmarks).toEqual(library.bookmarks);
});

test("native resume receives the saved point and per-show rate once, including after a cold launch", async ({page}) => {
  let f = await open(page,previewHost);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const body = () => f.locator("body");
  await button("Play episode").click();
  await body().evaluate(() => (window as any).receipt({ready:true, fast:true}));
  await button("Playback controls").click();
  await button("1.5×").click();
  await button("Return to player").click();
  await body().evaluate(() => {window.tick(3722);window.retire("destroyed");});
  await expect.poll(async () => Object.values(JSON.parse(await body().evaluate(() =>
    window.napplet.storage.getItem("podcast.library.v1"))).positions)).toContain(3722);
  const saved = await body().evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  f = await open(page,previewHost + `
    const send = media.sendCommand;
    media.sendCommand=(id,action,value)=>{
      if(action!=="play")return send(id,action,value);
      st.get(id)?.({status:"playing",position:3722.12,duration:4700});
    };`, saved);
  await button("Resume at 1:02:02").click();
  const item = await body().evaluate(() => (window as any).opens[0].experimentalPlan.items[0]);
  expect(item).toMatchObject({position:3722,rate:1.5});
  expect(await body().evaluate(() => window.commands)).toEqual([]);
  await button("Home").click();
  await button("Play " + B).click();
  const sequence = await body().evaluate(() => (window as any).opens.at(-1).experimentalPlan.items);
  expect(sequence.map((item:any) => item.rate)).toEqual([1,1.5]);
  expect(sequence[1].position).toBeCloseTo(3722.12);
});

test("a refreshed GUID keeps its queue and subscription while old audio remains removable", async ({page}) => {
  const f = await open(page,previewHost);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const body = f.locator("body");
  const read = async () => JSON.parse(await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
  const feed = async () => {
    await button("Home").click();
    await button("Add RSS feed").click();
    await f.getByLabel("Public feed URL").fill("https://fieldnotes.example/feed.xml");
    await button("Preview feed").click();
    await expect(button("Open The last crossing")).toBeVisible();
  };
  await feed();
  await button("Follow show").click();
  await button("Open The last crossing").click();
  await button("Add last").click();
  await button("Download").click();
  await body.evaluate(() => { (window as any).receipt({saved:true});window.retire("ended"); });
  await expect(button("Remove offline audio")).toBeVisible();
  const before = await read();
  const id = before.queue[0];
  expect(before.offline).toEqual([id]);
  await body.evaluate(() => {
    const old = window.napplet.resource.bytes;
    window.napplet.resource.bytes = async u => u.endsWith("/feed.xml")
      ? new Blob([(await (await old(u)).text()).replace("harbour.m4a","replacement.m4a")])
      : old(u);
  });
  await feed();
  await button("Library").click();
  await button("Downloads").click();
  const after = await read();
  expect(after.queue).toEqual(before.queue);
  expect(after.episodes[id].audio).toContain("replacement.m4a");
  expect(after.offline).toEqual([]);
  await button("Remove old audio for The last crossing").click();
  expect(await body.evaluate(() => window.opens.at(-1).source.url)).toBe(before.episodes[id].audio);
  await body.evaluate(() => { (window as any).receipt({saved:false});window.retire("ended"); });
  await expect(f.getByText("Previous versions")).toHaveCount(0);
  const last = await read();
  expect(last.previousCopies).toEqual([]);
  expect(last.queue).toEqual(before.queue);
  expect(last.followed).toEqual(before.followed);
});

test("a cold launch recovers only the matching reviewed queue and never starts sound", async ({page}) => {
  const host = previewHost + `
    media.experimentalListening.recover=async revision=>({revision,index:1,position:1868.078});
  `;
  let f = await open(page,host);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const data = () => f.locator("body").evaluate(() => window.napplet.storage.getItem("podcast.library.v1"));
  await button("Play episode").click();
  await f.locator("body").evaluate(() => window.tick(5));
  await button("Home").click();
  await button("Play " + B).click();
  const before = await data();
  const receipt = JSON.parse(before).recovery;
  expect(receipt.ids).toHaveLength(2);
  f = await open(page,host,before);
  await expect(button("Resume at 31:08")).toBeVisible();
  const restored = JSON.parse(await data());
  expect(restored.current).toBe(receipt.ids[1]);
  expect(restored.positions[restored.current]).toBe(1868.078);
  expect(restored.returning).toBeNull();
  expect(restored.recovery).toBeUndefined();
  expect(await f.locator("body").evaluate(() => window.opens)).toEqual([]);
  f = await open(page,host.replace("({revision,index", "({revision:'wrong',index"),before);
  await expect(button("Home")).toBeVisible();
  expect(JSON.parse(await data()).current).toBe(receipt.ids[0]);
});

test("waking on a paused queue item saves its advanced native position without repeating the seek", async ({page}) => {
  const f = await open(page,previewHost + `
    window.pauseAt=(position)=>st.get(cur)?.({status:"paused",reason:"user",position});
  `);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const body = f.locator("body");
  const read = async () => JSON.parse(await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
  await button("Play episode").click();
  await body.evaluate(() => window.tick(61.488));
  await button("Home").click();
  await button("Play " + B).click();
  const before = await read();
  const next = before.returning;
  expect(before.positions[next]).toBe(61.488);
  await body.evaluate(() => {
    // The native player moved on while the guest was suspended. A pause
    // during a sequential transfer may have already released the decoder.
    (window as any).receipt({index:1,ready:false});
    (window as any).pauseAt(109.694);
  });
  await expect.poll(async () => (await read()).positions[next]).toBe(109.694);
  expect((await read()).current).toBe(next);
  await expect(f.getByText(/Waiting for the player to allow seeking/)).toHaveCount(0);
  expect(await body.evaluate(() => window.commands.filter(c => c.action==="seek"))).toEqual([]);
});

test("a cumulative queue receipt cannot write the next position to the interrupted show", async ({page}) => {
  const f = await open(page,previewHost);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const body = f.locator("body");
  const read = async () => JSON.parse(await body.evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
  await button("Play episode").click();
  await body.evaluate(() => window.tick(1200));
  await button("Home").click();
  await button("Open " + C).click();
  await button("Add last").click();
  await button("Home").click();
  await button("Play " + B).click();
  const before = await read();
  const next = before.queue[0];
  expect(await body.evaluate(() => (window as any).opens.at(-1).experimentalPlan.items.map((e:any)=>e.title))).toEqual([B,A,C]);
  await body.evaluate(() => {
    (window as any).receipt({index:2,revision:"0".repeat(32),ready:true});
  });
  expect((await read()).current).toBe(before.current);
  await body.evaluate(() => {
    (window as any).receipt({index:2,ready:false});
    (window as any).receipt({index:2,ready:true});
    window.tick(19);
    window.retire("destroyed");
  });
  await expect.poll(async () => (await read()).positions[next]).toBe(19);
  const after = await read();
  expect(after.current).toBe(next);
  expect(after.queue).toEqual([]);
  expect(after.returning).toBeNull();
  expect(after.positions[before.current]).toBeUndefined();
  expect(after.positions[before.returning]).toBeUndefined();
});

const independentHost = previewHost + `
  const independent = window.napplet.media.experimentalListening;
  independent.independentSaveVersion = 1;
  window.downloadQueries = [];
  independent.saveStatus = async revision => {
    window.downloadQueries.push(["status", revision]);
    if (window.failDownloadStatus) throw Error("Status was not checked");
    return window.downloadReceipt ?? null;
  };
  independent.cancelSave = async revision => {
    window.downloadQueries.push(["cancel", revision]);
    if (window.failDownloadCancel) throw Error("Could not confirm cancellation");
    return window.downloadReceipt ? {...window.downloadReceipt, state:"cancelled"} : null;
  };
`;

test("a reopened independent save reconciles the reviewed files without requesting them again", async ({page}) => {
  let f = await open(page, independentHost);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const body = () => f.locator("body");
  const saved = async () => JSON.parse(await body().evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
  await button("Open " + B).click();
  await button("Add last").click();
  await button("Download").click();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const first = await saved();
  const revision = first.downloadReview.revision;
  expect(await body().evaluate(() => window.opens.at(-1).experimentalPlan)).toMatchObject({
    mode:"save", revision, independent:true,
  });
  f = await open(page, independentHost + `window.downloadReceipt=${JSON.stringify({revision, state:"completed", completed:1, index:0})};`, JSON.stringify(first));
  await button("Library").click();
  await button("Downloads").click();
  await expect(f.getByText("Saved offline", {exact:true}).first()).toBeVisible();
  await expect(button("Remove offline audio")).toBeEnabled();
  const after = await saved();
  expect(after.offline).toEqual(first.queue);
  expect(after.queue).toEqual(first.queue);
  expect(after.downloadReview).toBeUndefined();
  expect(await body().evaluate(() => window.opens)).toEqual([]);
});

for (const state of ["interrupted", "cancelled"] as const) test("a later offline copy survives earlier removal when the receipt is " + state, async ({page}) => {
  let f = await open(page, independentHost);
  const button = (name: string) => f.getByRole("button", {name, exact:true});
  const body = () => f.locator("body");
  const saved = async () => JSON.parse(await body().evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
  for (const title of [B, C]) {
    await button("Home").click();
    await button("Open " + title).click();
    await button("Add last").click();
  }
  await button("Library").click();
  await button("Downloads").click();
  await f.getByRole("checkbox").check();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const first = await saved();
  const {revision, items} = first.downloadReview;
  first.offline = first.queue;
  first.pendingDownloads = [];
  first.downloadReview.completed = 2;
  const receipt = {revision, state, completed:0, index:0, savedMask:2};
  f = await open(page, independentHost + "window.downloadReceipt=" + JSON.stringify(receipt) + ";", JSON.stringify(first));
  await button("Library").click();
  await button("Downloads").click();
  await expect(button("Retry on Wi-Fi")).toHaveCount(1);
  await expect(button("Remove offline audio")).toHaveCount(1);
  expect((await saved()).offline).toEqual([first.queue[1]]);
  expect((await saved()).pendingDownloads).toEqual([first.queue[0]]);
  expect((await saved()).downloadReview).toBeUndefined();
  expect(await body().evaluate(() => window.opens)).toEqual([]);

  await button("Retry on Wi-Fi").click();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const retry = await body().evaluate(() => (window as any).opens.at(-1).experimentalPlan);
  expect(retry.revision).not.toBe(revision);
  expect(retry.items.map((item: {url:string}) => item.url)).toEqual([items[0].audio]);
  expect((await saved()).queue).toEqual(first.queue);
});

test("uncertain status and cancel preserve the reviewed job until a Wi-Fi opt-out is confirmed", async ({page}) => {
  let f = await open(page, independentHost);
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const body = () => f.locator("body");
  const saved = async () => JSON.parse(await body().evaluate(() => window.napplet.storage.getItem("podcast.library.v1")));
  for (const title of [B,C]) {
    await button("Home").click();
    await button("Open " + title).click();
    await button("Add last").click();
  }
  await button("Library").click();
  await button("Downloads").click();
  await f.getByRole("checkbox").check();
  await expect(f.getByText("Review in the shell")).toBeVisible();
  const first = await saved();
  const revision = first.downloadReview.revision;
  const partial = {revision, state:"working", completed:1, index:1};
  f = await open(page, independentHost + `window.failDownloadStatus=true;window.downloadReceipt=${JSON.stringify(partial)};`, JSON.stringify(first));
  await button("Library").click();
  await button("Downloads").click();
  await expect(button("Retry on Wi-Fi").first()).toBeEnabled();
  await button("Retry on Wi-Fi").first().click();
  expect((await saved()).downloadReview.revision).toBe(revision);
  expect(await body().evaluate(() => window.opens)).toEqual([]);
  await body().evaluate(() => { (window as any).failDownloadStatus = false; (window as any).failDownloadCancel = true; });
  await expect(f.getByText("Saving " + C, {exact:true})).toBeVisible({timeout:5000});
  const wifi = f.getByRole("checkbox");
  await wifi.click();
  await expect(wifi).toBeChecked();
  expect((await saved()).downloadReview.revision).toBe(revision);
  await body().evaluate(() => { (window as any).failDownloadCancel = false; });
  await wifi.click();
  await expect(wifi).not.toBeChecked();
  await expect(button("Cancel download")).toHaveCount(0);
  const after = await saved();
  expect(after.downloadReview).toBeUndefined();
  expect(after.offline).toEqual(first.queue.slice(0,1));
  expect(after.pendingDownloads).toEqual([]);
  expect(after.queue).toEqual(first.queue);
  expect(after.wifi).toBe(false);
  expect(await body().evaluate(() => window.opens)).toEqual([]);
});

for (const colorScheme of ["light", "dark"] as const) test("small phone and enlarged text keep transcript, playback and queue controls reachable in " + colorScheme, async ({page}) => {
  await page.setViewportSize({width:320,height:560});
  await page.emulateMedia({colorScheme});
  const f = await open(page, controlled + ';document.documentElement.style.fontSize = "200%";');
  const button = (name:string) => f.getByRole("button",{name,exact:true});
  const fit = async () => {
    const geometry = await f.locator("[data-main]").evaluate(el => ({
      main:el.scrollWidth - el.clientWidth, body:document.body.scrollWidth - innerWidth,
    }));
    expect(geometry.main).toBeLessThanOrEqual(1);
    expect(geometry.body).toBeLessThanOrEqual(1);
  };
  await fit();
  await button("Add RSS feed").click();
  await f.getByLabel("Public feed URL").fill("https://fieldnotes.example/feed.xml");
  await button("Preview feed").click();
  await button("Open The last crossing").click();
  await expect(button("Transcript")).toBeEnabled();
  await button("Transcript").click();
  await f.getByLabel("Find a phrase").fill("higher");
  await expect(f.getByText("A higher horn answers the first.")).toBeVisible();
  await fit();
  await button("Play from 0:08").click();
  await expect(button("Pause").first()).toBeVisible();
  await button("Pause").first().click();
  await fit();
  await button("Home").click();
  await button("Open " + B).click();
  await button("Add last").click();
  await button("Queue").click();
  await button("Edit").click();
  await expect(button("Remove " + B)).toBeEnabled();
  await fit();
});

test("opaque membership paths stay out of public RSS requests while readable and publisher feeds open", async ({page}) => {
  const host = controlled + `
    window.feedReads = [];
    const artwork = window.napplet.resource.bytes;
    window.napplet.resource.bytes = async url => {
      if (url.endsWith(".jpg")) return artwork(url);
      window.feedReads.push(url);
      return new Blob(['<rss><channel><title>Wire proof</title><item><title>First</title><guid>one</guid><enclosure url="https://audio.example.org/ep.mp3" type="audio/mpeg"/></item></channel></rss>']);
    };
  `;
  let f = await open(page, host);
  const button = (name:string) => f.getByRole("button", {name,exact:true});
  const read = () => f.locator("body").evaluate(() => (window as any).feedReads);
  const openUrl = async (url:string) => {
    await button("Home").click();
    await button("Add RSS feed").click();
    await f.getByLabel("Public feed URL").fill(url);
    await button("Preview feed").click();
  };
  const token = "rZ8uLaS7Tw4KwG2VnQhM3UjPrY0BdXCoFNsEi69q";
  for (const route of [token + "/feed.xml", "feeds/" + token + ".rss", "feeds/%72" + token.slice(1) + "/index.xml"]) {
    await openUrl("https://feeds.example.org/" + route);
    await expect(f.getByText(/Use a public HTTPS address|Wire proof/).first()).toBeVisible();
    expect(await read()).toEqual([]);
  }
  const publicFeeds = [
    "https://www.nasa.gov/feeds/podcasts/houston-we-have-a-podcast/",
    "https://feeds.megaphone.fm/nationalaeronauticsandspaceadministration1776343825",
    "https://feeds.example.org/weekly-interviews-about-science-and-the-night-sky.xml",
  ];
  for (const url of publicFeeds) {
    await openUrl(url);
    await expect(f.getByRole("heading", {name:"Wire proof"})).toBeVisible();
  }
  expect(await read()).toEqual(publicFeeds);
  const previouslyFollowed = "rss:https://feeds.example.org/" + token + "/feed.xml";
  f = await open(page, host, JSON.stringify({
    version:1, episodes:{}, followed:{[previouslyFollowed]:"Legacy saved feed"}, queue:[], current:null,
    returning:null, positions:{}, bookmarks:[], wifi:false,
  }));
  await button("Library").click();
  await button("Legacy saved feed").click();
  await expect(f.getByText(/Use a public HTTPS address/)).toBeVisible();
  expect(await read()).toEqual([]);
});
