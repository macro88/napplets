import { test, expect, type Page } from '@playwright/test';
import { accentFills } from '@napplets/family-kit/testing';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import traces from './model-traces.json' with { type: 'json' };
const html = readFileSync('dist/index.html', 'utf8');
const act = (p: Page, s: string) =>
  p
    .locator('[data-act="' + s + '"]:visible')
    .first()
    .click();
const sq = async (p: Page, s: string) => {
  const b = p.locator('[data-act="sq:' + s + '"]');
  if (await p.locator('.battle-board').count()) await b.press('Enter');
  else await b.click();
};
const style = (p: Page, mode: number) => p.locator('[data-act="board:' + mode + '"]:visible');
async function move(p: Page, m: string) {
  await sq(p, m.slice(0, 2));
  await sq(p, m.slice(2));
}
async function mount(p: Page, content = html) {
  await p.setContent(content);
  await expect(p.locator('[data-act="near"]')).toBeVisible();
}
test('responsive themes, no overflow, only one primary action', async ({ page }) => {
  await mount(page);
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [width, height] of [
      [200, 160],
      [320, 560],
      [900, 600],
      [2400, 1200],
    ]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(accentFills)).toEqual(['Play nearby']);
      expect(await page.locator('#app').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
      await expect(page.locator('body')).toHaveCSS(
        'background-color',
        colorScheme === 'dark' ? 'rgb(33, 30, 29)' : 'rgb(245, 242, 233)',
      );
    }
  }
  await act(page, 'near');
  await expect(page.getByText(/Sign in/)).toBeVisible();
  await act(page, 'local');
  await page.getByText('Start game', { exact: true }).click();
  await move(page, 'e2e4');
  await expect(page.locator('.player:visible').getByText('Black to move')).toBeVisible();
});
test('Classic starts by default and Battle supports interruption, replay and a fresh branch', async ({ page }) => {
  await mount(page);
  await act(page, 'local');
  await expect(page.locator('[data-act^="board:"]:visible')).toHaveText(['Classic', 'Battle', 'Battle 3D']);
  await expect(style(page, 0)).toHaveAttribute('aria-pressed', 'true');
  await act(page, 'rotate:1');
  await page.getByText('Start game', { exact: true }).click();
  await expect(style(page, 0)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.battle-board')).toHaveCount(0);
  await move(page, 'e2e4');
  await move(page, 'd7d5');
  await act(page, 'board:1');
  await expect(page.locator('.battle-board canvas.game')).toBeVisible();
  await expect(page.locator('.battle-board [data-act^="sq:"]')).toHaveCount(64);
  await move(page, 'e4d5');
  await expect(page.locator('.battle-board.animating')).toBeVisible();
  await move(page, 'g8f6');
  await expect(page.locator('.notation span')).toHaveCount(4);
  await expect(page.locator('[data-act="sq:f6"]')).toHaveAttribute('aria-label', /Black knight/);
  await expect(page.locator('[data-act="sq:d5"]')).toHaveAttribute('aria-label', /White pawn/);
  await act(page, 'options');
  await act(page, 'resign');
  await act(page, 'confirm');
  await act(page, 'replay');
  await act(page, 'step:-1');
  await act(page, 'prove');
  await page.locator('select[name=clock]').selectOption('3+2');
  await page.getByText('Start game', { exact: true }).click();
  await expect(page.locator('[data-time="1"]:visible')).toHaveText(/0[23]:/);
  await expect(page.locator('[data-act="sq:d5"]')).toHaveAttribute('aria-label', /White pawn/);
});
test('offline practice replies and a series advances with reversed sides', async ({ page }) => {
  await mount(page);
  await act(page, 'computer');
  await page.getByText('Start practice').click();
  await move(page, 'd2d4');
  await expect(page.locator('.notation span')).toHaveCount(2);
  await act(page, 'home');
  await page.getByRole('button', { name: 'Series', exact: true }).click();
  await page.getByRole('button', { name: 'Start a series', exact: true }).click();
  await act(page, 'localCup');
  const title = page.getByLabel('Series name');
  await expect(title).toHaveValue('Series');
  await title.fill('Sunday chess');
  await page.locator('select[name=count]').selectOption('3');
  await page.getByText('Start game', { exact: true }).click();
  await act(page, 'options');
  await act(page, 'resign');
  await act(page, 'confirm');
  await page.getByRole('button', { name: 'Series', exact: true }).click();
  await expect(page.getByText('Sunday chess', { exact: true }).first()).toBeVisible();
  await page.getByText('Play round 2').click();
  await expect(page.locator('.player:visible').last()).toContainText('Guest');
});

for (const cup of [false, true])
  test(
    cup
      ? 'one-phone series continuation requires two votes'
      : 'two isolated guests use only the direct route, agree moves, chat, recover and cancel',
    async ({ page, context }) => {
      const other = await context.newPage();
      const pages = [page, other],
        routes: string[] = [];
      let serial = 0;
      for (const [i, p] of pages.entries()) {
        await p.exposeFunction('deliver', async (event: any, options: any) => {
          const route = 'neighborhood://peer' + i;
          expect(options).toEqual({ relays: [route], toOutbox: false });
          expect(event.content).not.toContain('neighborhood:');
          routes.push(route);
          const signed = {
            ...event,
            id: (++serial).toString(16).padStart(64, '0'),
            pubkey: (i ? 'b' : 'a').repeat(64),
          };
          await pages[1 - i].evaluate((e) => {
            const w = window as any;
            w.readEvent?.({ event: e });
            if (JSON.parse(e.content).type === 'move') w.readEvent?.({ event: e });
          }, signed);
          return {
            ok: traces.published.ok,
            relays: { [route]: Object.values(traces.published.relays)[0] },
            event: signed,
          };
        });
        await mount(
          p,
          html.replace(
            '<head>',
            '<head><script>(' +
              mock.toString() +
              ')(' +
              i +
              ',' +
              JSON.stringify(traces.storageMissing.value) +
              ')</script>',
          ),
        );
      }
      await act(page, 'near');
      await act(other, 'near');
      await expect(page.locator('#settings')).toBeVisible();
      await expect(other.locator('#settings')).toBeVisible();
      await page.locator('select[name=clock]').selectOption('3+2');
      if (cup) await act(page, 'cup:1');
      await page.locator('#settings .primary').click();
      await act(other, 'accept');
      if (!cup) {
        await act(page, 'board:1');
        await expect(style(page, 1)).toHaveAttribute('aria-pressed', 'true');
        await expect(style(other, 0)).toHaveAttribute('aria-pressed', 'true');
      }
      await move(page, 'e2e4');
      await expect(other.locator('[data-act="sq:e4"]')).toHaveAttribute('aria-label', /White pawn/);
      await move(other, 'e7e5');
      await expect(page.locator('[data-act="sq:e5"]')).toHaveAttribute('aria-label', /Black pawn/);
      for (const p of pages) await expect(p.locator('.notation span')).toHaveCount(2);
      for (const p of pages)
        await p.evaluate(() => {
          (window as any).toggle(false);
        });
      for (const p of pages)
        await expect(p.getByRole('heading', { name: 'Both clocks are paused' })).toBeVisible();
      if (cup) {
        await act(page, 'switch');
        await act(page, 'continue');
        await act(page, 'options');
        await act(page, 'resign');
        await act(page, 'confirm');
        await page.getByRole('button', { name: 'Series', exact: true }).click();
        await expect(page.getByText(/Confirm provisional/)).toBeVisible();
        await act(page, 'syncCup');
        for (const p of pages)
          await p.evaluate(() => {
            (window as any).toggle(true);
          });
        await act(page, 'vote:Accept');
        await act(other, 'vote:Void');
        await expect(page.getByText(/Opponent chose Void/)).toBeVisible();
        await act(other, 'vote:Accept');
        for (const p of pages) await expect(p.getByText(/Play round 2/)).toBeVisible();
        return;
      }
      for (const p of pages)
        await p.evaluate(() => {
          (window as any).toggle(true);
        });
      for (const p of pages) await expect(p.locator('[data-act="ready"]')).toBeVisible();
      await act(page, 'ready');
      await act(other, 'ready');
      await act(page, 'chat');
      await act(page, 'close');
      expect(await page.locator('#chat').count()).toBe(0);
      for (const p of pages) {
        await act(p, 'chat');
        await act(p, 'chatOn');
      }
      await page.getByPlaceholder('Message opponent').fill('Watch your queen.');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(other.getByText('Watch your queen.', { exact: true })).toBeVisible();
      await act(page, 'clear');
      await expect(page.locator('.message')).toHaveCount(0);
      for (const p of pages) await act(p, 'close');
      await act(page, 'pause');
      for (const p of pages) await expect(p.locator('[data-act="ready"]')).toBeVisible();
      await act(page, 'ready');
      for (const p of pages)
        await expect(p.getByRole('heading', { name: 'Both clocks are paused' })).toBeVisible();
      await act(other, 'ready');
      for (const p of pages) await expect(p.locator('.live')).toBeVisible();
      await page.evaluate(() => {
        (window as any).changeKey('d'.repeat(64));
      });
      await expect(page.getByText('Play nearby', { exact: true })).toBeVisible();
      expect(routes.length).toBeGreaterThan(6);
      await other.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      expect(await other.evaluate(() => !(window as any).readEvent && !(window as any).toggle)).toBe(true);
    },
  );
function mock(i: number, missing: null) {
  const w = window as any;
  const address = 'neighborhood://peer' + i,
    close = () => {};
  let key = (i ? 'b' : 'a').repeat(64);
  const saved = new Map();
  w.online = true;
  w.napplet = {
    storage: {
      getItem: async (k: string) => saved.get(k) ?? missing,
      setItem: async (k: string, v: string) => saved.set(k, v),
      removeItem: async (k: string) => saved.delete(k),
    },
    identity: {
      getPublicKey: async () => key,
      onChanged: (cb: any) => {
        w.changeKey = (k: string) => {
          key = k;
          cb(k);
        };
        return { close };
      },
    },
    neighbor: {
      info: async () => ({ features: ['nearby'] }),
      list: async () => [{ id: 'room', address: 'neighborhood://group', reachable: Number(w.online) }],
      peers: async () => [{ id: 'id', address, reachable: true, link: 'proximity' }],
      onEvent: (cb: any) => {
        w.toggle = (x: boolean) => {
          w.online = x;
          cb();
        };
        return {
          close: () => {
            w.toggle = null;
          },
        };
      },
    },
    outbox: {
      subscribe: (filters: any, opts: any) => {
        if (opts.relays.length !== 1 || opts.relays[0] !== address) throw Error('unexpected read route');
        return {
          close: () => {
            w.readEvent = null;
          },
          on: (key: string, cb: any) => {
            if (key === 'event') w.readEvent = cb;
          },
        };
      },
      publish: (e: any, opts: any) => w.deliver(e, opts),
    },
  };
}

test('unsigned manifest, icon and artifact match', () => {
  const meta = JSON.parse(readFileSync('dist/.nip5a-manifest.json', 'utf8'));
  const tags = (name: string) => meta.tags.filter((t: string[]) => t[0] === name).map((t: string[]) => t[1]);
  expect(meta.kind).toBe(35129);
  expect(tags('d')).toEqual(['chessmesh']);
  expect(tags('x')).toEqual([createHash('sha256').update(html).digest('hex')]);
  // Keep both images within Discover's verified media budget.
  const icon = readFileSync('artwork/icon.png');
  const preview = readFileSync('artwork/battle.png');
  for (const image of [icon, preview]) expect(image.length).toBeLessThanOrEqual(768 * 1024);
  expect(tags('icon')).toEqual([createHash('sha256').update(icon).digest('hex')]);
  expect(html).toContain('data:image/png;base64,' + icon.toString('base64'));
  const previewHash = createHash('sha256').update(preview).digest('hex');
  expect(tags('screenshot')).toEqual(['x ' + previewHash]);
  expect(readFileSync('dist/' + previewHash + '.png').equals(preview)).toBe(true);
  expect(tags('R')).toEqual([]);
  expect(tags('O').sort()).toEqual(['identity', 'neighbor', 'outbox', 'storage', 'theme']);
  expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+stylesheet/i);
});
test('Start works inside an opaque allow-scripts sandbox', async ({ page }) => {
  await page.setContent('<iframe sandbox="allow-scripts" width="390" height="810"></iframe>');
  await page.locator('iframe').evaluate((e: HTMLIFrameElement, s) => (e.srcdoc = s), html);
  const f = page.frameLocator('iframe');
  await f.locator('[data-act=local]').click();
  await f.getByText('Start game', { exact: true }).click();
  await expect(f.locator('.live .cell')).toHaveCount(64);
});

