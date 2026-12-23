import { test, expect } from "@playwright/test";
import { accentFills } from "@napplets/family-kit/testing";
import { controlled, open } from "./support.ts";

for (const scheme of ["dark", "light"] as const) {
  test(`one primary action in every view, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const frame = await open(page, controlled);
    const check = async (name: string, exactlyOne = false) => {
      const fills = await frame.locator("body").evaluate(accentFills);
      expect(fills.length, name + ": " + fills.join(", ")).toBeLessThanOrEqual(1);
      if (exactlyOne) expect(fills, name).toHaveLength(1);
      if (process.env.FAMILY_SHOTS)
        await page.screenshot({ path: process.env.FAMILY_SHOTS + "/" + name + "-" + scheme + ".png" });
    };
    const click = (action: string) =>
      frame.locator('button[data-action="' + action + '"]:visible').first().click();
    await expect(frame.getByRole("button", { name: /The harbour after dark/ }).first()).toBeVisible();
    await check("home");
    await click("feed");
    await check("feed");
    await click("back");
    await click("show-search");
    await check("search");
    await frame.getByRole("button", { name: "Home", exact: true }).click();
    await click("detail");
    await check("episode");
    await click("play");
    await expect(frame.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await check("player", true);
    await click("controls");
    await check("controls");
    await click("back");
    await click("share");
    await check("share", true);
    await click("cancel-share");
    await frame.getByRole("button", { name: "Open queue", exact: true }).first().click();
    await check("queue");
    await expect(frame.locator("[data-main] h1")).not.toHaveCSS("font-family", /Georgia/);
    await frame.getByRole("button", { name: "Library", exact: true }).click();
    await check("library");
  });
}
