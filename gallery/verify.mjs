import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(
  new URL("../apps/discovery/package.json", import.meta.url),
);
const { chromium } = require("@playwright/test");
const dist = path.resolve(fileURLToPath(new URL("./dist/", import.meta.url)));
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
  ".json": "application/json",
  ".txt": "text/plain",
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.resolve(
    dist,
    "." +
      url.pathname.slice("/napplets".length) +
      (url.pathname.endsWith("/") ? "index.html" : ""),
  );
  if (
    !url.pathname.startsWith("/napplets/") ||
    !file.startsWith(dist + path.sep)
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(file);
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] }).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1240, height: 900 },
  });
  await page.goto(
    process.env.GALLERY_URL ||
      "http://127.0.0.1:" + server.address().port + "/napplets/",
  );
  const shot = async (name) => {
    if (process.env.GALLERY_SHOTS)
      await page.screenshot({
        path: path.join(process.env.GALLERY_SHOTS, name + ".png"),
        fullPage: true,
      });
  };
  const chooseView = (name) => page.getByText(name, { exact: true }).click();
  const selected = (name) =>
    page.getByRole("radio", { name, exact: true }).isChecked();
  assert(await selected("Desktop"));
  await shot("gallery");
  // Populate only this browser DOM to exercise the production CSS at catalog scale.
  const layout = await page.evaluate(() => {
    const grid = document.querySelector(".cards");
    const more = Array.from({ length: 54 }, () =>
      grid.firstElementChild.cloneNode(true),
    );
    grid.append(...more);
    const columns =
      getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const cardWidth = more[0].getBoundingClientRect().width;
    more.forEach((card) => card.remove());
    return { columns, cardWidth };
  });
  assert(layout.columns >= 4 && layout.cardWidth < 320);
  await chooseView("Mobile");
  assert(await selected("Mobile"));
  await shot("gallery-mobile-view");
  const listing = page.url();
  await page.getByRole("link", { name: "Try Chessmesh", exact: true }).click();
  const chess = page.frameLocator("iframe");
  await chess.locator('[data-act="local"]').click();
  await chess.getByRole("button", { name: "Start game" }).click();
  for (const cell of ["e2", "e4"]) await chess.locator('[data-act="sq:' + cell + '"]').click();
  await chess.locator('[data-act="sq:e4"][aria-label*="White pawn"]').waitFor();
  await page.goto(listing);
  await chooseView("Mobile");
  await page.getByRole("link", { name: "Try Discover", exact: true }).click();
  const frame = page.frameLocator("iframe");
  await frame.locator(".community-cover img").waitFor();
  const preview = page.locator("iframe");
  const hash = await preview.getAttribute("data-hash");
  const candidate = await (await page.request.get(new URL("unsigned-manifest.json", page.url()).href)).json();
  assert(candidate.tags.some(([key, value]) => key === "d" && value === "napplet-discovery"));
  assert(candidate.tags.some(([key, value]) => key === "x" && value === hash));

  await frame
    .getByRole("button", { name: "Details for Orbit Tiles" })
    .waitFor();
  assert(await selected("Mobile"));
  const playerWidth = () =>
    page.locator("iframe").evaluate((el) => el.clientWidth);
  assert((await playerWidth()) <= 390);
  await shot("player-mobile-view");
  await frame.getByRole("searchbox").fill("Orbit");
  await chooseView("Desktop");
  assert((await playerWidth()) >= 950);
  assert.equal(await frame.getByRole("searchbox").inputValue(), "Orbit");
  await frame.getByRole("searchbox").fill("");
  if (process.env.GALLERY_ART) {
    const element = page.locator("iframe");
    await element.evaluate((el) => {
      el.style.width = "640px";
      el.style.height = "420px";
    });
    await element.screenshot({ path: process.env.GALLERY_ART });
    await element.evaluate((el) => el.removeAttribute("style"));
  }
  await shot("discovery");
  await frame.getByRole("searchbox").fill("Orbit");
  await frame.getByRole("button", { name: "Details for Orbit Tiles" }).click();
  await frame
    .getByRole("heading", { name: "Orbit Tiles", exact: true })
    .waitFor();
  await shot("details");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "All napplets" }).click();
  await page.getByRole("link", { name: "Try Shortwave" }).waitFor();
  await page.locator('html[data-view="desktop"] .cards').waitFor();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert(await selected("Desktop"));
  await chooseView("Mobile");
  await shot("mobile");
  await page.getByRole("link", { name: "Try Discover", exact: true }).click();
  await frame
    .getByRole("button", { name: "Details for Pocket Almanac" })
    .click();
  await frame
    .getByRole("heading", { name: "Pocket Almanac", exact: true })
    .waitFor();
  await shot("mobile-player");
  await page.getByRole("link", { name: "All napplets" }).click();
  await page.getByRole("link", { name: "Try Profile" }).click();
  const guest = page.frameLocator("iframe");
  const viewport = page.locator("iframe");
  async function seePhoto(selector) {
    const box = guest.locator(selector).first();
    await box.scrollIntoViewIfNeeded();
    await box.locator("img").waitFor();
  }
  async function profileShot(name) {
    if (!process.env.GALLERY_SHOTS) return;
    const height = await guest
      .locator("body")
      .evaluate((el) => el.scrollHeight);
    await viewport.evaluate(
      (el, h) => (el.style.height = h + 4 + "px"),
      height,
    );
    await guest.locator("body").evaluate(() => window.scrollTo(0, 0));
    await viewport.screenshot({
      path: path.join(process.env.GALLERY_SHOTS, "profile-" + name + ".png"),
    });
    await viewport.evaluate((el) => el.style.removeProperty("height"));
  }
  await guest.getByRole("heading", { name: "macro88" }).waitFor();
  await seePhoto(".attachment");
  await profileShot("owner");
  await guest.getByRole("button", { name: "Share profile" }).click();
  await guest.getByLabel("Public key", { exact: true }).waitFor();
  await profileShot("share");
  await guest.getByRole("button", { name: "Profile", exact: true }).click();
  await guest.getByRole("button", { name: "Edit profile" }).click();
  await guest.getByLabel("Display name").waitFor();
  await profileShot("edit");
  await guest.getByLabel("Display name").fill("Gallery author");
  await guest.getByRole("button", { name: "Save profile" }).click();
  await guest.getByRole("heading", { name: "Gallery author" }).waitFor();
  await guest.getByRole("button", { name: "Manage relays" }).click();
  await guest.getByLabel("Relay role").first().selectOption("write");
  await guest.getByRole("button", { name: "Review changes" }).click();
  await profileShot("relays");
  await guest.getByRole("button", { name: "Publish relay list" }).click();
  await guest.getByText("Relay list published.").waitFor();
  // Restore the signed fixture metadata before exercising receipt verification.
  await page.reload();
  await guest.getByRole("heading", { name: "macro88" }).waitFor();
  await page.getByLabel("Demo profile").selectOption("visitor");
  await guest.getByRole("heading", { name: "Mira Vale" }).waitFor();
  await seePhoto(".attachment");
  await profileShot("visitor");
  await guest.getByRole("button", { name: "Follow", exact: true }).click();
  await guest.getByRole("button", { name: "Unfollow", exact: true }).click();
  for (const name of ["Replies", "Media", "Zaps"]) {
    await guest.getByRole("button", { name, exact: true }).click();
    if (name === "Media") await seePhoto(".media-item");
    if (name === "Zaps") await guest.getByText("42 sats").waitFor();
    await profileShot(name.toLowerCase());
  }
  await guest.getByRole("button", { name: "Sent", exact: true }).click();
  await guest.getByText("21 sats").waitFor();
  await profileShot("sent");
  await page.setViewportSize({ width: 1240, height: 900 });
  await chooseView("Desktop");
  await page.reload();
  await seePhoto(".attachment");
  await profileShot("desktop");
  await shot("profile-playground");
  if (process.env.PROFILE_ART)
    await viewport.screenshot({ path: process.env.PROFILE_ART });
  await page.getByRole("link", {name:"All napplets"}).click();
  await chooseView("Mobile");
  await page.getByRole("link", {name:"Try Shortwave"}).click();
  const chat = page.frameLocator("iframe");
  await chat.getByRole("button", {name:/Physics lab/}).waitFor();
  await shot("shortwave-playground");
  await chat.getByRole("button", {name:/Physics lab/}).click();
  await page.getByLabel("Physics lab connected").uncheck();
  await chat.locator(".room-head").getByText("None reachable").waitFor();
  await chat.getByRole("textbox",{name:"Message",exact:true}).fill("Meet at the lab.");
  await chat.getByRole("button",{name:"Send message"}).click();
  await chat.getByText("Waiting for a connection",{exact:true}).waitFor();
  await shot("shortwave-queued");
  await page.getByLabel("Physics lab connected").check();
  await chat.getByText("Sent",{exact:true}).waitFor();
  await chat.getByRole("button",{name:"Back to chats"}).click();
  await chat.getByRole("button",{name:"New room"}).click();
  await chat.getByRole("textbox",{name:"Room name"}).fill("Flight deck");
  await chat.getByRole("button",{name:"Create room",exact:true}).click();
  await chat.getByRole("heading",{name:"Flight deck"}).waitFor();
  await page.getByRole("link", {name:"All napplets"}).click();
  await page.getByRole("link", {name:"Try Activity"}).click();
  const activity = page.frameLocator("iframe");
  await activity.getByRole("button", {name:"↑ 5 new replies"}).waitFor();
  await activity.getByRole("button", {name:"Reply to Maya Chen"}).first().click();
  await activity.getByLabel("Replying to Maya Chen").fill("A polariser helped.");
  await activity.getByRole("button", {name:"Send reply", exact:false}).click();
  await activity.getByText("✓ Published").waitFor();
  await page.getByRole("link", {name:"All napplets"}).click();
  await page.getByRole("link", {name:"Try Notes"}).click();
  const notes = page.frameLocator("iframe");
  await notes.getByRole("button", {name:"↑ 20 new notes"}).click();
  await notes.locator("#stream article:focus").getByText("Field note 1 from the coast path.").waitFor();
  await notes.getByRole("button", {name:"Reply to Lee Park"}).click();
  await notes.getByLabel("Replying to Lee Park").fill("Which route did you take?");
  await notes.locator("form").getByRole("button", {name:"Reply", exact:true}).click();
  await notes.locator("#content .body").filter({hasText:"Which route did you take?"}).waitFor();
  await page.getByRole("link", {name: "All napplets"}).click();
  await page.getByRole("link", {name: "Try People"}).click();
  const people = page.frameLocator("iframe");
  await people.getByRole("button", {name: "Discover"}).click();
  await people.getByRole("button", {name: /Coastal photographers/}).click();
  await people.getByRole("button", {name: /Select Mira Vale/}).click();
  await people.getByRole("button", {name: "Review 1 follow"}).click();
  await people.getByRole("button", {name: "Continue to approval"}).click();
  await people.getByText("Following updated.").waitFor();
  await page.getByRole("link", {name: "All napplets"}).click();
  await page.getByRole("link", {name: "Try Podcast"}).click();
  if (process.env.PODCAST_SHOTS) await page.setViewportSize({ width: 1240, height: 1206 });
  const podcast = page.frameLocator("iframe");
  const control = (name) => podcast.getByRole("button", { name, exact: true });
  const podcastShot = async (name) => {
    if (process.env.PODCAST_SHOTS)
      await page.locator("iframe").screenshot({path: path.join(process.env.PODCAST_SHOTS, name + ".png")});
  };
  const sampleHash = await page.locator("iframe").getAttribute("data-hash");
  const podcastManifest = await (await page.request.get(new URL("unsigned-manifest.json", page.url()).href)).json();
  assert(podcastManifest.tags.some(([k,v]) => k === "x" && v === sampleHash));
  await page.emulateMedia({colorScheme: "dark"});
  await podcast.locator("[data-main] .episodeRow img").first().waitFor();
  await shot("podcast-playground");
  await podcastShot("home");
  await control("Play The harbour after dark").click();
  await control("Pause").waitFor();
  await podcast.locator("#scrub").fill("8");
  await podcast.getByText("0:08", {exact:true}).first().waitFor();
  await podcastShot("player");
  await control("Bookmark this moment").click();
  await podcast.getByRole("status").getByText(/Saved at/).waitFor();
  await control("Share this moment").click();
  await podcast.getByText("Public on Nostr", {exact:true}).waitFor();
  await podcastShot("share");
  await control("Cancel").click();
  await control("Home").click();
  await control("Open What clay remembers").click();
  await control("Add last").click();
  await control("Home").click();
  await control("Play A city tuned by ear").click();
  await control("Open queue").click();
  const interrupted = podcast.locator("[data-main] .queueList .return");
  await interrupted.getByRole("button", {name: "Open The harbour after dark", exact: true}).waitFor();
  await interrupted.getByRole("button", {name: /^Resume at 0:\d{2}$/}).waitFor();
  await page.emulateMedia({colorScheme: "light"});
  if (process.env.PODCAST_SHOTS) await podcast.locator("[role=status]:empty").waitFor({state: "attached"});
  await podcastShot("queue");
  await chooseView("Desktop");
  await podcastShot("wide");
  await chooseView("Mobile");
  await control("Home").click();
  await control("Add RSS feed").click();
  await podcast.getByLabel("Public feed URL").fill("https://fieldnotes.example/feed.xml");
  await podcast.getByLabel("Public feed URL").press("Enter");
  await podcast.getByRole("heading", {name:"Harbour Sound Journal"}).waitFor();
  await podcastShot("rss");
  await control("Open The last crossing").click();
  await control("Transcript").click();
  await podcast.getByLabel("Find a phrase").fill("horn");
  await podcast.getByText("A higher horn answers the first.").waitFor();
  await podcastShot("transcript");
  console.log("Activity, Chessmesh, Discover, Profile, Shortwave, Notes, People and Podcast playable flows passed.");
} finally {
  await browser?.close();
  server.close();
}
