import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import traces from './model-traces.json' with { type: 'json' };

const artifact = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const keys = { Mira: 'a'.repeat(64), Ben: 'b'.repeat(64), Jo: 'c'.repeat(64) };
type Person = keyof typeof keys;
type Event = {
  kind: number;
  content: string;
  tags: string[][];
  created_at: number;
  id: string;
  pubkey: string;
};
class Network {
  peers: Record<Person, Person[]> = { Mira: [], Ben: [], Jo: [] };
  copies: Record<Person, Event[]> = { Mira: [], Ben: [], Jo: [] };
  storage = new Map<string, string>();
  outcome = 'accepted';
  quota = false;
  publications: { author: Person; options: any; event: Event }[] = [];
  async attach(page: Page, who: Person) {
    const id = keys[who],
      address = 'neighborhood://' + who.toLowerCase() + '-physics';
    await page.exposeFunction('requestChat', async (method: string, args: any[]) => {
      switch (method) {
        case 'rooms':
          return [
            {
              name: 'Physics',
              id: 'physics-' + who,
              address,
              reachable: this.peers[who].length,
              offer: {},
            },
            {
              name: 'Flight',
              id: 'flight',
              address: 'neighborhood://' + who.toLowerCase() + '-flight',
              reachable: 0,
            },
          ];
        case 'keys':
          return [...this.storage.keys()].filter((k) => k.startsWith(id)).map((k) => k.slice(64));
        case 'get':
          return this.storage.get(id + args[0]) ?? traces.storageMissing.value;
        case 'set':
          if (this.quota) throw Error('Storage full');
          this.storage.set(id + args[0], args[1]);
          return;
        case 'remove':
          this.storage.delete(id + args[0]);
          return;
        case 'query': {
          const [filters, options] = args;
          expect(filters[0].kinds).toEqual([1]);
          expect(filters[0]['#t']).toEqual(['room-chat']);
          expect(options.relays).toHaveLength(1);
          const events =
            options.relays[0] === address
              ? [...this.copies[who], ...this.peers[who].flatMap((p) => this.copies[p])]
              : [];
          return { events: events.map((event) => ({ event })) };
        }
        case 'publish': {
          const [template, options] = args;
          expect(options).toEqual({ toOutbox: false, relays: [address] });
          const event = {
            ...template,
            pubkey: id,
            id: createHash('sha256')
              .update(
                JSON.stringify([
                  0,
                  id,
                  template.created_at,
                  template.kind,
                  template.tags,
                  template.content,
                ]),
              )
              .digest('hex'),
          };
          this.publications.push({ author: who, event, options });
          if (this.outcome === 'denied') return { ok: false, error: 'declined', relays: {} };
          expect(this.peers[who].length).toBeGreaterThan(0);
          for (const p of [who, ...this.peers[who]]) this.copies[p].push(event);
          if (this.outcome === 'unknown')
            return { ok: false, error: 'publication result unknown', relays: {} };
          return {
            ok: traces.published.ok,
            event,
            eventId: event.id,
            relays: { [address]: Object.values(traces.published.relays)[0] },
          };
        }
      }
    });
    await page.addInitScript(
      ({ key, name }) => {
        const w = window as any;
        let listener = () => {};
        let activeKey = key;
        let identityChange = (_k: string) => {};
        const call = (method: string, ...args: any[]) => w.requestChat(method, args);
        w.chatNotify = () => listener();
        w.switchChatAccount = (k: string) => {
          activeKey = k;
          identityChange(k);
        };
        w.napplet = {
          identity: {
            getPublicKey: async () => activeKey,
            getProfile: async () => ({ displayName: name }),
            onChanged: (cb: any) => {
              identityChange = cb;
              return { close() {} };
            },
          },
          neighbor: {
            list: () => call('rooms'),
            info: async () => ({ features: [] }),
            onEvent: (cb: any) => {
              listener = cb;
              return { close() {} };
            },
          },
          storage: {
            keys: () => call('keys'),
            getItem: (k: string) => call('get', k),
            setItem: (k: string, v: string) => call('set', k, v),
            removeItem: (k: string) => call('remove', k),
          },
          outbox: {
            query: (...args: any[]) => call('query', ...args),
            subscribe: () => ({
              on(type: string, cb: any) {
                if (type === 'event') w.emitRoomEvent = cb;
              },
              close() {
                w.emitRoomEvent = undefined;
              },
            }),
            publish: (...args: any[]) => call('publish', ...args),
          },
        };
      },
      { key: id, name: who },
    );
    await page.route('https://chat.test/', (route) =>
      route.fulfill({ contentType: 'text/html', body: artifact }),
    );
    await page.goto('https://chat.test/');
  }
}
const open = async (page: Page) => page.getByRole('button', { name: /Physics/ }).click();
const send = async (page: Page, text: string) => {
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send message' }).click();
};
test('queued handoff survives restart and another phone serves history after the sender leaves', async ({
  page,
  browser,
}) => {
  const net = new Network();
  await net.attach(page, 'Mira');
  await open(page);
  await send(page, 'Page 12');
  await expect(page.getByText('Waiting for a connection')).toBeVisible();
  expect(net.publications).toHaveLength(0);
  await page.reload();
  await open(page);
  await expect(page.getByText('Waiting for a connection')).toBeVisible();
  net.peers.Mira = ['Ben'];
  await page.evaluate(() => (window as any).chatNotify());
  await expect(page.getByText('Sent', { exact: true })).toBeVisible();
  expect(net.publications).toHaveLength(1);
  const ben = await browser.newPage({ viewport: { width: 390, height: 720 } });
  await net.attach(ben, 'Ben');
  await open(ben);
  await expect(ben.getByRole('log').getByText('Page 12')).toBeVisible();
  await expect(ben.getByText('Mira', { exact: true })).toBeVisible();
  net.peers.Ben = ['Mira'];
  await ben.evaluate(() => (window as any).chatNotify());
  await expect(ben.locator('.room-head')).toContainText('1 reachable');
  await send(ben, 'Got it');
  await expect(ben.getByText('Sent', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to chats' }).click();
  await open(page);
  await expect(page.getByRole('log').getByText('Got it')).toBeVisible();
  await page.close();
  net.peers.Ben = ['Jo'];
  net.peers.Jo = ['Ben'];
  const jo = await browser.newPage({ viewport: { width: 390, height: 720 } });
  await net.attach(jo, 'Jo');
  await open(jo);
  await expect(jo.getByRole('log').getByText('Page 12')).toHaveCount(1);
  await expect(jo.getByRole('log').getByText('Got it')).toHaveCount(1);
  expect(net.copies.Jo).toHaveLength(0);
  await jo.close();
  await ben.close();
});
for (const failure of ['unknown', 'denied']) {
  test(failure + ' preserves the message for an explicit retry', async ({ page }) => {
    const net = new Network();
    net.peers.Mira = ['Ben'];
    net.outcome = failure;
    await net.attach(page, 'Mira');
    await open(page);
    await send(page, 'Which page?');
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await page.evaluate(() => (window as any).chatNotify());
    expect(net.publications).toHaveLength(1);
    net.outcome = 'accepted';
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('Sent', { exact: true })).toBeVisible();
    expect(net.publications[1]?.event.id).toEqual(net.publications[0]?.event.id);
    await expect(page.getByRole('log').getByText('Which page?')).toHaveCount(1);
  });
}
test('reachability and signed-out state', async ({ page }) => {
  const net = new Network();
  await net.attach(page, 'Mira');
  const room = page.getByRole('button', { name: /Physics/ });
  await expect(room).toContainText('None reachable');
  net.peers.Mira = ['Ben', 'Jo'];
  await page.evaluate(() => (window as any).chatNotify());
  await expect(room).toContainText('2 reachable');
  net.peers.Mira = [];
  await page.evaluate(() => (window as any).chatNotify());
  await expect(room).toContainText('None reachable');
  await open(page);
  await send(page, 'Only my queue');
  await expect(page.getByText('Waiting for a connection')).toBeVisible();
  await page.evaluate(() => (window as any).switchChatAccount(''));
  await expect(page.getByText('Choose an identity', { exact: false })).toBeVisible();
  await expect(page.getByText('Only my queue')).toHaveCount(0);
});

test('storage refusal retains the composer and live events appear once', async ({ page }) => {
  const net = new Network();
  await net.attach(page, 'Mira');
  await open(page);
  net.quota = true;
  await send(page, 'Keep this text');
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue('Keep this text');
  await expect(page.getByText('Could not save this message.', { exact: false })).toBeVisible();
  expect(net.publications).toHaveLength(0);
  await page.evaluate(() => {
    const event = {
      id: 'd'.repeat(64),
      pubkey: 'c'.repeat(64),
      kind: 1,
      tags: [
        ['t', 'room-chat'],
        ['n', 'Jo'],
      ],
      content: 'I just arrived',
      created_at: 123,
    };
    const w = window as any;
    w.emitRoomEvent({ event });
    w.emitRoomEvent({ event });
  });
  await expect(page.getByRole('log').getByText('I just arrived')).toHaveCount(1);
});
test('usable across small and wide frames in both appearances', async ({ page }) => {
  const net = new Network();
  await net.attach(page, 'Mira');
  await open(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [width, height] of [
      [200, 160],
      [320, 560],
      [900, 600],
      [2400, 1200],
    ]) {
      await page.setViewportSize({ width, height });
      const sendBox = await page.getByRole('button', { name: 'Send message' }).boundingBox();
      expect(sendBox).not.toBeNull();
      expect(sendBox!.y + sendBox!.height).toBeLessThanOrEqual(height + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
  }
});
