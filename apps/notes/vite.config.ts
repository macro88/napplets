import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { nip5aManifest } from '@napplet/vite-plugin';
export default defineConfig({
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: 'notes',
      title: 'Notes',
      artifactMode: 'single-file',
      description:
        'Catch up with people you follow on Nostr.',
      icon: {
        data: readFileSync(new URL('./artwork/notes.webp', import.meta.url)),
        mimeType: 'image/webp',
      },
      screenshots: [
        {
          data: readFileSync(
            new URL('./artwork/following.webp', import.meta.url),
          ),
          mimeType: 'image/webp',
          alt: 'Following with the 20 new notes cue above Lee’s reposted note',
        },
        {
          data: readFileSync(new URL('./artwork/thread.webp', import.meta.url)),
          mimeType: 'image/webp',
          alt: 'Lee’s original note above a two-line reply draft in dark appearance',
        },
      ],
      topics: ['nostr', 'notes', 'following'],
      requires: { infer: false, explicit: ['identity', 'outbox', 'storage'] },
      archetypes: [{ slug: 'note', convention: 'napplet:note/open', params: ['target'] }],
      intents: [{ intent: 'napplet:note/open', params: ['target'] }],
      optional: ['common', 'intent', 'lists', 'relay', 'resource', 'theme'],
    }),
  ],
});
