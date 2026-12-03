import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import sample from "../../../gallery/profile-sample.json" with { type: "json" };
import trace from "./model-traces.json" with { type: "json" };
import { installProfileHost } from "../../../gallery/profile-host.js";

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
const owner = sample.authors[0],
  visitor = sample.authors[1];
test("unsigned manifest pins these exact single-file bytes", () => {
  expect(manifest.kind).toBe(35129);
  expect(manifest.sig).toBeUndefined();
  expect(manifest.tags).toContainEqual([
    "x",
    createHash("sha256").update(html).digest("hex"),
  ]);
  expect(manifest.tags).toContainEqual(["i", "napplet:profile/open", "pubkey"]);
  expect(
    manifest.tags
      .filter(([k]) => k === "R")
      .map((t) => t[1])
      .sort(),
  ).toEqual(["identity", "outbox"]);
  expect(html).not.toMatch(
    /<script[^>]* src=|<link[^>]*rel="stylesheet"|hypergolic/i,
  );
});
async function open(page: Page, setup = "") {
  const script =
    "(" +
    installProfileHost.toString() +
    ")(" +
    JSON.stringify(sample).replaceAll("<", "\\u003c") +
    ");" +
    setup;
  await page.route("https://profile.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: html.replace(
        "<head>",
        () => "<head><script>" + script + "</script>",
      ),
    }),
  );
  await page.goto("https://profile.test/");
}
test("owner, intent visitor, activity tabs, receipts and follow", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "macro88" })).toBeVisible();
  await expect(page.getByText("Morning light from the ridge.")).toBeVisible();
  await page.getByRole("button", { name: "Replies" }).click();
  await expect(
    page.getByText("We made it up just before sunrise."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Media" }).click();
  await expect(page.locator(".media-item")).toHaveCount(1);
  await page.getByRole("button", { name: "Zaps" }).click();
  await expect(page.getByText("21 sats")).toBeVisible();
  await page.getByRole("button", { name: "Sent", exact: true }).click();
  await expect(page.getByText("42 sats")).toBeVisible();
  await page.evaluate(() =>
    postMessage({ type: "profile-demo-open", profile: "visitor" }, "*"),
  );
  await expect(page.getByRole("heading", { name: "Mira Vale" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit profile" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await page.getByRole("button", { name: "Unfollow", exact: true }).click();
  await page.getByRole("button", { name: "Share profile" }).click();
  await expect(page.getByLabel("Public key", { exact: true })).toHaveValue(
    /^npub1/,
  );
});
test("declined metadata save retains draft and a retry preserves unknown metadata", async ({
  page,
}) => {
  await open(
    page,
    `
    delete napplet.upload;
    const read=napplet.outbox.query, send=napplet.outbox.publish;
    napplet.outbox.query=async f=>{const r=await read(f); for(const {event} of r.events) if(event.kind===0) event.content=JSON.stringify({...JSON.parse(event.content),custom:"preserved"});return r;};
    let refused=false;napplet.outbox.publish=async e=>{window.proposed=e;if(!refused){refused=true;return {ok:false,error:"Declined"};}return send(e);};
  `,
  );
  await page.getByRole("button", { name: "Edit profile" }).click();
  await expect(page.getByLabel("Avatar URL")).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.getByLabel("Display name").fill("Updated profile");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Unsaved changes" }),
  ).toBeVisible();
  await expect(page.getByLabel("Display name")).toHaveValue("Updated profile");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(
    page.getByRole("heading", { name: "Updated profile" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(window.proposed.content).custom),
  ).toBe("preserved");
});
test("review NIP-65 role changes, additions and removals before a single publish", async ({
  page,
}) => {
  await open(
    page,
    `const send=napplet.outbox.publish;window.proposals=[];napplet.outbox.publish=e=>{proposals.push(e);return send(e)};`,
  );
  await page.getByRole("button", { name: "Manage relays" }).click();
  await page.getByLabel("Relay role").first().selectOption("write");
  await page.getByRole("button", { name: "Remove" }).last().click();
  await page.getByRole("button", { name: "Add relay" }).click();
  await page.getByLabel("Relay URL").last().fill("wss://example.org");
  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(page.getByText(/Remove wss:/)).toBeVisible();
  expect(await page.evaluate(() => window.proposals.length)).toBe(0);
  await page.getByRole("button", { name: "Publish relay list" }).click();
  await expect(page.getByText("Relay list published.")).toBeVisible();
  expect(await page.evaluate(() => window.proposals[0].tags)).toEqual([
    ["r", "wss://relay.damus.io/", "write"],
    ["r", "wss://example.org/"],
  ]);
});
test("concurrent replacement blocks publication; account change closes private editor", async ({
  page,
}) => {
  await open(
    page,
    `napplet.identity.onChanged=fn=>{window.changed=fn};window.n=0;
    const read=napplet.outbox.query;napplet.outbox.query=async f=>{const r=await read(f);if(f[0].kinds[0]===10002 && ++n===2)r.events[0].event.id="a".repeat(64);return r;};
    window.sent=0;napplet.outbox.publish=()=>{sent++;return {ok:true}};`,
  );
  await page.getByRole("button", { name: "Manage relays" }).click();
  await page.getByRole("button", { name: "Remove" }).first().click();
  await page.getByRole("button", { name: "Review changes" }).click();
  await page.getByRole("button", { name: "Publish relay list" }).click();
  await expect(page.getByText(/Another update arrived/)).toBeVisible();
  await page.evaluate(() => window.changed(""));
  await expect(page.getByText(/Choose an identity/)).toBeVisible();
  expect(await page.evaluate(() => window.sent)).toBe(0);
});
test("Lean identity steps 3–5 and intent step 9 project signed-out, author change and directed open", async ({
  page,
}) => {
  await open(
    page,
    `napplet.identity.getPublicKey=async()=>${JSON.stringify(trace.signedOut.pubkey)};napplet.identity.onChanged=fn=>{window.changed=fn};napplet.intent.onDelivery=fn=>{window.deliver=fn};delete napplet.upload;delete napplet.resource;delete napplet.common;`,
  );
  await expect(page.getByText(/Choose an identity/)).toBeVisible();
  await page.evaluate((key) => window.changed(key), owner);
  await expect(
    page.getByRole("button", { name: "Edit profile" }),
  ).toBeVisible();
  await page.evaluate((delivery) => window.deliver(delivery), {
    ...trace.delivery.delivery,
    payload: { pubkey: visitor },
  });
  await expect(page.getByRole("heading", { name: "Mira Vale" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Follow", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Zaps" }).click();
  await expect(page.getByText(/could not be verified/)).toBeVisible();
});
test("partial reads do not announce an empty list or publish replacement data", async ({
  page,
}) => {
  await open(
    page,
    `napplet.outbox.query=async()=>({events:[],incomplete:true})`,
  );
  await expect(
    page.getByText("Relay results are incomplete.").first(),
  ).toBeVisible();
  await expect(page.getByText("No recent notes found.")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit profile" }).click();
  await expect(page.getByText(/Try again before editing/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save profile" })).toHaveCount(
    0,
  );
});

test("uploaded avatar waits for completion and website remains URL-editable", async ({
  page,
}) => {
  await open(
    page,
    `napplet.upload.upload=async()=>({ok:true,status:"pending",uploadId:"sample-upload"});
    napplet.upload.status=async()=>({ok:true,status:"complete",url:"https://sample.invalid/new.jpg"});`,
  );
  await page.getByRole("button", { name: "Edit profile" }).click();
  await page
    .getByLabel("Choose avatar photo")
    .setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: Buffer.from([0]),
    });
  await expect(page.getByLabel("Avatar URL")).toHaveValue(
    "https://sample.invalid/new.jpg",
  );
  await page
    .getByLabel("Banner URL")
    .fill("https://sample.invalid/new-banner.jpg");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile published.")).toBeVisible();
});
test("a valid signature from the wrong Lightning provider is excluded", async ({
  page,
}) => {
  await open(
    page,
    `napplet.resource.bytes=async()=>new Blob([JSON.stringify({allowsNostr:true,nostrPubkey:"0".repeat(64)})]);`,
  );
  await page.getByRole("button", { name: "Zaps" }).click();
  await expect(page.getByText("No public received zaps found.")).toBeVisible();
  await page.getByRole("button", { name: "Sent", exact: true }).click();
  await expect(page.getByText("No public sent zaps found.")).toBeVisible();
});
test("primary action stays reachable in small and large themed shell frames", async ({
  page,
}) => {
  await open(
    page,
    `napplet.theme={get:async()=>({colors:{background:"#ffffff",text:"#161616",primary:"#7dba98"}}),onChanged:()=>{}};`,
  );
  for (const [width, height] of [
    [200, 160],
    [320, 560],
    [900, 600],
    [2400, 1200],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const open = page.getByRole("button", { name: "Edit profile" });
    await open.click();
    await expect(page.getByLabel("Username")).toBeVisible();
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  }
});
