import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { nip5aManifest } from "@napplet/vite-plugin";

if (process.env.VITE_DEV_PRIVKEY_HEX)
  throw new Error("Podcast builds must be unsigned.");
const policy = JSON.parse(readFileSync(new URL("../../studio/releases/podcast.json", import.meta.url), "utf8"));
const bundle = (mode: string) => fileURLToPath(
  new URL(mode === "fixture" ? "./src/starters/fixture.json" : "./src/starters/release.json", import.meta.url),
);
export default defineConfig(({ mode }) => ({
  resolve: { alias: { "podcast-starter-bundle": bundle(mode) } },
  define: {
    __STARTER_PUBLISHER__: JSON.stringify(mode === "fixture"
      ? JSON.parse(readFileSync(bundle(mode), "utf8")).set.pubkey
      : policy.publisher),
  },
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
      optional: ["outbox", "resource", "keys", "theme", "identity", "link"],
      screenshots: [
        {
          data: readFileSync(
            new URL("./artwork/podcast-playing.png", import.meta.url),
          ),
          alt: "The harbour after dark at 0:08, with chapter two selected and controls for speed, sleep and bookmarking.",
        },
        {
          data: readFileSync(
            new URL("./artwork/podcast-queue.png", import.meta.url),
          ),
          alt: "Up next shows A city tuned by ear playing, a return to The harbour after dark at 0:08 and What clay remembers queued below.",
        },
      ],
      icon: {
        data: readFileSync(new URL("./artwork/podcast.webp", import.meta.url)),
        mimeType: "image/webp",
      },
    }),
  ],
}));
