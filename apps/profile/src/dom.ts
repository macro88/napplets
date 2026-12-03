import { host } from "./host.ts";
import { resourceUrl } from "./model.ts";
export function el<K extends keyof HTMLElementTagNameMap>(
  name: K,
  cls = "",
  text = "",
) {
  const element = document.createElement(name);
  if (cls) element.className = cls;
  if (text) element.textContent = text;
  return element;
}
export function button(text: string, cls: string, action: () => void) {
  const b = el("button", cls, text);
  b.type = "button";
  b.onclick = action;
  return b;
}
export function icon(
  name: "share" | "link" | "edit" | "relays" | "back" | "plus",
) {
  const paths = {
    share: "M12 15V3m-4 4 4-4 4 4M7 10H4v11h16V10h-3",
    link: "m10 14 4-4m-6 2-2 2a3 3 0 0 0 4 4l3-3m-2-6 3-3a3 3 0 0 1 4 4l-2 2",
    edit: "m4 20 1-5L16 4l4 4L9 19l-5 1ZM14 6l4 4",
    relays: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
    back: "m14 5-7 7 7 7",
    plus: "M12 5v14M5 12h14",
  };
  const ns = "http://www.w3.org/2000/svg",
    svg = document.createElementNS(ns, "svg"),
    path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}
export function action(
  text: string,
  cls: string,
  glyph: Parameters<typeof icon>[0],
  click: () => void,
) {
  const b = button(text, cls, click);
  b.prepend(icon(glyph));
  return b;
}
export function failure(e: unknown) {
  return e instanceof Error
    ? e.message
    : "The shell could not complete this request.";
}

// A view owns each object URL and revokes it when replaced.
export class MediaView {
  private urls = new Map<string, Promise<Blob>>();
  private objects: string[] = [];
  private active = true;
  private scheduled = new WeakMap<Element, () => void>();
  private observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries)
              if (entry.isIntersecting) {
                this.observer?.unobserve(entry.target);
                this.scheduled.get(entry.target)?.();
              }
          },
          { rootMargin: "180px" },
        )
      : undefined;
  clear() {
    this.active = false;
    this.observer?.disconnect();
    this.objects.forEach((url) => URL.revokeObjectURL(url));
    this.urls.clear();
  }
  attach(box: HTMLElement, raw: string, type: "image" | "video", alt: string) {
    const url = resourceUrl(raw),
      api = host()?.resource;
    if (!url || !api) return;
    const load = () => {
      let pending = this.urls.get(url);
      if (!pending) {
        pending = api.bytes(url);
        this.urls.set(url, pending);
      }
      void pending
        .then((blob) => {
          if (
            !this.active ||
            !box.isConnected ||
            !blob.type.startsWith(type + "/")
          )
            return;
          const asset = el(type === "image" ? "img" : "video");
          if (asset instanceof HTMLImageElement) asset.alt = alt;
          else {
            asset.controls = true;
            asset.preload = "metadata";
            asset.setAttribute("playsinline", "");
          }
          const src = URL.createObjectURL(blob);
          this.objects.push(src);
          asset.src = src;
          box.replaceChildren(asset);
        })
        .catch(() => {});
    };
    if (this.observer) {
      this.scheduled.set(box, load);
      this.observer.observe(box);
    } else load();
  }
}
