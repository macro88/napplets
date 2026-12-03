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
      description:
        "View a Nostr profile, explore its public activity and manage your profile and relays.",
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
