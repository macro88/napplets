import { test, expect, type FrameLocator } from "@playwright/test";
import { accentFills } from "@napplets/family-kit/testing";
import { controlled, data, open } from "./support.ts";
import { initial } from "../src/library.ts";
import bundle from "../src/starters/fixture.json" with {type:"json"};

const starter = "Why satellites fall slowly";
const button = (f: FrameLocator, name: string) => f.getByRole("button", { name, exact: true });
const main = (f: FrameLocator) => f.locator("[data-main]");
const primary = (f: FrameLocator) => main(f).evaluate(accentFills);
const denial = 'window.napplet.outbox.query=async()=>{throw Error("refused")};';
const large = 'document.documentElement.style.fontSize="200%";';

test("a first visit can play a verified bundled starter when relay reads fail", async ({page}) => {
  const f = await open(page, controlled + denial, null, "fixture");
  await expect(main(f).locator("h1")).toHaveText(starter);
  await expect(f.locator(".context")).toHaveText("Start here · Low Orbit");
  await expect(button(f, "Add RSS feed")).toBeInViewport({ratio:1});
  await expect(f.locator(".homeFeed .message")).toContainText("Could not reach");
  expect(await primary(f)).toHaveLength(1);
  await button(f, "Library").click();
  await button(f, "Home").click();
  await button(f, "Play episode").click();
  await expect(button(f, "Pause")).toBeVisible();
});

test("a release without selected starters leads with Add RSS feed and recent Nostr episodes", async ({page}) => {
  const f = await open(page);
  await expect(button(f, "Add RSS feed")).toBeInViewport({ratio:1});
  await expect(f.locator(".top, .tabs")).toHaveCount(0);
  await expect(f.getByText("New on Nostr")).toBeVisible();
  await expect(main(f).locator(".episodeRow")).toHaveCount(3);
  expect(await primary(f)).toHaveLength(0);
});

test("Continue hides the mini player only until scrolled past", async ({page}) => {
  await page.setViewportSize({width:390, height:560});
  const lib = initial();
  lib.current = "saved";
  lib.positions.saved = 1200;
  lib.episodes.saved = { id:"saved", showId:"test", show:"Radio", title:"A long journey",
    audio:"https://fieldnotes.example/city.m4a", description:"", duration:4200, published:0 };
  const sample = structuredClone(data);
  const row = sample.events.find(e => e.kind === 54)!;
  for (let i = 10; i < 21; i++) sample.events.push({...row, id:i.toString(16).padStart(64,"0")});
  const f = await open(page, controlled + "delete window.napplet.identity;", JSON.stringify(lib), "fixture", sample);
  await expect(f.locator(".context")).toHaveText("Continue · Radio");
  await expect(f.locator(".top .time-left")).toHaveText("50 min left");
  await expect(button(f, "Resume at 20:00")).toBeVisible();
  expect(await primary(f)).toHaveLength(1);
  await expect(f.locator(".mini")).toBeHidden();
  await expect(main(f).locator(".episodeRow")).toHaveCount(8);
  await button(f, "See all").click();
  await expect(main(f).locator(".episodeRow")).toHaveCount(14);
  await main(f).evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(f.locator(".mini")).toBeVisible();
  await main(f).evaluate(el => { el.scrollTop = 0; });
  await expect(f.locator(".mini")).toBeHidden();
});

test("following adds New with a count and an empty state after listening", async ({page}) => {
  const f = await open(page, controlled);
  await button(f, "Open A city tuned by ear").click();
  await button(f, "Follow show").click();
  await button(f, "Home").click();
  await expect(f.locator(".context")).toHaveText("New from Room Tone");
  expect(await primary(f)).toHaveLength(1);
  await button(f, "New 1").click();
  await button(f, "Play episode").click();
  await f.locator("body").evaluate(() => window.tick(6));
  await button(f, "Home").click();
  await expect(f.getByText("New episodes from shows you follow appear here.")).toBeVisible();
  await expect(button(f, "Find shows")).toBeVisible();
  const saved = await f.locator("body").evaluate(async () =>
    JSON.parse(await window.napplet.storage.getItem("podcast.library.v1")));
  expect(saved.homeTab).toBe("new");
  expect(saved.seenNewAt).toBeGreaterThan(0);
});

test("missing artwork, long titles and unknown duration fit Home and player at 200%", async ({page}) => {
  await page.setViewportSize({width:320,height:560});
  const saved = { ...initial(), finished:["nostr:" + bundle.episodes[0].id] };
  const f = await open(page, controlled + large + denial, JSON.stringify(saved), "fixture");
  for (const selector of [".top", ".player"]) {
    const view = main(f).locator(selector);
    await expect(view.locator("h1")).toContainText("How to follow a river");
    await expect(view.locator(".portrait.no-art")).toHaveText("F");
    expect(await main(f).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    for (const label of await view.locator(".meta").allTextContents()) expect(label).not.toMatch(/· ·|·\s*$/);
    if (selector === ".top") await button(f, "Play episode").click();
  }
});
