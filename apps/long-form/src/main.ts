import type { NostrEvent, NostrFilter, Theme } from "@napplet/sdk";
import "@napplets/family-kit/family.css";
import { applyTheme } from "@napplets/family-kit/theme";
import "./style.css";

type Domains = Partial<
  Pick<
    typeof import("@napplet/sdk"),
    "outbox" | "intent" | "resource" | "storage"
  >
>;
type Host = Domains & {
  theme?: {
    get(): Promise<Theme>;
    onChanged(fn: (value: Theme) => void): unknown;
  };
};
const api = (window as Window & { napplet?: Host }).napplet;
const root = document.querySelector<HTMLElement>("#app")!;
const bookmarkKey = "reading-position";
type Bookmark = {
  id: string;
  author: string;
  slug: string;
  paragraph: number;
  inset: number;
};
const hex = /^[a-f\d]{64}$/;
let cleanup = () => {
  // The opening status has no resources to release.
};
let generation = 0;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(label: string, fn: () => void, cls = "") {
  const b = el("button", label, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function tag(e: NostrEvent, name: string) {
  return e.tags.find((t) => t[0] === name)?.[1] || "";
}
function title(e: NostrEvent) {
  return tag(e, "title") || tag(e, "d") || "Untitled article";
}
function shortKey(key: string) {
  return `${key.slice(0, 8)}…${key.slice(-4)}`;
}
function render(...nodes: HTMLElement[]) {
  cleanup();
  cleanup = () => {
    // List and error views own no object URLs.
  };
  generation++;
  root.replaceChildren(...nodes);
  window.scrollTo(0, 0);
}
async function query(filter: NostrFilter) {
  if (!api?.outbox)
    throw Error("Open Long Form in a shell with access to Nostr articles.");
  const result = await api.outbox.query([filter]);
  const events = result.events
    .map((r) => r.event)
    .filter(
      (e) =>
        hex.test(e.id) &&
        hex.test(e.pubkey) &&
        filter.kinds?.includes(e.kind) &&
        (!filter.authors || filter.authors.includes(e.pubkey)) &&
        (!filter["#d"] || filter["#d"].includes(tag(e, "d"))),
    );
  if (!events.length && (result.error || result.incomplete))
    throw Error("Could not finish loading from relays.");
  return events.sort(
    (a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id),
  );
}
function parseBookmark(raw: string | null): Bookmark | undefined {
  if (!raw) return;
  try {
    const b = JSON.parse(raw);
    if (
      b &&
      hex.test(b.id) &&
      hex.test(b.author) &&
      typeof b.slug === "string" &&
      Number.isSafeInteger(b.paragraph) &&
      b.paragraph >= 0 &&
      Number.isFinite(b.inset)
    )
      return b;
  } catch {
    /* A failed optional restore leaves the article list available. */
  }
}
async function articles(resume = false) {
  const status = el("p", "Looking for articles…");
  status.setAttribute("role", "status");
  render(status);
  const version = generation;
  try {
    const scope = api?.storage?.instance;
    const mark = resume
      ? parseBookmark(
          (await scope?.getItem(bookmarkKey).catch(() => null)) ?? null,
        )
      : undefined;
    if (mark) {
      const rows = await query({
        kinds: [30023],
        authors: [mark.author],
        "#d": [mark.slug],
        limit: 1,
      });
      if (version !== generation) return;
      if (rows[0]) {
        read(rows[0], rows[0].id === mark.id ? mark : undefined);
        return;
      }
    }
    const rows = await query({ kinds: [30023], limit: 24 });
    if (generation !== version) return;
    const latest = new Map<string, NostrEvent>();
    for (const row of rows) {
      const key = row.pubkey + ":" + tag(row, "d");
      if (!latest.has(key)) latest.set(key, row);
    }
    if (resume && latest.size === 1) {
      read([...latest.values()][0]!);
      return;
    }
    const section = el("section", "", "list");
    section.append(el("h1", "Articles", "screen-title"));
    for (const row of latest.values()) {
      section.append(button(title(row), () => read(row), "entry"));
    }
    if (!latest.size)
      section.append(el("p", "No articles found on your relays."));
    section.append(button("Refresh", () => void articles(), "quiet"));
    render(section);
  } catch (err) {
    if (generation === version)
      render(
        el(
          "p",
          err instanceof Error ? err.message : "Could not read articles.",
        ),
        button("Try again", () => void articles(resume)),
      );
  }
}
function read(event: NostrEvent, mark?: Bookmark) {
  const back = button(
    "‹ Articles",
    () => {
      void api?.storage?.instance?.removeItem(bookmarkKey).catch(() => {});
      void articles();
    },
    "back",
  );
  const sheet = el("article");
  const head = el("div", "", "opening");
  const byline = el("div", "", "byline");
  const body = el("div", "", "copy");
  const note = el("span", "", "status");
  note.setAttribute("role", "status");
  const name = el("span", shortKey(event.pubkey));
  const portrait = el("img", "", "mini-avatar");
  portrait.alt = "";
  portrait.hidden = true;
  const canVisit = !!api?.intent?.invoke;
  const author = canVisit
    ? el("button", "", "author")
    : el("span", "", "author");
  const label = el("span");
  label.append("By ", name);
  author.append(portrait, label);
  if (canVisit) {
    const arrow = el("span", "›", "arrow");
    arrow.setAttribute("aria-hidden", "true");
    author.append(arrow);
  }
  byline.append(author, note);
  const photo = el("img", "", "article-image");
  photo.alt = "";
  photo.hidden = true;
  head.append(photo, el("h1", title(event)));
  const paragraphs = event.content
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((block) => {
      const heading = /^#{1,6}\s+(.+)$/.exec(block);
      return heading ? el("h2", heading[1]) : el("p", block);
    });
  body.append(...paragraphs);
  sheet.append(head, byline, body);
  render(back, sheet);
  const version = generation;
  const blobs: string[] = [];
  cleanup = () => blobs.forEach((url) => URL.revokeObjectURL(url));
  function image(img: HTMLImageElement, url: unknown) {
    if (
      !api?.resource ||
      typeof url !== "string" ||
      !/^(https:\/\/|blossom:)/i.test(url)
    )
      return;
    img.hidden = false;
    void api.resource
      .bytes(url)
      .then((blob) => {
        if (generation !== version) return;
        if (
          ![
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
            "image/avif",
          ].includes(blob.type)
        )
          throw Error();
        const src = URL.createObjectURL(blob);
        blobs.push(src);
        img.src = src;
        img.onerror = () => {
          img.hidden = true;
        };
      })
      .catch(() => {
        img.hidden = true;
      });
  }
  image(photo, tag(event, "image"));
  void query({ kinds: [0], authors: [event.pubkey], limit: 1 })
    .then((rows) => {
      if (!rows[0] || generation !== version) return;
      const metadata = JSON.parse(rows[0].content);
      const display = [metadata.display_name, metadata.name].find(
        (value) => typeof value === "string" && value.trim(),
      );
      if (display) name.textContent = display;
      image(portrait, metadata.picture);
    })
    .catch(() => {});
  const top = () => byline.getBoundingClientRect().height;
  if (mark && paragraphs[mark.paragraph])
    requestAnimationFrame(() => {
      if (generation === version)
        window.scrollBy(
          0,
          paragraphs[mark.paragraph]!.getBoundingClientRect().top -
            top() -
            mark.inset,
        );
    });
  let opening = false;
  if (canVisit)
    author.onclick = async () => {
      if (opening) return;
      opening = true;
      const line = top();
      const index = Math.max(
        0,
        paragraphs.findIndex((p) => p.getBoundingClientRect().bottom > line),
      );
      const bookmark = {
        id: event.id,
        author: event.pubkey,
        slug: tag(event, "d"),
        paragraph: index,
        inset: (paragraphs[index]?.getBoundingClientRect().top ?? line) - line,
      };
      // The shell may unmount this reader as soon as the intent opens.
      try {
        await api?.storage?.instance?.setItem(bookmarkKey, JSON.stringify(bookmark));
      } catch {
        // Storage is optional. The live reader still holds its position.
      }
      if (generation !== version) return;
      try {
        const result = await api!.intent!.invoke("napplet:profile/open", {
          payload: { pubkey: event.pubkey },
          behavior: { focus: true },
        });
        if (!result.ok)
          note.textContent =
            result.error === "no-handler"
              ? "No profile viewer available."
              : "Profile did not open.";
      } catch {
        note.textContent = "Profile did not open.";
      } finally {
        opening = false;
      }
    };
}
let themeChanged = false;
api?.theme?.onChanged?.((theme) => {
  themeChanged = true;
  applyTheme(theme);
});
void api?.theme
  ?.get?.()
  .then((theme) => {
    if (!themeChanged) applyTheme(theme);
  })
  .catch(() => {});
void articles(true);
