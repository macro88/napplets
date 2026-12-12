import { problem } from './ui.js';
import { storage } from '@napplet/sdk';
import { decodeHistory, encodeHistory, retain, type Local, type Snapshot } from './model.js';
export class Book {
  data: Local = { contacts: {}, groups: {}, packs: {} };
  history: Snapshot[] = [];
  ready = false;
  private prefix: string;
  constructor(
    owner: string,
    private alive: () => boolean,
  ) {
    this.prefix = 'people.1.' + owner + '.';
  }
  async load() {
    const [local, history] = await Promise.all(
      ['book', 'history'].map((k) => storage.getItem(this.prefix + k)),
    );
    if (local) {
      const parsed = JSON.parse(local) as Local;
      if (!parsed.groups || !parsed.contacts || !parsed.packs)
        throw problem('Invalid address book.');
      this.data = parsed;
    }
    if (history) this.history = retain(decodeHistory(history), Date.now());
    this.ready = true;
  }
  private async put(name: string, value: string) {
    if (!this.ready || !this.alive())
      throw problem('Local storage unavailable. Reopen People before editing.');
    try {
      await storage.setItem(this.prefix + name, value);
    } catch {
      throw problem('Could not save on this device. Check storage space and retry.');
    }
    if (!this.alive()) throw problem('Account changed.');
  }
  async edit(change: (data: Local) => void) {
    const data = structuredClone(this.data);
    change(data);
    await this.put('book', JSON.stringify(data));
    this.data = data;
  }
  async save(rows: Snapshot[]) {
    const next = retain(rows, Date.now());
    await this.put('history', encodeHistory(next));
    this.history = next;
  }
  async remember(id: string, keys: string[], created: number) {
    if (this.history[0]?.id === id) return;
    await this.save([{ id, keys, created, time: Date.now() }, ...this.history]);
  }
  saveView(view: object) {
    return this.put('view', JSON.stringify(view));
  }
  async view() {
    return JSON.parse((await storage.getItem(this.prefix + 'view')) || '{}');
  }
}
