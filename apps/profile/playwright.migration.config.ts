import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/migration",
  workers: 1,
  use: { browserName: "chromium", locale: "en-US", timezoneId: "UTC" },
  snapshotPathTemplate: ".family-move/{arg}{ext}",
  updateSnapshots: "none",
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.001,
      threshold: 0.2,
      animations: "disabled",
      caret: "hide",
    },
  },
});
