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
  await page.getByRole("link", { name: "Try Discovery", exact: true }).click();
  const frame = page.frameLocator("iframe");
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
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert(await selected("Desktop"));
  await chooseView("Mobile");
  await shot("mobile");
  await page.getByRole("link", { name: "Try Discovery", exact: true }).click();
  await frame
    .getByRole("button", { name: "Details for Pocket Almanac" })
    .click();
  await frame
    .getByRole("heading", { name: "Pocket Almanac", exact: true })
    .waitFor();
  await shot("mobile-player");
  console.log("Desktop and mobile catalog-to-detail flows passed.");
} finally {
  await browser?.close();
  server.close();
}
