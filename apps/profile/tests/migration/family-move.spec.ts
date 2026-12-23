import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { samplePhotos } from "../../../../gallery/profile-host.js";
import { open } from "../support.ts";

// Use the same local images as the gallery to cover portraits, banners and attachments.
let photos: Awaited<ReturnType<typeof samplePhotos>>;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  try {
    await page.route("https://gallery.test/", route => route.fulfill({
      contentType: "text/html", body: "<!doctype html>",
    }));
    await page.route("https://gallery.test/sample-art.png", route => route.fulfill({
      path: fileURLToPath(new URL("../../design/mobile-profile-v1.png", import.meta.url)),
    }));
    await page.goto("https://gallery.test/");
    photos = await page.evaluate(samplePhotos);
  } finally {
    await page.close();
  }
});

// Apply only to the original build when capturing the migration reference.
const overlay = `
.editor h1 { font-family: system-ui, -apple-system, sans-serif; font-size: 1.25rem; font-weight: 700; letter-spacing: -0.01em; line-height: 1.25; }
.segments [aria-pressed="true"] { background: var(--bg); color: var(--accent); font-weight: 650; box-shadow: 0 0 0 1px var(--line); }
input, textarea, select { border-color: color-mix(in srgb, var(--ink) 60%, var(--bg)); }`;
const shell = `napplet.theme={get: async () => ({colors:{background:"#ffffff",text:"#161616",primary:"#7dba98"}}), onChanged() {}};`;
const sizes = [[320, 560], [390, 844], [900, 600]] as const;
const screens = [
  "notes", "replies", "media", "zaps-received", "zaps-sent",
  "edit", "relays", "share", "visitor",
] as const;

async function visit(page: Page, screen: typeof screens[number]) {
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByText("Morning light from the ridge.")).toBeVisible();
  switch (screen) {
    case "notes":
      break;
    case "replies":
      await click("Replies");
      await expect(page.getByText("We made it up just before sunrise.")).toBeVisible();
      break;
    case "media":
      await click("Media");
      await expect(page.locator(".media-item img")).toBeVisible();
      break;
    case "zaps-received":
    case "zaps-sent":
      await click("Zaps");
      await expect(page.getByText("21 sats")).toBeVisible();
      if (screen === "zaps-sent") {
        await click("Sent");
        await expect(page.getByText("42 sats")).toBeVisible();
      }
      break;
    case "edit":
      await click("Edit profile");
      await expect(page.getByLabel("Display name")).toHaveValue("macro88");
      break;
    case "relays":
      await click("Manage relays");
      await expect(page.getByLabel("Relay role").first()).toBeVisible();
      break;
    case "share":
      await click("Share profile");
      await expect(page.getByLabel("Public key", { exact: true })).toHaveValue(/^npub1/);
      break;
    case "visitor":
      await page.evaluate(() =>
        postMessage({ type: "profile-demo-open", profile: "visitor" }, "*"),
      );
      await expect(page.getByText("A quiet stretch of coast.")).toBeVisible();
      break;
  }
  await page.mouse.move(0, 0);
  await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
}

for (const [width, height] of sizes) {
  for (const look of ["dark", "light", "themed"]) {
    for (const screen of screens) {
      const name = `${screen}-${look}-${width}x${height}`;
      test(name, async ({ page }, info) => {
        const baseline = process.env.FAMILY_BASELINE === "1";
        if (!baseline && info.config.updateSnapshots !== "none")
          throw new Error("Capture screenshots only on the original build with FAMILY_BASELINE=1");
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: look === "light" ? "light" : "dark" });
        // Load offscreen media too, so full-page captures include every attachment.
        await open(page, "delete window.IntersectionObserver;" + (look === "themed" ? shell : ""), photos);
        await visit(page, screen);
        if (baseline) await page.addStyleTag({ content: overlay });
        await expect(page).toHaveScreenshot(name + ".png", { fullPage: true });
      });
    }
  }
}
