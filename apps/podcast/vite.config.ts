import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { nip5aManifest } from "@napplet/vite-plugin";

if (process.env.VITE_DEV_PRIVKEY_HEX)
  throw new Error("Podcast builds must be unsigned.");
export default defineConfig({
  build: { target: "es2022", modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      title: "Podcast",
      nappletType: "podcast",
      description:
        "Discover podcasts on Nostr, bring a public feed, and return to the moment you left.",
      artifactMode: "single-file",
      source: "https://github.com/macro88/napplets",
      requires: { infer: false, explicit: ["media", "storage"] },
      optional: ["outbox", "resource", "keys", "theme"],
      screenshots: [
        {
          data: readFileSync(
            new URL("./artwork/podcast-playing.png", import.meta.url),
          ),
          alt: "Podcast playing The harbour after dark at eight seconds.",
        },
        {
          data: readFileSync(
            new URL("./artwork/podcast-queue.png", import.meta.url),
          ),
          alt: "A discovery plays, with the interrupted episode and return time above the next queued episode.",
        },
      ],
      icon: {
        data: readFileSync(new URL("./artwork/podcast.webp", import.meta.url)),
        mimeType: "image/webp",
      },
    }),
  ],
});
