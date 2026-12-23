import { expect, test } from "@playwright/test";
import { accentFills, contrastOf } from "../src/testing.ts";
import { appearances } from "../src/palette.ts";

const url = new URL("../sample.html", import.meta.url).href;
for (const width of [320, 900]) {
  test(`every part fits at ${width}px with 200% text in both appearances`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    await page.addStyleTag({ content: ":root { font-size: 200% }" });
    await expect(page.locator("body")).toHaveCSS("font-size", "32px");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const [look, palette] of Object.entries(appearances)) {
      const scope = ".appearance-" + look;
      const section = page.locator(scope);
      expect(await page.evaluate(accentFills, scope)).toEqual(["Follow"]);
      expect(await section.evaluate(accentFills)).toEqual(["Follow"]);
      const metrics = await section.evaluate(root => {
        const style = getComputedStyle(root);
        const button = root.querySelector(".row-title")!.getBoundingClientRect();
        const field = getComputedStyle(root.querySelector("input")!);
        const labels = root.querySelectorAll("button, .meta, strong, .screen-title, h1");
        return {
          overflow: Array.from(labels).filter(el => el.scrollWidth > el.clientWidth + 1 && el.clientWidth).map(el => el.textContent),
          accent: style.getPropertyValue("--accent").trim(),
          border: field.borderTopColor, surface: field.backgroundColor,
          width: button.width, height: button.height,
        };
      });
      expect(metrics.overflow).toEqual([]);
      expect(metrics.accent).toBe(palette.accent);
      expect(contrastOf(metrics.border, metrics.surface)).toBeGreaterThanOrEqual(3);
      expect(Math.min(metrics.width, metrics.height)).toBeGreaterThanOrEqual(48);
    }
  });
}

test("the probe catches extra visible primary actions and leaves the DOM intact", async ({ page }) => {
  await page.goto(url);
  const section = page.locator(".appearance-light");
  await section.locator(".secondary").evaluate(el => el.className = "primary");
  const html = await section.innerHTML();
  expect(await section.evaluate(accentFills)).toEqual(["Follow", "Play newest"]);
  expect(await section.innerHTML()).toBe(html);
  await section.locator(".primary").first().evaluate(el => el.hidden = true);
  await page.addStyleTag({ content: "[hidden] { display: none !important }" });
  expect(await section.evaluate(accentFills)).toEqual(["Play newest"]);
});

test("the shell can request the opposite appearance to the device", async ({ page }) => {
  await page.goto(url);
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode === "dark" ? "light" : "dark" });
    const tokens = await page.locator("html").evaluate((root, mode) => {
      root.className = "appearance-" + mode;
      const style = getComputedStyle(root);
      return Object.fromEntries(["bg", "ink", "accent", "on-accent"].map(name =>
        [name, style.getPropertyValue("--" + name).trim()]));
    }, mode);
    expect(tokens).toEqual(appearances[mode]);
    const positive = await page.locator("html").evaluate(root =>
      getComputedStyle(root).getPropertyValue("--positive").trim());
    expect(positive).toBe(mode === "dark" ? "#8fdea0" : "#287849");
  }
});
