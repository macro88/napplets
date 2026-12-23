import { expect, test, type Page } from "@playwright/test";
import { podcastSample } from "../../../gallery/podcast-sample.mjs";
import { controlled, open } from "./support.ts";

const sample = await podcastSample({ longShares: true });

async function shared(page: Page, setup = "") {
  const frame = await open(page, controlled + setup, null, "release", sample);
  await frame.getByRole("button", { name: "Shared", exact: true }).click();
  return frame;
}

test("Shared appears with identity and follows, and Play starts at the shared time", async ({ page }) => {
  const frame = await shared(page);
  const posts = frame.getByRole("article");
  await expect(posts).toHaveCount(2);
  const post = posts.filter({ hasText: "Lena" });
  await expect(post.getByText("Listen for the tram. Start at 12:04")).toBeVisible();
  await expect(post.getByText("Room Tone · from 12:04")).toBeVisible();
  await expect(post.locator(".cover")).toBeVisible();
  await expect(frame.getByText("An unavailable episode.")).toHaveCount(0);
  await post.getByRole("button", { name: "Play A city tuned by ear" }).click();
  await expect.poll(() => frame.locator("body").evaluate(() => window.commands))
    .toContainEqual({ id: "s1", action: "seek", value: 724 });
});

test("Shared is hidden without identity", async ({ page }) => {
  const frame = await open(page, "delete window.napplet.identity;", null, "release", sample);
  await expect(frame.getByRole("button", { name: "Open A city tuned by ear" })).toBeVisible();
  await expect(frame.getByRole("button", { name: "Shared" })).toHaveCount(0);
});

test("switching to an identity without follows clears the previous shares", async ({ page }) => {
  const frame = await shared(page);
  await expect(frame.getByRole("article")).toHaveCount(2);
  await frame.locator("body").evaluate(() =>
    window.podcastDemo.setIdentity({ pubkey: "e".repeat(64), follows: [] }));
  await expect(frame.getByRole("button", { name: "Shared" })).toHaveCount(0);
  await expect(frame.getByRole("article")).toHaveCount(0);
  await expect(frame.getByRole("button", { name: "Open A city tuned by ear" })).toBeVisible();
});

test("a malformed Start at shows the length and plays from the start", async ({ page }) => {
  const frame = await shared(page);
  const post = frame.getByRole("article").filter({ hasText: "12:99" });
  await expect(post.getByText("Hand to Hand · 1 min")).toBeVisible();
  await post.getByRole("button", { name: "Play What clay remembers" }).click();
  await expect.poll(() => frame.locator("body").evaluate(() => window.commands.map(c => c.action)))
    .toEqual(["play"]);
});

test("a source that cannot seek plays from the start", async ({ page }) => {
  const frame = await shared(page, `
    media.onCapabilities=(id,fn)=>{fn(["play","pause","stop"]);return {close(){}}};
  `);
  await frame.getByRole("button", { name: "Play A city tuned by ear" }).click();
  await expect.poll(() => frame.locator("body").evaluate(() => window.commands.map(c => c.action)))
    .toEqual(["play"]);
});

test("Add to queue appends the shared episode", async ({ page }) => {
  const frame = await shared(page);
  for (const name of ["Sam", "Lena"]) {
    await frame.getByRole("article").filter({ hasText: name })
      .getByRole("button", { name: "Add to queue" }).click();
  }
  await expect.poll(() => frame.locator("body").evaluate(async () =>
    JSON.parse(await window.napplet.storage.getItem("podcast.library.v1")).queue))
    .toEqual(["nostr:" + "6".repeat(64), "nostr:" + "5".repeat(64)]);
});

test("reading shares publishes nothing", async ({ page }) => {
  const frame = await shared(page, `
    window.publications=0;
    window.napplet.outbox.publish=async()=>{window.publications++;return {ok:false}};
  `);
  await expect(frame.getByRole("article")).toHaveCount(2);
  await frame.getByRole("button", { name: "Open A city tuned by ear" }).click();
  await expect(frame.getByRole("heading", { name: "A city tuned by ear" })).toBeVisible();
  expect(await frame.locator("body").evaluate(() => window.publications)).toBe(0);
});

test("the show page lists only its own shares with a count", async ({ page }) => {
  const frame = await shared(page);
  await frame.getByRole("button", { name: "Play A city tuned by ear" }).click();
  await frame.getByRole("button", { name: "Room Tone" }).click();
  await frame.getByRole("button", { name: "Shared 1" }).click();
  await expect(frame.getByRole("article")).toHaveCount(1);
  await expect(frame.getByRole("article")).toContainText("Listen for the tram.");
});
