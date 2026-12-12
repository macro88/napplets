import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { nip5aManifest } from '@napplet/vite-plugin';
export default defineConfig({
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: 'people',
      title: 'People',
      artifactMode: 'single-file',
      description: 'Choose who to follow, organise private groups and review changes to your list.',
      topics: ['nostr', 'people', 'contacts', 'follows'],
      icon: {
        data: readFileSync(new URL('./artwork/people.png', import.meta.url)),
        mimeType: 'image/png',
      },
      screenshots: [
        {
          data: readFileSync(new URL('./artwork/members.png', import.meta.url)),
          mimeType: 'image/png',
          alt: 'Two photographers selected for review beside an existing follow.',
        },
      ],
      requires: { infer: false, explicit: ['identity', 'outbox', 'storage'] },
      optional: ['common', 'relay', 'resource', 'lists', 'theme', 'intent', 'link', 'fs'],
    }),
  ],
});
