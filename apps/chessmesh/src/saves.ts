import { boardStyles, empty, type Library, validTerms, history } from './model.ts';
import type { Host } from './nearby.ts';
export class Saves {
  private queue = Promise.resolve();
  private active = true;
  private revision = 0;
  private blocked = false;
  constructor(
    private host: Host,
    private owner: string,
    private report: (message: string) => void,
  ) {}
  close() {
    this.active = false;
  }
  private get prefix() {
    return 'chessmesh.v1.' + (this.owner || 'local');
  }
  private async current() {
    return (
      this.active &&
      (!this.host.identity || ((await this.host.identity.getPublicKey()) || '') === this.owner) &&
      this.active
    );
  }
  async load() {
    const s = this.host.storage;
    if (!s) {
      this.report('Session only. Keep this window open to retain your games.');
      return empty();
    }
    try {
      const slot = await s.getItem(this.prefix);
      if (slot === null || slot === undefined) return empty();
      if (!['0', '1'].includes(slot)) throw Error();
      this.revision = Number(slot);
      const lib: Library & { battle?: boolean; models?: boolean } = JSON.parse(
        (await s.getItem(this.prefix + '.' + slot)) || 'null',
      );
      if (
        !Array.isArray(lib.games) ||
        !Array.isArray(lib.cleared) ||
        !Array.isArray(lib.names) ||
        lib.games.some(
          (g) =>
            !validTerms(g) || !Array.isArray(g.messages) || !Array.isArray(g.line) || !Array.isArray(g.times),
        )
      )
        throw Error();
      for (const g of lib.games) history(g);
      // The alpha stored two independent flags. Classic wins over a stale models flag.
      if (!boardStyles.includes(lib.style))
        lib.style = lib.battle === true ? (lib.models === true ? 'three' : 'battle') : 'classic';
      delete lib.models;
      delete lib.battle;
      return lib;
    } catch {
      this.blocked = true;
      this.report('Could not open saved games. Original saves preserved. This session is temporary.');
      return empty();
    }
  }
  save(lib: Library, erase = false) {
    const s = this.host.storage;
    if (!s || this.blocked) return;
    const value = JSON.stringify(lib);
    this.queue = this.queue
      .then(async () => {
        if (!(await this.current())) return;
        if (new TextEncoder().encode(value).length > 490000) throw Error();
        const slot = 1 - this.revision,
          key = this.prefix + '.' + slot;
        await s.setItem(key, value);
        if (!(await this.current()) || (await s.getItem(key)) !== value) throw Error();
        if (!(await this.current())) return;
        await s.setItem(this.prefix, String(slot));
        this.revision = slot;
        if (erase && (await this.current())) await s.removeItem(this.prefix + '.' + (1 - slot));
        if (this.active) this.report('');
      })
      .catch(() => {
        if (this.active) this.report('Save failed. Keep this game open and retry.');
      });
  }
}
