import { expect, test, type Page } from "@playwright/test";
import { accentFills, contrastOf } from "@napplets/family-kit/testing";
import { open } from "./support.ts";

const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

test("one accent fill per profile, filter and editor", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "macro88" })).toBeVisible();
  expect(await page.evaluate(accentFills)).toEqual(["Edit profile"]);
  for (const tab of ["Replies", "Media", "Zaps", "Sent"]) {
    await click(page, tab);
    expect(await page.evaluate(accentFills)).toEqual(["Edit profile"]);
  }
  for (const [screen, action] of [
    ["Edit profile", "Save profile"],
    ["Manage relays", "Review changes"],
    ["Share profile", "Copy public key"],
  ] as const) {
    await click(page, screen);
    await expect(page.getByRole("button", { name: action })).toBeVisible();
    expect(await page.evaluate(accentFills)).toEqual([action]);
    await click(page, "Profile");
  }
  await page.evaluate(() =>
    postMessage({ type: "profile-demo-open", profile: "visitor" }, "*"),
  );
  await expect(page.getByRole("button", { name: "Follow" })).toBeEnabled();
  expect(await page.evaluate(accentFills)).toEqual(["Follow"]);
});

test("only the person's name has a serif heading", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "macro88" })).toHaveCSS(
    "font-family", /Georgia/,
  );
  for (const name of ["Edit profile", "Manage relays", "Share profile"]) {
    await click(page, name);
    const heading = page.getByRole("heading", { name });
    await expect(heading).toHaveCSS("font-family", /system-ui/);
    await expect(heading).toHaveCSS("font-size", "20px");
    await expect(heading).toHaveCSS("font-weight", "700");
    await click(page, "Profile");
  }
});

test("selected zap filter uses the page colour with an accent label", async ({
  page,
}) => {
  await open(page);
  await click(page, "Zaps");
  for (const name of ["Received", "Sent"]) {
    await click(page, name);
    const selected = page.getByRole("button", { name, pressed: true });
    const expected = await page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).backgroundColor,
      accent: getComputedStyle(document.querySelector(".primary")!).backgroundColor,
    }));
    await expect(selected).toHaveCSS("background-color", expected.bg);
    await expect(selected).toHaveCSS("color", expected.accent);
    await expect(selected).toHaveCSS("font-weight", "650");
  }
});

for (const colorScheme of ["dark", "light"] as const) {
  test(`field borders contrast with the ${colorScheme} page and input`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    await click(page, "Edit profile");
    const colors = await page.getByLabel("Display name").evaluate(input => ({
      line: getComputedStyle(input).borderTopColor,
      surface: getComputedStyle(input).backgroundColor,
      bg: getComputedStyle(document.documentElement).backgroundColor,
    }));
    expect(contrastOf(colors.line, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastOf(colors.line, colors.bg)).toBeGreaterThanOrEqual(3);
    expect(contrastOf(colors.line, colors.bg)).toBeCloseTo(
      colorScheme === "dark" ? 6.05 : 3.82, 2,
    );
  });
}

for (const [primary, foreground] of [
  ["oklch(70% 0.15 60)", "#000000"],
  ["rgb(30, 40, 50)", "#ffffff"],
  ["url(x)", "#121c18"],
]) {
  test(`shell accent ${primary} resolves to a safe colour pair`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await open(page, `napplet.theme = {
      get: async () => ({ colors: { primary: "${primary}" } }),
      onChanged() {}
    };`);
    await expect(page.getByRole("heading", { name: "macro88" })).toBeVisible();
    const pair = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return ["--accent", "--on-accent"].map(t => style.getPropertyValue(t).trim());
    });
    expect(pair).toEqual([primary === "url(x)" ? "#f5a04b" : primary, foreground]);
  });
}

test("a live theme change recalculates field borders without reopening", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, `napplet.theme = {
    get: async () => ({ colors: {} }),
    onChanged(fn) { window.changeTheme = fn; return { close() {} }; }
  };`);
  await click(page, "Edit profile");
  const colors = await page.getByLabel("Display name").evaluate(input => {
    const border = () => getComputedStyle(input).borderTopColor;
    const before = border();
    window.changeTheme({
      colors: { background: "#ffffff", text: "#17202a", primary: "#aa4708" },
    });
    const after = border();
    const probe = document.createElement("span");
    probe.style.color = "color-mix(in srgb, #17202a 60%, #ffffff)";
    document.body.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return { before, after, expected };
  });
  expect(colors.after).not.toBe(colors.before);
  expect(colors.after).toBe(colors.expected);
});

test("website and Zaps targets extend to 48px without covering adjacent actions", async ({ page }) => {
  await open(page, 'napplet.link = { open: async () => ({ status: "opened" }) };');
  await click(page, "Zaps");
  for (const width of [320, 390, 900]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ["github.com/macro88", "Received", "Sent"]) {
      const button = page.getByRole("button", { name, exact: true });
      await button.scrollIntoViewIfNeeded();
      const targets = await button.evaluate(control => {
        const bounds = control.getBoundingClientRect();
        const x = bounds.left + bounds.width / 2;
        const center = bounds.top + bounds.height / 2;
        return [-23, 23].map(offset =>
          document.elementFromPoint(x, center + offset)?.closest("button") === control,
        );
      });
      expect(targets, name).toEqual([true, true]);
    }
    for (const name of ["Edit profile", "Manage relays", "Zaps"]) {
      const button = page.getByRole("button", { name, exact: true });
      await button.scrollIntoViewIfNeeded();
      expect(await button.evaluate(control => {
        const rect = control.getBoundingClientRect();
        return [rect.top + 1, rect.bottom - 1].every(y =>
          document.elementFromPoint(rect.left + rect.width / 2, y)?.closest("button") === control,
        );
      }), name).toBe(true);
    }
  }
});

test("a newer partial shell theme takes precedence over the device and initial read", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, `
    napplet.theme = {
      get: async () => ({colors:{background:"#ffffff", text:"#000000", primary:"#aa4708"}}),
      onChanged(fn) {
        fn({colors:{background:"#ffffff", text:"#151515", primary:"#aa4708"}});
        fn({colors:{background:"#101010"}});
      }
    };`);
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(16, 16, 16)");
  await expect(page.locator("html")).toHaveCSS("color", "rgb(247, 239, 230)");
  await expect(page.getByRole("button", { name: "Edit profile" })).toHaveCSS("background-color", "rgb(245, 160, 75)");
});
