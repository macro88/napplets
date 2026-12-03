import type { NostrEvent } from "@napplet/sdk";
import { npubEncode } from "nostr-tools/nip19";
import { verifyEvent } from "nostr-tools/pure";
import { button, el, failure, MediaView } from "./dom.ts";
import { host, query, record } from "./host.ts";
import { isReply, mediaItems, metadata, value } from "./model.ts";
import { serviceAddress, zapDetails } from "./zaps.ts";

const tabs = ["Notes", "Replies", "Media", "Zaps"] as const;
export function activity(
  root: HTMLElement,
  author: string,
  name: string,
  picture: string,
  visit: (key: string) => void,
) {
  let selected: (typeof tabs)[number] = "Notes",
    sent = false,
    sequence = 0,
    media = new MediaView();
  const nav = el("nav", "tabs");
  nav.setAttribute("aria-label", "Profile activity");
  const panel = el("section", "feed");
  root.append(nav, panel);
  let notes: Awaited<ReturnType<typeof query>> | undefined;
  const providers = new Map<
    string,
    Promise<{ key: string; endpoint: string }>
  >();
  async function provider(recipient: string) {
    const profile = await record(recipient, 0);
    if (!profile || !verifyEvent(profile)) throw Error();
    const meta = metadata(profile);
    const endpoint = serviceAddress(value(meta, "lud16"), value(meta, "lud06"));
    const api = host()?.resource;
    if (!endpoint || !api) throw Error();
    const blob = await api.bytes(endpoint);
    if (blob.size > 65536) throw Error();
    const info = JSON.parse(await blob.text());
    if (info.allowsNostr !== true || typeof info.nostrPubkey !== "string")
      throw Error();
    return { key: info.nostrPubkey, endpoint };
  }
  async function showZaps(content: HTMLElement, id: number, sent: boolean) {
    const direction = sent ? { "#P": [author] } : { "#p": [author] };
    const { events, partial } = await query({
      kinds: [9735],
      ...direction,
      limit: 60,
    });
    let unconfirmed = false;
    const valid = await Promise.all(
      events.map(async (receipt) => {
        const zap = zapDetails(receipt, author, sent);
        if (!zap) return;
        try {
          let p = providers.get(zap.recipient);
          if (!p) {
            p = provider(zap.recipient);
            providers.set(zap.recipient, p);
          }
          const trusted = await p;
          if (
            trusted.key === receipt.pubkey &&
            (!zap.endpoint || zap.endpoint === trusted.endpoint)
          )
            return { zap, receipt };
        } catch {
          providers.delete(zap.recipient);
          unconfirmed = true;
        }
      }),
    );
    if (sequence !== id) return;
    content.replaceChildren();
    for (const row of valid
      .filter((r) => !!r)
      .sort((a, b) => b.receipt.created_at - a.receipt.created_at)) {
      const who = sent ? row.zap.recipient : row.zap.sender;
      const entry = el("article", "zap");
      entry.append(
        el("strong", "", row.zap.sats.toLocaleString() + " sats"),
        button(
          (sent ? "To " : "From ") + npubEncode(who).slice(0, 18) + "…",
          "quiet",
          () => visit(who),
        ),
        el("p", "", row.zap.comment),
      );
      content.append(entry);
    }
    if (unconfirmed)
      content.append(
        el("p", "empty", "Some receipt providers could not be verified."),
      );
    if (partial)
      content.append(el("p", "empty", "Relay results are incomplete."));
    if (!content.childElementCount)
      content.append(
        el(
          "p",
          "empty",
          sent
            ? "No public sent zaps found."
            : "No public received zaps found.",
        ),
      );
    content.append(
      el(
        "p",
        "scope",
        sent
          ? "Sent discovery depends on public sender tags and relay coverage."
          : "Public receipts verified against the recipient’s Lightning provider.",
      ),
    );
  }
  function reset() {
    sequence++;
    media.clear();
    media = new MediaView();
  }
  async function show(tab = selected) {
    reset();
    const id = sequence;
    selected = tab;
    for (const b of nav.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.textContent === tab));
    const content = el("div");
    panel.replaceChildren();
    if (tab === "Zaps") {
      const group = el("div", "segments");
      group.setAttribute("aria-label", "Zap direction");
      for (const [label, direction] of [
        ["Received", false],
        ["Sent", true],
      ] as const) {
        const b = button(label, "", () => {
          sent = direction;
          void show();
        });
        b.setAttribute("aria-pressed", String(sent === direction));
        group.append(b);
      }
      panel.append(group);
    }
    panel.append(content);
    content.append(el("p", "empty", "Loading activity…"));
    try {
      if (tab === "Zaps") {
        await showZaps(content, id, sent);
        return;
      }
      const result =
        notes ??
        (await query({ authors: [author], kinds: [1, 20, 21, 22], limit: 80 }));
      if (sequence !== id) return;
      if (!result.partial) notes = result;
      const rows = [
        ...new Map(result.events.map((e) => [e.id, e])).values(),
      ].sort((a, b) => b.created_at - a.created_at);
      content.replaceChildren();
      for (const event of rows) {
        if (tab === "Media") {
          for (const item of mediaItems(event)) {
            const box = el("div", "media-item", "Media unavailable");
            content.append(box);
            media.attach(box, item.url, item.type, "Media from " + name);
          }
        } else if (event.kind === 1 && isReply(event) === (tab === "Replies"))
          content.append(note(event));
      }
      if (tab === "Media") content.classList.add("media-grid");
      if (!content.childElementCount && !result.partial)
        content.append(
          el("p", "empty", "No recent " + tab.toLowerCase() + " found."),
        );
      if (result.partial)
        content.append(el("p", "empty", "Relay results are incomplete."));
    } catch (e) {
      if (sequence === id)
        content.replaceChildren(
          el("p", "empty", failure(e)),
          button("Retry", "secondary", () => void show()),
        );
    }
  }
  function note(event: NostrEvent) {
    const card = el("article", "note"),
      head = el("header", "note-head"),
      avatar = el("span", "mini-avatar", name.slice(0, 1));
    const date = new Date(event.created_at * 1000);
    const when = el(
      "time",
      "",
      date.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    );
    when.dateTime = date.toISOString();
    head.append(avatar, el("strong", "", name), when);
    card.append(head);
    const items = mediaItems(event);
    const body = event.content
      .split(/\s+/)
      .filter((t) => !items.some((i) => i.url === t)).length
      ? event.content
          .split(/(\s+)/)
          .filter((t) => !items.some((i) => i.url === t))
          .join("")
          .trim()
      : "";
    if (body) card.append(el("p", "note-text", body));
    const boxes = items.slice(0, 4).map((item) => {
      const box = el("div", "attachment", "Media unavailable");
      card.append(box);
      return { box, item };
    });
    queueMicrotask(() => {
      if (!card.isConnected) return;
      media.attach(avatar, picture, "image", "");
      for (const { box, item } of boxes)
        media.attach(box, item.url, item.type, "Attachment from " + name);
    });
    return card;
  }
  for (const tab of tabs)
    nav.append(
      button(tab, "", () => {
        if (selected !== "Zaps") sent = false;
        void show(tab);
      }),
    );
  void show();
  return reset;
}
