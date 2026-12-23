import { expect, test } from "@playwright/test";
import { accentFills } from "@napplets/family-kit/testing";

test("one accent fill", async ({ page }) => {
  await page.setContent('<button style="background: var(--accent)">Open</button>');
  await page.addStyleTag({ content: ":root { --accent: orange; }" });
  expect(await page.evaluate(accentFills)).toEqual(["Open"]);
});
