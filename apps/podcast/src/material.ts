import { resource } from "@napplet/sdk";
import { runtimeHasDomain } from "./domain-availability.ts";
export async function readText(url: string) {
  if (!runtimeHasDomain("resource"))
    throw Error(
      "This shell has not granted access to feeds or publisher text.",
    );
  const bytes = await resource.bytes(url);
  if (bytes.size > 2 * 1024 * 1024)
    throw Error("This document is too large to open.");
  return bytes.text();
}
export class Covers {
  private cache = new Map<string, string | null>();
  private pending = new Set<string>();
  private alive = true;
  private readonly root: HTMLElement;
  constructor(root: HTMLElement) { this.root = root; }
  refresh() {
    if (!runtimeHasDomain("resource") || !this.alive) return;
    for (const node of this.root.querySelectorAll<HTMLElement>(
      "[data-cover]",
    )) {
      const url = node.dataset.cover;
      if (!url || node.querySelector("img")) continue;
      const hit = this.cache.get(url);
      if (hit) {
        const img = new Image();
        img.alt = "";
        img.src = hit;
        node.append(img);
        continue;
      }
      if (
        hit === null ||
        this.pending.has(url) ||
        this.pending.size >= 4 ||
        this.cache.size >= 100
      )
        continue;
      this.pending.add(url);
      void resource
        .bytes(url)
        .then((b) => {
          if (
            !this.alive ||
            !/^image\/(png|jpeg|webp|gif|avif)$/i.test(b.type) ||
            b.size > 5 * 1024 * 1024
          ) {
            this.cache.set(url, null);
            return;
          }
          this.cache.set(url, URL.createObjectURL(b));
        })
        .catch(() => this.cache.set(url, null))
        .finally(() => {
          this.pending.delete(url);
          this.refresh();
        });
    }
  }
  close() {
    this.alive = false;
    for (const url of this.cache.values()) if (url) URL.revokeObjectURL(url);
    this.cache.clear();
  }
}
