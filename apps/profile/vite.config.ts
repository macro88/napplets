import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { nip5aManifest } from "@napplet/vite-plugin";

if (process.env.VITE_DEV_PRIVKEY_HEX)
  throw new Error("Profile builds must be unsigned.");
export default defineConfig({
  build: { target: "es2022", modulePreload: { polyfill: false } },
  plugins: [
    {
      name: "profile-license-notices",
      transformIndexHtml(html) {
        const notices = readFileSync(
          new URL("./THIRD_PARTY_NOTICES.txt", import.meta.url),
          "utf8",
        );
        return html.replace(
          "</body>",
          () => "<!--\n" + notices.replaceAll("--", "—") + "\n-->\n</body>",
        );
      },
    },
    nip5aManifest({
      nappletType: "profile",
      title: "Profile",
      icon: { data: readFileSync(new URL('./artwork/profile.webp', import.meta.url)), mimeType: 'image/webp' },
      screenshots: [
        { data: readFileSync(new URL('./artwork/portrait.png', import.meta.url)), mimeType: 'image/png', alt: 'Mira Vale’s coastal banner, portrait, biography and follow action' },
        { data: readFileSync(new URL('./artwork/media.png', import.meta.url)), mimeType: 'image/png', alt: 'The Media tab on Mira Vale’s profile showing a coastal photograph' },
      ],
      description:
        "Explore someone’s notes and photos, share your Nostr profile, and manage your public relays.",
      source: "https://github.com/macro88/napplets",
      artifactMode: "single-file",
      requires: { infer: false, explicit: ["identity", "outbox"] },
      optional: [
        "theme",
        "common",
        "intent",
        "inc",
        "resource",
        "upload",
        "link",
      ],
      archetypes: [
        {
          slug: "profile",
          convention: "napplet:profile/open",
          params: ["pubkey"],
        },
      ],
      intents: [{ intent: "napplet:profile/open", params: ["pubkey"] }],
    }),
  ],
});
