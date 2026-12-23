import { test, expect, type FrameLocator } from "@playwright/test";
import { accentFills } from "@napplets/family-kit/testing";
import { controlled, data, open } from "./support.ts";
import bundle from "../src/starters/fixture.json" with {type:"json"};

const button = (frame: FrameLocator, name: string) => frame.getByRole("button", { name, exact:true });
const episode = "Why satellites fall slowly";
const fixtureSample = { ...data, events: [...data.events, ...bundle.episodes, ...bundle.shows] };

test("player links to the show and updates chapters and transcript only from confirmed time", async ({page}) => {
  const f = await open(page, controlled, null, "fixture");
  await button(f, "Play episode").click();
  await expect(f.locator(".player .banner img")).toBeVisible();
  await expect(f.locator(".player h1")).toHaveText(episode);
  await expect(f.locator(".player h1")).toHaveCSS("font-family", /Georgia/);
  await expect(button(f, "Low Orbit")).toBeVisible();
  await expect(f.locator(".segment")).toHaveCount(3);
  await expect(f.locator(".chapter-line")).toHaveText("Chapter 1 of 3 · At the pier");
  await f.locator("body").evaluate(() => window.tick(9));
  await expect(f.locator(".chapter-line")).toHaveText("Chapter 2 of 3 · Between two shores");
  await button(f, "Transcript").click();
  await expect(f.locator(".passage[aria-current=true]")).toContainText("higher horn");
  await f.getByLabel("Find a phrase").fill("last");
  await f.locator(".passage").click();
  await expect(f.locator(".chapter-line")).toContainText("Chapter 3 of 3");
  await expect(f.locator(".segment")).toHaveCount(3);
  await button(f, "Forward 30 seconds").click();
  await expect(f.locator(".times [data-position]")).toHaveText("0:45");
  await button(f, "Back 15 seconds").click();
  await expect(f.locator(".times [data-position]")).toHaveText("0:30");
  await button(f, "Bookmark this moment").click();
  await expect(f.getByRole("status")).toHaveText("Saved at 0:30");
  await expect(button(f, "Speed")).toHaveText("Speed");
  await expect(button(f, "Sleep")).toHaveText("Sleep");
});

test("a non-seekable episode without publisher material keeps Details and native tool values", async ({page}) => {
  const f = await open(page, controlled.replace(',"seek"', '') + `
    let receive;
    media.experimentalListening = {
      planVersion:1, cancelNext(){}, setRate(){}, setSleep(){},
      watch(id,fn){ receive=fn;return {close(){}} }
    };
    window.rateChange=()=>receive({revision:window.opens.at(-1).experimentalPlan.revision,
      index:0, ready:true, download:-1, saved:false, rate:1.5, sleep:15, fast:true});`);
  await button(f, "Play A city tuned by ear").click();
  await expect(button(f, "Forward 30 seconds")).toHaveCount(0);
  await expect(button(f, "Details")).toBeVisible();
  await expect(button(f, "Chapters")).toHaveCount(0);
  await expect(button(f, "Transcript")).toHaveCount(0);
  await f.locator("body").evaluate(() => (window as any).rateChange());
  await expect(button(f, "Speed")).toHaveText("1.5×");
  await expect(button(f, "Sleep")).toHaveText("15 min");
});

test("show credits a confirmed host, shares a public reference and asks before unfollowing", async ({page}) => {
  const f = await open(page, controlled, null, "fixture", fixtureSample);
  await button(f, "About the show").click();
  await expect(f.locator(".show .byline")).toHaveText("Hosted by Ada Okafor");
  await expect(button(f, "loworbit.example")).toBeVisible();
  await expect(f.locator(".show .primary")).toHaveText("Play newest");
  expect(await f.locator("body").evaluate(accentFills)).toHaveLength(1);
  await button(f, "Share show").click();
  await expect(f.locator(".shareBody")).toContainText("nostr:npub1");
  await expect(f.getByText("Public on Nostr", {exact:true})).toBeVisible();
  await button(f, "Cancel").click();
  await button(f, "Play newest").click();
  await f.locator("body").evaluate(() => window.tick(9));
  await button(f, "Close player").click();
  await expect(f.locator(".show .primary")).toHaveText("Follow");
  await button(f, "Follow").click();
  await button(f, "Following").click();
  await expect(f.locator(".unfollow")).toContainText("Stop following Low Orbit?");
  await button(f, "Keep following").click();
  await button(f, "Following").click();
  await button(f, "Unfollow").click();
  await expect(button(f, "Follow")).toBeVisible();
  await f.locator("body").evaluate(() => window.finish());
  await expect(f.locator(".show-episode").getByText(/Played/)).toBeVisible();
});

test("pasted feeds keep their initials and never load the supplied image", async ({page}) => {
  const f = await open(page, controlled + `
    window.calls=[];
    const read=window.napplet.resource.bytes;
    window.napplet.resource.bytes=async url=>{window.calls.push(url); return read(url)};`);
  await button(f, "Add RSS feed").click();
  await f.getByLabel("RSS or Atom XML").fill(`<rss><channel><title>Private show</title>
    <image><url>https://private.example/logo.jpg</url></image><item><title>Interview</title>
    <enclosure url="https://cdn.example/audio.mp3" type="audio/mpeg"/></item></channel></rss>`);
  await button(f, "Import privately").click();
  await expect(f.locator(".show .portrait")).toHaveText("P");
  await expect(button(f,"Share show")).toHaveCount(0);
  expect(await f.locator("body").evaluate(() => (window as any).calls)).not.toContain("https://private.example/logo.jpg");
});

test("Up next orders the interrupted episode before the queue and counts both", async ({page}) => {
  const f = await open(page, controlled, null, "fixture");
  await button(f, "Open queue").click();
  await expect(f.locator("[data-main] .queueList")).toContainText("Nothing queued yet.");
  await button(f, "Home").click();
  await button(f, "Play episode").click();
  await f.locator("body").evaluate(() => window.tick(1200));
  for (const title of ["A city tuned by ear","What clay remembers"]) {
    await button(f, "Home").click();
    await button(f, "Open " + title).click();
    await button(f, "Add last").click();
  }
  await button(f, "Home").click();
  await button(f, "Play The harbour after dark").click();
  await expect(button(f, "Open queue").locator(".badge")).toHaveText("3");
  await button(f, "Open queue").click();
  const list = f.locator("[data-main] .queueList");
  await expect(list.locator(".queueTime")).toHaveText("about 1 min in all");
  await expect(list.locator(".return")).toContainText("Low Orbit · from 20:00");
  await expect(list.locator(".returnTitle,.queueItem .rowTitle")).toHaveText(
    [episode, "A city tuned by ear", "What clay remembers"]);
});
