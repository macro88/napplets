import { defineConfig } from 'vite';
import { nip5aManifest } from '@napplet/vite-plugin';

if (process.env.VITE_DEV_PRIVKEY_HEX) throw Error('Shortwave builds must be unsigned.');
export default defineConfig({
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: 'nearby-group-chat',
      title: 'Shortwave',
      description: 'Group text chat in the neighbourhoods you carry, even without internet.',
      source: 'https://github.com/macro88/napplets',
      artifactMode: 'single-file',
      requires: { infer: false, explicit: ['neighbor', 'identity', 'outbox', 'storage'] },
      optional: ['theme'],
    }),
  ],
});