test('a burst of room changes shows Nearby first and keeps named direct routes available', async ({ page }) => {
  await mount(page, html.replace('<head>', '<head><script>(' + mock.toString() + ')(0,null)</script>'));
  await page.evaluate(() => {
    const w = window as any;
    const api = w.napplet.neighbor;
    w.online = false;
    api.list = async () => Array.from({ length: 9 }, (_, i) => ({
      id: 'room'+i, name: i === 8 ? 'nearby' : 'Club '+(i+1), autoAccept: i === 8,
      address: 'neighborhood://group'+i, reachable: Number(w.online),
    }));
    api.peers = async (id: string) => [{ id, address: id === 'room8' ? 'neighborhood://peer0' : 'neighborhood://p'+id, reachable: true, link: 'proximity' }];
    w.sent = [];
    w.deliver = (event: any, opts: any) => {
      w.sent.push(opts);
      return { ok: true, relays: { [opts.relays[0]]: true } };
    };
  });
  await act(page, 'near');
  await expect(page.getByText(/Connect both phones/)).toBeVisible();
  await page.evaluate(() => { for (let i=0; i<18; i++) (window as any).toggle(true); });
  await expect(page.locator('[data-act^="choose:"]:visible')).toHaveCount(1);
  await expect(page.locator('[data-act="choose:0"]')).toContainText('Nearby');
  await page.getByText('Other connections (8)').click();
  await expect(page.getByText('Club 1', {exact: true})).toBeVisible();
  expect(await page.evaluate(() => (window as any).sent)).toEqual([]);
  await act(page, 'choose:0');
  await expect.poll(() => page.evaluate(() => (window as any).sent)).toEqual([{relays: ['neighborhood://peer0'], toOutbox: false}]);
});
