import { storage } from '@napplet/sdk';
import type { Observation } from './model.js';

export type Audience = 'Everyone' | 'Following' | 'Wider Network';
export type Draft = {
  text: string;
  status?: 'pending' | 'published';
  id?: string;
  inboxes?: string[];
  created_at?: number;
};
export type Anchor = { id: string; offset: number };
function blank() {
  return {
    selected: '',
    all: false,
    read: [] as string[],
    known: [] as string[],
    pending: [] as string[],
    audience: 'Everyone' as Audience,
    anchors: {} as Record<string, Anchor>,
    followers: {} as Record<string, Observation>,
    baseline: false,
  };
}
const writes = new Map<string, Promise<boolean>>();
const memory = new Map<string, string>();
// Serialise by full account/key, including rapid switches back to a pending write.
export class Store {
  state = blank();
  private drafts = new Map<string, Draft>();
  constructor(
    private account: string,
    private warning: (message: string) => void,
  ) {}
  private key(id: string) {
    return 'activity/1/' + this.account + '/' + id;
  }
  private async read<T>(id: string, fallback: T): Promise<T> {
    const key = this.key(id);
    const value = memory.get(key) ?? (await storage.getItem(key));
    return value == null
      ? fallback
      : typeof value === 'string'
        ? JSON.parse(value)
        : value;
  }
  private save(id: string, value: unknown) {
    const key = this.key(id),
      snapshot = JSON.stringify(value);
    memory.set(key, snapshot);
    const job = (writes.get(key) ?? Promise.resolve()).then(async () => {
      try {
        if (value === null) await storage.removeItem(key);
        else await storage.setItem(key, snapshot);
        if (memory.get(key) === snapshot) memory.delete(key);
        return true;
      } catch {
        this.warning(
          id === 'review'
            ? 'Read status lasts for this session.'
            : 'Draft could not be saved.',
        );
        return false;
      }
    });
    writes.set(key, job);
    void job.then(() => {
      if (writes.get(key) === job) writes.delete(key);
    });
    return job;
  }
  async start() {
    try {
      this.state = await this.read('review', blank());
    } catch (error) {
      this.warning(
        error instanceof SyntaxError
          ? 'Saved review history could not be decoded.'
          : 'Read status lasts for this session.',
      );
    }
  }
  persist() {
    for (const k of ['known', 'pending', 'read'] as const)
      this.state[k] = [...new Set(this.state[k])].slice(-720);
    return this.save('review', this.state);
  }
  async draft(id: string) {
    if (!this.drafts.has(id)) {
      const d = await this.read<Draft>('reply/' + id, { text: '' });
      if (!this.drafts.has(id)) this.drafts.set(id, d);
    }
    return this.drafts.get(id)!;
  }
  async confirm(id: string, submitted: Draft, active: () => boolean) {
    const current = await this.read<Draft>('reply/' + id, { text: '' });
    if (!active() || this.drafts.get(id) !== submitted || current.status !== 'pending' ||
        current.id !== submitted.id || current.text !== submitted.text || current.created_at !== submitted.created_at ||
        JSON.stringify(current.inboxes) !== JSON.stringify(submitted.inboxes)) return;
    const published: Draft = { ...submitted, status: 'published' };
    await this.write(id, published);
    return published;
  }
  write(id: string, value: Draft) {
    this.drafts.set(id, value);
    return this.save(
      'reply/' + id,
      value.text && value.status !== 'published' ? value : null,
    );
  }
}
