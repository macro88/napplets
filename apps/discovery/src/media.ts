import { resource } from '@napplet/sdk';
import { digest, type Media } from './catalog.ts';
import { imageMime, MAX_DIMENSION } from './media-header.ts';
import { canReadResource } from './host.ts';

const MAX_BLOB = 768 * 1024;
async function loadImage(media: Media, signal: AbortSignal): Promise<Blob | undefined> {
  if (signal.aborted) return;
  const blob = await resource.bytes(`blossom:sha256:${media.hash}`, { signal });
  if (signal.aborted || blob.size === 0 || blob.size > MAX_BLOB) return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = imageMime(bytes);
  if (!mime || (media.mime && mime !== media.mime) || digest(bytes) !== media.hash || signal.aborted) return;
  return new Blob([bytes], { type: mime });
}

async function displayImage(blob: Blob, signal: AbortSignal, apply: (image: HTMLImageElement) => void): Promise<void> {
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
    if (!signal.aborted && image.naturalWidth > 0 && image.naturalHeight > 0 &&
      image.naturalWidth <= MAX_DIMENSION && image.naturalHeight <= MAX_DIMENSION) apply(image);
  } catch {
    // Invalid media falls through to the generic artwork.
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One viewport-scoped, bounded resource queue. No URL from a relay reaches an img element. */
export class ViewMedia {
  private controller = new AbortController();
  private blobs = new Map<string, Promise<Blob | undefined>>();
  private queue: (() => Promise<void>)[] = [];
  private active = 0;
  private callbacks = new WeakMap<Element, () => void>();
  private observer = typeof IntersectionObserver === 'undefined' ? undefined :
    new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        this.observer?.unobserve(entry.target);
        this.callbacks.get(entry.target)?.();
      }
    }, { rootMargin: '80px' });

  show(target: HTMLElement, media: Media, apply: (image: HTMLImageElement) => void): void {
    if (!canReadResource()) return;
    const start = () => {
      if (!target.isConnected) return;
      const key = `${media.hash}:${media.mime ?? ''}`;
      let pending = this.blobs.get(key);
      if (!pending) {
        if (this.blobs.size >= 18) return;
        pending = new Promise(resolve => {
          this.queue.push(async () => {
            const blob = await loadImage(media, this.controller.signal).catch(() => undefined);
            resolve(this.controller.signal.aborted ? undefined : blob);
          });
        });
        this.blobs.set(key, pending);
        this.pump();
      }
      void pending.then(blob => {
        if (blob && target.isConnected && !this.controller.signal.aborted) {
          return displayImage(blob, this.controller.signal, image => { if (target.isConnected) apply(image); });
        }
      });
    };
    this.callbacks.set(target, start);
    if (this.observer) this.observer.observe(target);
    else queueMicrotask(start);
  }

  private pump(): void {
    while (this.active < 2 && this.queue.length && !this.controller.signal.aborted) {
      const job = this.queue.shift()!;
      this.active++;
      void job().finally(() => { this.active--; this.pump(); });
    }
  }

  clearTargets(): void {
    this.observer?.disconnect();
    this.callbacks = new WeakMap();
  }

  close(): void {
    this.controller.abort();
    this.observer?.disconnect();
    for (const job of this.queue.splice(0)) void job();
    this.blobs.clear();
  }
}
