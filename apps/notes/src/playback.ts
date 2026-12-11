import { resource } from '@napplet/sdk';
import { el, btn } from './view.js';

type Item = { player: HTMLMediaElement; url?: string; button: HTMLButtonElement };
export class NotePlayback {
  private item?: Item;
  private onHide = () => { if (document.hidden) this.stop(); };
  constructor() {
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.stop);
  }
  control(kind: 'audio' | 'video', url: string, author: string) {
    const group = el('div');
    const player = el(kind);
    player.controls = true;
    player.preload = 'none';
    player.hidden = true;
    if (player instanceof HTMLVideoElement) player.playsInline = true;
    player.setAttribute('aria-label', kind + ' from ' + author);
    const button = btn('Play ' + kind, () => void play());
    const status = el('span');
    status.setAttribute('role', 'status');
    const play = async () => {
      this.stop();
      const item: Item = { player, button };
      this.item = item;
      button.disabled = true;
      status.textContent = 'Loading ' + kind + '…';
      try {
        const blob = await resource.bytes(url);
        if (this.item !== item || !group.isConnected) return;
        if (!blob.type.startsWith(kind + '/')) throw Error('Unsupported media');
        item.url = URL.createObjectURL(blob);
        player.src = item.url;
        player.hidden = false;
        button.hidden = true;
        status.textContent = '';
        await player.play();
      } catch {
        if (this.item !== item) return;
        if (player.src && !player.error) {
          status.textContent = 'Use the player to start playback.';
        } else {
          this.stop();
          status.textContent = 'Could not play this ' + kind + '.';
        }
      }
    };
    group.append(button, player, status);
    return group;
  }
  stopWithin(container: HTMLElement) {
    if (this.item && container.contains(this.item.player)) this.stop();
  }
  stop = () => {
    const item = this.item;
    this.item = undefined;
    if (!item) return;
    item.player.pause();
    item.player.removeAttribute('src');
    item.player.load();
    item.player.hidden = true;
    item.button.hidden = false;
    item.button.disabled = false;
    if (item.url) URL.revokeObjectURL(item.url);
    const status = item.button.parentElement?.querySelector('[role="status"]');
    if (status) status.textContent = '';
  };
  close() {
    this.stop();
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.stop);
  }
}
