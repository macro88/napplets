import { defineConfig } from "vite";
import { nip5aManifest } from "@napplet/vite-plugin";

if (process.env.VITE_DEV_PRIVKEY_HEX)
  throw Error("Long Form builds must be unsigned.");
export default defineConfig({
  build: { target: "es2022", modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: "long-form",
      title: "Long Form",
      description: "Read articles on Nostr.",
      source: "https://github.com/macro88/napplets",
      artifactMode: "single-file",
      requires: { infer: false, explicit: ["outbox"] },
      optional: ["intent", "theme", "resource", "storage"],
    }),
  ],
});
