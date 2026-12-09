import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { nip5aManifest } from '@napplet/vite-plugin';

if (process.env.VITE_DEV_PRIVKEY_HEX) throw Error('Shortwave builds must be unsigned.');
export default defineConfig({
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  plugins: [
    nip5aManifest({
      nappletType: 'nearby-group-chat',
      title: 'Shortwave',
      icon: { data: readFileSync(new URL('./artwork/shortwave.webp', import.meta.url)), mimeType: 'image/webp' },
      screenshots: [
        { data: readFileSync(new URL('./artwork/chats.webp', import.meta.url)), mimeType: 'image/webp', alt: 'Shortwave Chats showing the coastal header and nearby rooms' },
        { data: readFileSync(new URL('./artwork/conversations.webp', import.meta.url)), mimeType: 'image/webp', alt: 'Shortwave room list and Physics lab conversation in dark appearance' },
        { data: readFileSync(new URL('./artwork/thread.webp', import.meta.url)), mimeType: 'image/webp', alt: 'Physics lab messages and composer in light appearance' },
      ],
      description: 'Group text chat in the neighbourhoods you carry, even without internet.',
      source: 'https://github.com/macro88/napplets',
      artifactMode: 'single-file',
      requires: { infer: false, explicit: ['neighbor', 'identity', 'outbox', 'storage'] },
      optional: ['theme'],
    }),
  ],
});
