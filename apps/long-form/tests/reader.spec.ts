import { accentFills } from "@napplets/family-kit/testing";
import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const artifact = pathToFileURL(resolve("dist/index.html")).href;
const author = "ab".repeat(32);
const articleId = "12".repeat(32);
const text = Array.from(
  { length: 16 },
  (_, i) =>
    `Paragraph ${i + 1}. ` +
    "The waves moved slowly along the shore. ".repeat(4),
).join("\n\n");
const article = {
  kind: 30023,
  pubkey: author,
  id: articleId,
  created_at: 4,
  tags: [
    ["d", "headland"],
    ["title", "Where the headland ends"],
  ],
  content: text,
};
const person = {
  kind: 0,
  pubkey: author,
  id: "34".repeat(32),
  created_at: 1,
  tags: [],
  content: JSON.stringify({ display_name: "Mira Vale" }),
};

test("opens the author and restores the same paragraph and inset after remount", async ({
  page,
}) => {
  let saved: string | null = null;
  let delivery: unknown;
  let savedAtDispatch: string | null = null;
  await page.exposeFunction("getPosition", () => saved);
  let finishSave!: () => void;
  const pending = new Promise<void>(resolve => { finishSave = resolve; });
  await page.exposeFunction("setPosition", async (_key: string, value: string) => {
    await pending;
    saved = value;
  });
  await page.exposeFunction("dispatch", (uri: string, options: unknown) => {
    savedAtDispatch = saved;
    delivery = { uri, options };
    return { ok: true };
  });
  await page.addInitScript(
    ({ article, person }) => {
      const host = window as any;
      host.napplet = {
        storage: {
          instance: {
            getItem: host.getPosition,
            setItem: host.setPosition,
            removeItem: async () => {},
          },
        },
        outbox: {
          query: async ([f]: any[]) => ({
            events: [{ event: f.kinds.includes(30023) ? article : person }],
          }),
        },
        intent: { invoke: host.dispatch },
      };
    },
    { article, person },
  );
  await page.goto(artifact);
  const byline = page.getByRole("button", { name: /By Mira Vale/ });
  await expect(byline).toBeVisible();
  const paragraph = page.getByText(/^Paragraph 7\./);
  await paragraph.evaluate((node) =>
    window.scrollBy(0, node.getBoundingClientRect().top - 65),
  );
  const before = (await paragraph.boundingBox())!.y;
  await byline.click();
  // Opening the profile can immediately unmount the reader.
  await byline.click();
  expect(delivery).toBeUndefined();
  finishSave();
  await expect
    .poll(() => delivery)
    .toEqual({
      uri: "napplet:profile/open",
      options: { payload: { pubkey: author }, behavior: { focus: true } },
    });
  expect(JSON.parse(savedAtDispatch!)).toMatchObject({
    id: articleId,
    author,
    slug: "headland",
  });
  await page.reload();
  await expect(byline).toBeVisible();
  await expect
    .poll(async () => Math.abs((await paragraph.boundingBox())!.y - before))
    .toBeLessThan(2);
});

test("a declined handoff preserves the current reading position even when storage fails", async ({
  page,
}) => {
  await page.addInitScript(
    ({ article, person }) => {
      (window as any).napplet = {
        outbox: {
          query: async ([f]: any[]) => ({
            events: [{ event: f.kinds.includes(30023) ? article : person }],
          }),
        },
        storage: { instance: {
          getItem: async () => null,
          setItem: async () => { throw Error("Storage denied"); },
        } },
        intent: { invoke: async () => ({ ok: false, error: "no-handler" }) },
      };
    },
    { article, person },
  );
  await page.goto(artifact);
  const paragraph = page.getByText(/^Paragraph 5\./);
  await paragraph.evaluate((node) =>
    window.scrollBy(0, node.getBoundingClientRect().top - 70),
  );
  const before = (await paragraph.boundingBox())!.y;
  await page.getByRole("button", { name: /By Mira Vale/ }).click();
  await expect(page.getByRole("status")).toHaveText(
    "No profile viewer available.",
  );
  expect(Math.abs((await paragraph.boundingBox())!.y - before)).toBeLessThan(2);
});

test("the list keeps the latest article for each author and identifier", async ({
  page,
}) => {
  await page.addInitScript(
    ({ article, person }) => {
      const old = {
        ...article,
        id: "56".repeat(32),
        created_at: 2,
        tags: [
          ["d", "headland"],
          ["title", "Old title"],
        ],
      };
      const other = {
        ...article,
        id: "78".repeat(32),
        pubkey: "ef".repeat(32),
        tags: [
          ["d", "headland"],
          ["title", "Other article"],
        ],
      };
      (window as any).napplet = {
        outbox: {
          query: async ([f]: any[]) => ({
            events: (f.kinds.includes(30023)
              ? [old, other, article]
              : [person]
            ).map((event) => ({ event })),
          }),
        },
      };
    },
    { article, person },
  );
  await page.goto(artifact);
  await expect(page.getByText("Old title")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Other article" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Where the headland ends" }).click();
  await expect(page.getByText("Mira Vale")).toBeVisible();
  await expect(page.getByRole("button", { name: /By Mira/ })).toHaveCount(0);
});

for (const colorScheme of ["dark", "light"] as const) {
  test("list and reader fit at large text in " + colorScheme, async ({page, browserName}) => {
    await page.emulateMedia({colorScheme});
    await page.addInitScript(({article,person}) => {
      const other = { ...article, id:"78".repeat(32), tags:[["d","other"],["title","Other article"]] };
      (window as any).napplet = {
        outbox:{ query: async ([filter]: any[]) => ({
          events: (filter.kinds.includes(30023) ? [article,other] : [person]).map(event => ({event})),
        })},
        intent:{ invoke: async () => ({ok:true}) },
      };
    },{article,person});
    await page.goto(artifact);
    await expect(page.locator("h1")).toHaveText("Articles");
    await expect(page.locator("h1")).not.toHaveCSS("font-family", /Georgia/);
    expect(await page.evaluate(accentFills)).toHaveLength(0);
    await page.getByText("Where the headland ends").click();
    await expect(page.getByRole("button",{name:/By Mira Vale/})).toBeVisible();
    await expect(page.locator("h1")).toHaveCSS("font-family", /Georgia/);
    expect(await page.evaluate(accentFills)).toHaveLength(0);
    if (process.env.READER_SHOTS && browserName === "chromium")
      await page.screenshot({path:process.env.READER_SHOTS + "/reader-" + colorScheme + ".png"});
    await page.addStyleTag({content:":root {font-size:200%}"});
    for (const width of [320,900]) {
      await page.setViewportSize({width,height:560});
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.locator(".back").click();
    await expect(page.locator(".entry").first()).toBeVisible();
    await page.setViewportSize({width:320,height:560});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}
