import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { nip5aManifest } from '@napplet/vite-plugin';

if (process.env.VITE_DEV_PRIVKEY_HEX) throw Error('Chessmesh builds must be unsigned.');
export default defineConfig({
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: 'chessmesh',
      title: 'Chessmesh',
      icon: {
        data: readFileSync(new URL('./design/chessmesh-icon.png', import.meta.url)),
        mimeType: 'image/png',
      },
      screenshots: [
        {
          data: readFileSync(new URL('./artwork/battle.png', import.meta.url)),
          mimeType: 'image/png',
          alt: 'Chessmesh in Battle view after White captures on e5. Black to move in a five-minute game.',
        },
      ],
      description:
        'Play offline chess with a nearby friend, share one phone or practise against the computer.',
      source: 'https://github.com/macro88/napplets',
      artifactMode: 'single-file',
      requires: { infer: false, explicit: [] },
      optional: ['identity', 'neighbor', 'outbox', 'storage', 'theme'],
    }),
  ],
});
