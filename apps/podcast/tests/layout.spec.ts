import { test, expect } from "@playwright/test";
import { controlled, data, open } from "./support.ts";

for (const width of [900, 1280]) test("the banner stays in the detail column at " + width, async ({page}) => {
  await page.setViewportSize({width,height:width === 900 ? 600 : 800});
  const f = await open(page, controlled, null,"fixture");
  const main = f.locator("[data-main]");
  for (const screen of [".top", ".player"]) {
    const banner = main.locator(screen + " .banner");
    await expect(banner).toBeVisible();
    const bounds = (await banner.boundingBox())!;
    const center = (await main.boundingBox())!;
    expect(bounds.x).toBeGreaterThan(0);
    expect(Math.abs(center.x - bounds.x)).toBeLessThan(2);
    expect(Math.abs(center.width - bounds.width)).toBeLessThan(2);
    if (width > 901) await expect(f.locator(".asideQueue")).toBeVisible();
    if (screen === ".top") await main.getByRole("button",{name:"Play episode"}).click();
  }
});

test("short heights collapse the banner first and then the portrait", async ({page}) => {
  const f = await open(page, controlled, null,"fixture");
  await f.getByRole("button",{name:"Play episode"}).click();
  await page.setViewportSize({width:390,height:500});
  await expect(f.locator(".player .banner")).toBeHidden();
  await expect(f.locator(".player .portrait")).toBeVisible();
  await page.setViewportSize({width:390,height:380});
  await expect(f.locator(".player .portrait")).toBeHidden();
  await expect(f.getByRole("button",{name:"Pause",exact:true})).toBeInViewport();
});

import bundle from "../src/starters/fixture.json" with {type:"json"};
if (process.env.PODCAST_STUDIES) {
  const sample = { ...data, events: [...data.events, ...bundle.episodes, ...bundle.shows] };
  for (const colorScheme of ["light","dark"] as const) for (const width of [390,1280]) for (const scale of [100,200]) {
    test("review " + [colorScheme,width,scale].join(" "), async ({page}) => {
      await page.setViewportSize({width,height:width === 390 ? 844 : 800});
      await page.emulateMedia({colorScheme,reducedMotion:"reduce"});
      const f = await open(page, controlled + 'document.documentElement.style.fontSize="' + scale + '%";', null, "fixture", sample);
      const main = f.locator("[data-main]");
      const click = (name:string) => f.getByRole("button",{name,exact:true}).click();
      async function shot(name:string) {
        await page.evaluate(() => document.fonts.ready);
        await main.evaluate(el => { el.scrollTop = 0; });
        await page.screenshot({path:process.env.PODCAST_STUDIES + "/" + [name,colorScheme,width,scale].join("-") + ".png"});
        expect.soft(await main.evaluate(el => el.scrollWidth - el.clientWidth),name).toBeLessThanOrEqual(1);
      }
      await expect(main.locator(".banner img")).toBeVisible();
      await shot("start");
      await click("About the show");
      await expect(main.locator(".byline")).toBeVisible();
      await shot("show");
      await click("Play newest");
      await f.locator("body").evaluate(() => window.tick(9));
      await expect(main.locator(".chapter-line")).toContainText("Between two shores");
      await shot("player");
      await click("Home");
      await expect(main.locator(".context")).toContainText("Continue");
      await click("Shared");
      await shot("return");
      await click("Explore");
      await main.getByRole("button",{name:"Open What clay remembers"}).click();
      await click("Add last");
      await click("Home");
      await main.getByRole("button",{name:"Play A city tuned by ear"}).click();
      await click("Open queue");
      await expect(main.locator(".return")).toBeVisible();
      await shot("queue");
    });
  }
}
