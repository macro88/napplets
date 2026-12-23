import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import sample from "../../../gallery/profile-sample.json" with { type: "json" };
import { installProfileHost } from "../../../gallery/profile-host.js";

export const html = readFileSync(
  new URL("../dist/index.html", import.meta.url),
  "utf8",
);

export async function open(page: Page, setup = "", photos = {}) {
  const script =
    "(" +
    installProfileHost.toString() +
    ")(" +
    JSON.stringify({
      ...sample,
      resources: { ...sample.resources, ...photos },
    }).replaceAll("<", "\\u003c") +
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
