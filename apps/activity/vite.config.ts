import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { nip5aManifest } from '@napplet/vite-plugin';

export default defineConfig({
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: 'activity',
      title: 'Activity',
      description: 'Find and answer public replies across Nostr.',
      artifactMode: 'single-file',
      icon: {
        data: readFileSync(new URL('./artwork/activity.webp', import.meta.url)),
        mimeType: 'image/webp',
      },
      screenshots: [
        {
          data: readFileSync(
            new URL('./artwork/conversations.png', import.meta.url),
          ),
          mimeType: 'image/png',
          alt: 'Two readers ask about a tide pool article while five new replies wait above.',
        },
        {
          data: readFileSync(new URL('./artwork/reply.png', import.meta.url)),
          mimeType: 'image/png',
          alt: 'Replying to Maya while Lee’s question stays new in the dark theme.',
        },
      ],
      topics: ['nostr', 'replies', 'mentions', 'activity'],
      requires: { infer: false, explicit: ['identity', 'outbox', 'storage'] },
      optional: ['common', 'relay', 'intent', 'theme', 'resource'],
    }),
  ],
});
