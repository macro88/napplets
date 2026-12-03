import "./style.css";
import { npubEncode } from "nostr-tools/nip19";
import { encode } from "uqr";
import { activity } from "./activity.ts";
import { action, button, el, failure, icon, MediaView } from "./dom.ts";
import { edit } from "./editors.ts";
import { host, query } from "./host.ts";
import { keyPattern, latest, metadata, safeUrl, value } from "./model.ts";
import type { Theme } from "@napplet/sdk";

const root = document.querySelector<HTMLElement>("#app")!;
const convention = "napplet:profile/open";
let active = "",
  requested = "",
  generation = 0;
let cleanup: (() => void) | undefined;
function startView() {
  root.classList.remove("profile");
  generation++;
  cleanup?.();
  cleanup = undefined;
  window.scrollTo(0, 0);
  return generation;
}
function visit(pubkey: string) {
  if (keyPattern.test(pubkey)) {
    requested = pubkey;
    void profile();
  }
}
async function profile(notice = "") {
  const id = startView(),
    author = requested || active;
  if (!keyPattern.test(author)) {
    root.replaceChildren(
      el(
        "p",
        "empty",
        "Choose an identity in your shell or open someone’s profile.",
      ),
    );
    return;
  }
  root.replaceChildren(el("p", "empty", "Loading profile…"));
  try {
    const result = await query({ kinds: [0], authors: [author], limit: 1 });
    const meta = metadata(latest(result.events));
    if (id !== generation) return;
    const npub = npubEncode(author),
      name =
        value(meta, "display_name") ||
        value(meta, "name") ||
        npub.slice(0, 16) + "…";
    const picture = value(meta, "picture"),
      banner = value(meta, "banner");
    const media = new MediaView();
    const hero = el("div", "banner"),
      details = el("section", "identity"),
      row = el("div", "portrait-row");
    const portrait = el("div", "portrait", name.slice(0, 1).toUpperCase());
    const share = button("", "icon-button", () => shareView(npub));
    share.setAttribute("aria-label", "Share profile");
    share.append(icon("share"));
    row.append(portrait, share);
    details.append(row, el("h1", "", name));
    const handle =
      value(meta, "nip05") ||
      (value(meta, "name")
        ? "@" + value(meta, "name")
        : npub.slice(0, 18) + "…");
    details.append(el("p", "handle", handle));
    if (value(meta, "about"))
      details.append(el("p", "bio", value(meta, "about")));
    const web = safeUrl(value(meta, "website"));
    const message = el(
      "p",
      "message",
      notice || (result.partial ? "Relay results are incomplete." : ""),
    );
    message.setAttribute("role", "status");
    if (web) {
      const label = web.replace(/^https?:\/\//, "").replace(/\/$/, "");
      const link = host()?.link
        ? button(label, "website", async () => {
            try {
              const result = await host()!.link!.open(web);
              if (result.status !== "opened")
                message.textContent =
                  "The shell declined to open this website.";
            } catch {
              message.textContent = "The website could not be opened.";
            }
          })
        : el("span", "website", label);
      link.prepend(icon("link"));
      details.append(link);
    }
    const actions = profileActions(author, id, message);
    const stream = el("div", "activity");
    details.append(actions, message);
    root.classList.add("profile");
    root.replaceChildren(hero, details, stream);
    media.attach(hero, banner, "image", "Profile banner");
    media.attach(portrait, picture, "image", "Profile avatar");
    const stopFeed = activity(stream, author, name, picture, visit);
    cleanup = () => {
      media.clear();
      stopFeed();
    };
  } catch (e) {
    if (id === generation)
      root.replaceChildren(
        el("p", "empty", failure(e)),
        button("Retry", "secondary", () => void profile()),
      );
  }
}
function profileActions(author: string, id: number, message: HTMLElement) {
  const actions = el("div", "actions");
  if (author === active) {
    const editor = (kind: 0 | 10002) => {
      const version = startView();
      void edit(
        root,
        author,
        kind,
        () => generation === version && active === author,
        (n) => void profile(n),
      );
    };
    actions.append(
      action("Edit profile", "primary", "edit", () => editor(0)),
      action("Manage relays", "secondary", "relays", () => editor(10002)),
    );
  } else if (
    active &&
    host()?.common?.follow &&
    host()?.common?.unfollow &&
    host()?.identity?.getFollows
  ) {
    const follow = button("Follow", "primary", async () => {
      follow.disabled = true;
      try {
        const api = host()!;
        if (
          (await api.identity!.getPublicKey()) !== active ||
          id !== generation
        )
          return;
        const follows = follow.dataset.followed === "true";
        const result = await (follows
          ? api.common!.unfollow(author)
          : api.common!.follow(author));
        if (!result.ok)
          throw Error(result.error || "The shell declined this change.");
        setFollow(!follows);
      } catch (e) {
        message.textContent = failure(e);
      } finally {
        follow.disabled = false;
      }
    });
    function setFollow(follows: boolean) {
      follow.textContent = follows ? "Unfollow" : "Follow";
      follow.dataset.followed = String(follows);
    }
    follow.disabled = true;
    actions.append(follow);
    void host()!
      .identity!.getFollows()
      .then((list) => {
        setFollow(list.includes(author));
        follow.disabled = false;
      })
      .catch(() => {
        follow.remove();
        message.textContent = "Follow status is unavailable.";
      });
  }
  return actions;
}
function shareView(npub: string) {
  startView();
  const view = el("section", "editor share");
  const heading = el("h1", "", "Share profile");
  heading.tabIndex = -1;
  view.append(
    action("Profile", "quiet", "back", () => void profile()),
    heading,
  );
  const qr = el("div", "qr");
  const matrix = encode("nostr:" + npub, { border: 4 });
  const canvas = el("canvas");
  canvas.width = canvas.height = matrix.size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, matrix.size, matrix.size);
  ctx.fillStyle = "#000";
  matrix.data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) ctx.fillRect(x, y, 1, 1);
    }),
  );
  qr.append(canvas);
  qr.setAttribute("aria-label", "QR code for this public profile");
  qr.setAttribute("role", "img");
  const label = el("label", "", "Public key");
  label.htmlFor = "npub";
  const key = el("input");
  key.readOnly = true;
  key.id = "npub";
  key.value = npub;
  const feedback = el("p", "message");
  feedback.setAttribute("role", "status");
  view.append(
    qr,
    label,
    key,
    button("Copy public key", "primary", async () => {
      try {
        await navigator.clipboard.writeText(npub);
        feedback.textContent = "Public key copied.";
      } catch {
        key.focus();
        key.select();
        feedback.textContent =
          "Public key selected. Use your device’s copy command.";
      }
    }),
    feedback,
  );
  root.replaceChildren(view);
  heading.focus();
}
function applyTheme(t: Theme) {
  const primary = t.colors?.primary;
  if (/^#[0-9a-f]{6}$/i.test(primary)) {
    const linear = [1, 3, 5].map((i) => {
      const c = parseInt(primary.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const luminance =
      linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
    document.documentElement.style.setProperty(
      "--on-accent",
      luminance > 0.179 ? "#000" : "#fff",
    );
  }
  for (const [key, token] of [
    ["background", "bg"],
    ["text", "ink"],
    ["primary", "accent"],
  ] as const) {
    const color = t.colors?.[key];
    if (color && CSS.supports("color", color))
      document.documentElement.style.setProperty("--" + token, color);
  }
}
async function boot() {
  const api = host();
  if (!api?.identity || !api.outbox)
    throw Error("Open Profile in a shell with identity and outbox access.");
  let identityChange = 0,
    started = false;
  function delivery(payload: unknown) {
    if (
      payload &&
      typeof payload === "object" &&
      "pubkey" in payload &&
      typeof payload.pubkey === "string" &&
      keyPattern.test(payload.pubkey)
    ) {
      requested = payload.pubkey;
      if (started) void profile();
    }
  }
  api.intent?.onDelivery?.((e) => {
    if (e.convention === convention) delivery(e.payload);
  });
  api.inc?.on?.(convention, (e) => delivery(e.payload));
  api.identity.onChanged?.((key) => {
    identityChange++;
    active = keyPattern.test(key) ? key : "";
    requested = "";
    if (started) void profile();
  });
  if (api.theme) {
    void api.theme
      .get()
      .then(applyTheme)
      .catch(() => {});
    api.theme.onChanged?.(applyTheme);
  }
  const initial = await api.identity.getPublicKey().catch(() => "");
  if (!identityChange) active = keyPattern.test(initial) ? initial : "";
  started = true;
  void profile();
}
void boot().catch((e) => root.replaceChildren(el("p", "empty", failure(e))));
