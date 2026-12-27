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

/** Two guests on shells that ask once per link and then sign short messages without asking again. */
async function twoPhones(page: Page) {
  const other = await page.context().newPage();
  const pages = [page, other];
  const phones = pages.map(() => ({ asked: 0, sent: 0, allowed: false, stored: [] as any[], types: [] as string[] }));
  const online = { value: true, refuse: false };
  let serial = 0;
  for (const [i, p] of pages.entries()) {
    const route = 'neighborhood://peer' + i;
    await p.exposeFunction('stored', () => phones[i]!.stored);
    await p.exposeFunction('deliver', async (event: any, options: any) => {
      expect(options).toEqual({ relays: [route], toOutbox: false });
      expect(event.content).not.toContain('neighborhood:');
      if (!online.value) return { ok: false, relays: {}, error: 'revoked' };
      if (online.refuse) return { ok: false, error: 'publish denied' };
      const phone = phones[i]!;
      if (!phone.allowed || phone.sent === 120 || Buffer.byteLength(event.content) > 4096) {
        phone.asked++;
        phone.sent = 0;
        phone.allowed = true;
      }
      phone.sent++;
      phone.types.push(JSON.parse(event.content).type);
      const signed = { ...event, id: (++serial).toString(16).padStart(64, '0'), pubkey: (i ? 'b' : 'a').repeat(64) };
      phones[1 - i]!.stored.push(signed);
      await pages[1 - i]!.evaluate((e) => (window as any).readEvent?.({ event: e }), signed);
      // A session approval returns the ID without the signed event.
      return { ok: traces.published.ok, eventId: signed.id, relays: { [route]: true } };
    });
    await mount(
      p,
      html.replace(
        '<head>',
        '<head><script>(' + mock.toString() + ')(' + i + ',' + JSON.stringify(traces.storageMissing.value) + ')</script>',
      ),
    );
  }
  return {
    other,
    pages,
    phones,
    refuse: (value: boolean) => (online.refuse = value),
    async link(value: boolean) {
      online.value = value;
      // The shell drops the approval with the link.
      if (!value) for (const phone of phones) phone.allowed = false;
      for (const p of pages) await p.evaluate((x) => (window as any).toggle?.(x), value);
    },
    async start(clock: string, cup = false) {
      for (const p of pages) await act(p, 'near');
      for (const p of pages) await expect(p.locator('#settings')).toBeVisible();
      await page.locator('select[name=clock]').selectOption(clock);
      if (cup) await act(page, 'cup:1');
      await page.locator('#settings .primary').click();
      await act(other, 'accept');
      for (const p of pages) await expect(p.locator('.live')).toBeVisible();
    },
  };
}
const piece = (p: Page, square: string, label: RegExp) =>
  expect(p.locator('[data-act="sq:' + square + '"]')).toHaveAttribute('aria-label', label);

test('two phones play a whole game on one approval each, without a mention of signing', async ({ page }) => {
  const { other, pages, phones, start } = await twoPhones(page);
  await start('3+2');
  await act(page, 'board:1');
  await expect(style(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(style(other, 0)).toHaveAttribute('aria-pressed', 'true');
  const quietly = async () => {
    for (const p of pages) {
      await expect(p.locator('.bulletin')).toHaveCount(0);
      await expect(p.locator('.notice')).toHaveCount(0);
      expect(await p.locator('#app').innerText()).not.toMatch(/sign|approv|ready|confirm|code/i);
    }
  };
  // Play through castling, then resign.
  const game = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 c1g5 h7h6 g5h4 g7g5 h4g3 d7d6 b1c3 a7a6 d1d2 c8g4 e1c1 d8d7'.split(' ');
  for (const [i, m] of game.entries()) {
    await move(pages[i % 2]!, m);
    await piece(pages[1 - (i % 2)]!, m.slice(2), i % 2 ? /Black/ : /White/);
    await quietly();
  }
  for (const p of pages) await expect(p.getByText(/Bxh4|Qd7/).first()).toBeVisible();
  await act(page, 'options');
  await act(page, 'resign');
  await act(page, 'confirm');
  await expect(other.getByText('You win')).toBeVisible();
  expect(phones.map((x) => x.asked)).toEqual([1, 1]);
  // One message per move, plus a short introduction. No acknowledgements.
  for (const phone of phones) expect(phone.types.filter((t) => t === 'move')).toHaveLength(10);
  for (const phone of phones) expect(phone.sent).toBeLessThanOrEqual(15);

  // The other player accepts the rematch. Signing approval still stands.
  await act(page, 'rematch');
  await act(other, 'accept');
  for (const p of pages) await expect(p.locator('.live')).toBeVisible();
  await move(other, 'd2d4');
  await piece(page, 'd4', /White pawn/);
  expect(phones.map((x) => x.asked)).toEqual([1, 1]);
});

test('a dropped link freezes the clocks and play carries on by itself', async ({ page }) => {
  const { other, pages, link, start } = await twoPhones(page);
  await start('5+0');
  await move(page, 'e2e4');
  await piece(other, 'e4', /White pawn/);
  await link(false);
  for (const p of pages) {
    await expect(p.getByText(/The clocks are stopped/)).toBeVisible();
    await expect(p.locator('.live')).toBeVisible();
  }
  const clock = other.locator('[data-time="1"]:visible');
  const stopped = await clock.innerText();
  await other.waitForTimeout(1300);
  await expect(clock).toHaveText(stopped);
  await sq(other, 'e7');
  await expect(other.locator('.target')).toHaveCount(0);
  await link(true);
  for (const p of pages) await expect(p.locator('.bulletin')).toHaveCount(0);
  expect(await page.locator('#app').innerText()).not.toMatch(/ready/i);
  await move(other, 'e7e5');
  await piece(page, 'e5', /Black pawn/);
  await expect(page.locator('[data-time="0"]:visible')).toHaveText(/04:5/);
  // Pause is the only thing that stops a connected game. Either player can resume it.
  await act(page, 'pause');
  for (const p of pages) await expect(p.getByText('Game paused.')).toBeVisible();
  await act(other, 'release');
  for (const p of pages) await expect(p.locator('.bulletin')).toHaveCount(0);
  await move(page, 'd2d4');
  await piece(other, 'd4', /White pawn/);
});

test('an untimed move made while disconnected arrives after the phones reconnect', async ({ page }) => {
  const { other, pages, link, start } = await twoPhones(page);
  await start('Untimed');
  await expect(page.locator('[data-act="pause"]')).toHaveCount(0);
  await link(false);
  await expect(page.getByText(/continues when the phones reconnect/)).toBeVisible();
  await move(page, 'e2e4');
  await piece(page, 'e4', /White pawn/);
  await piece(other, 'e4', /empty/);
  await link(true);
  await piece(other, 'e4', /White pawn/);
  for (const p of pages) await expect(p.locator('.bulletin')).toHaveCount(0);
  await move(other, 'e7e5');
  await piece(page, 'e5', /Black pawn/);

  // Leaving is not losing. Either player can reopen the game and both boards return.
  await act(other, 'home');
  await expect(page.getByText(/to open Chessmesh|Looking for/)).toBeVisible();
  await other.waitForTimeout(1100);
  await other.locator('[data-act^="open:"]').first().click();
  for (const p of pages) await expect(p.locator('.bulletin')).toHaveCount(0);
  await move(page, 'g1f3');
  await piece(other, 'f3', /White knight/);

  // Both leave, then both choose Play nearby. The unfinished game is offered, and one tap opens it on both.
  for (const p of pages) await act(p, 'home');
  await other.waitForTimeout(1100);
  for (const p of pages) await act(p, 'near');
  await page.getByText('Continue your game').click();
  for (const p of pages) await piece(p, 'f3', /White knight/);
  await move(other, 'b8c6');
  await piece(page, 'c6', /Black knight/);
});

test('Continue compares two and three saved plies before resuming the same game on both phones', async ({ page }) => {
  const { other, pages, phones, start, link } = await twoPhones(page);
  await start('Untimed');
  await move(page, 'e2e4');
  await piece(other, 'e4', /White pawn/);
  await move(other, 'e7e5');
  await piece(page, 'e5', /Black pawn/);
  await link(false);
  await move(page, 'g1f3');
  await piece(other, 'f3', /empty/);
  await piece(page, 'f3', /White knight/);
  for (const p of pages) await act(p, 'home');
  for (const p of pages) await act(p, 'near');
  await link(true);
  for (const p of pages) {
    const shortcut = p.locator('[data-act^="resumeGame:"]');
    await expect(shortcut).toContainText('Compare saved moves');
    await expect(shortcut).not.toContainText(/[23] moves/);
  }
  for (const phone of phones) {
    const packets = phone.stored.map((e) => JSON.parse(e.content));
    const greetings = packets.filter((m) => ['hello', 'present', 'confirm'].includes(m.type));
    expect(greetings.every((m) => typeof m.data === 'string' && !m.games)).toBe(true);
    const hints = packets.filter((m) => m.type === 'saved');
    expect(hints).toHaveLength(1);
    expect(hints[0].to).toBeTruthy();
    expect(hints[0].data).toEqual([[expect.stringMatching(/^[a-f0-9]{24}$/), expect.any(Number)]]);
    expect(phone.asked).toBe(2);
  }
  // The player whose phone missed the last move can resume without duplicating it.
  await other.getByText('Continue your game').click();
  for (const p of pages) {
    await piece(p, 'f3', /White knight/);
    await expect(p.locator('.bulletin')).toHaveCount(0);
  }
  await move(other, 'b8c6');
  await piece(page, 'c6', /Black knight/);
});

test('a refused move stays on the board and is sent again only when the player asks', async ({ page }) => {
  const { other, phones, refuse, start } = await twoPhones(page);
  await start('Untimed');
  refuse(true);
  const before = phones[0]!.sent;
  await move(page, 'e2e4');
  await expect(page.getByText(/hasn’t reached/)).toBeVisible();
  await piece(page, 'e4', /White pawn/);
  await page.waitForTimeout(600);
  expect(phones[0]!.sent).toBe(before);
  refuse(false);
  await act(page, 'reconnect');
  await piece(other, 'e4', /White pawn/);
  await expect(page.locator('.bulletin')).toHaveCount(0);
});

test('a refused checkmating move can be sent from the result screen', async ({ page }) => {
  const { other, refuse, start } = await twoPhones(page);
  await start('Untimed');
  await move(page, 'f2f3');
  await move(other, 'e7e5');
  await move(page, 'g2g4');
  await piece(other, 'g4', /White pawn/);
  refuse(true);
  await move(other, 'd8h4');
  await expect(other.locator('.result')).toContainText('You win');
  await expect(page.locator('.live')).toBeVisible();
  await expect(other.getByRole('button', { name: 'Send again' })).toBeVisible();
  refuse(false);
  await act(other, 'reconnect');
  await expect(page.locator('.result')).toContainText('You lose');
  for (const p of [page, other]) {
    await expect(p.locator('.result')).toContainText('Checkmate');
    await expect(p.locator('.bulletin')).toHaveCount(0);
  }
});

test('draw offers and chat stay beside the board, and an account change closes play', async ({ page }) => {
  const { other, pages, start } = await twoPhones(page);
  await start('3+2');
  await act(page, 'options');
  await act(page, 'draw');
  await expect(other.getByText(/offers a draw/)).toBeVisible();
  await expect(other.locator('.live')).toBeVisible();
  await act(other, 'refuse');
  await expect(page.getByText('Offer declined.')).toBeVisible();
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
  await page.evaluate(() => (window as any).changeKey('d'.repeat(64)));
  await expect(page.getByText('Play nearby', { exact: true })).toBeVisible();
  await other.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await other.evaluate(() => !(window as any).readEvent && !(window as any).toggle)).toBe(true);
});

test('one-phone series continuation requires two votes', async ({ page }) => {
  const { other, pages, link, start } = await twoPhones(page);
  await start('3+2', true);
  await move(page, 'e2e4');
  await move(other, 'e7e5');
  for (const p of pages) await expect(p.locator('.notation span')).toHaveCount(2);
  await link(false);
  await act(page, 'switch');
  await act(page, 'continue');
  await act(page, 'options');
  await act(page, 'resign');
  await act(page, 'confirm');
  await page.getByRole('button', { name: 'Series', exact: true }).click();
  await expect(page.getByText(/Confirm provisional/)).toBeVisible();
  await act(page, 'syncCup');
  await link(true);
  await act(page, 'vote:Accept');
  await act(other, 'vote:Void');
  await expect(page.getByText(/Opponent chose Void/)).toBeVisible();
  await act(other, 'vote:Accept');
  for (const p of pages) await expect(p.getByText(/Play round 2/)).toBeVisible();
});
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
      list: async () => [
        { id: 'room', name: 'nearby', autoAccept: true, address: 'neighborhood://group', reachable: Number(w.online) },
      ],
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
            if (key !== 'event') return;
            w.readEvent = cb;
            // Shells replay what already arrived on this route.
            void w.stored?.().then((rows: any[]) => rows.forEach((event) => w.readEvent === cb && cb({ event })));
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

test('a burst of room changes goes straight to the one live nearby phone', async ({ page }) => {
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
  await expect(page.getByText('Connect the phones')).toBeVisible();
  await page.evaluate(() => { for (let i=0; i<18; i++) (window as any).toggle(true); });
  await expect.poll(() => page.evaluate(() => (window as any).sent)).toEqual([{relays: ['neighborhood://peer0'], toOutbox: false}]);
  await expect(page.getByText('Waiting for the other player')).toBeVisible();
  await expect(page.locator('[data-act^="choose:"]')).toHaveCount(0);
});

for (const stage of ['setup', 'result'] as const) {
  test('quiet exit from ' + stage + ' after session signing stops', async ({ page }) => {
    const { pages, phones, start } = await twoPhones(page);
    if (stage === 'setup') {
      for (const p of pages) await act(p, 'near');
      for (const p of pages) await expect(p.locator('#settings')).toBeVisible();
    } else {
      await start('Untimed');
      await act(page, 'options');
      await act(page, 'draw');
      await act(pages[1]!, 'agree');
      for (const p of pages) await expect(p.locator('.result')).toContainText('Draw agreed');
    }
    const sent = phones.map((phone) => phone.types.slice());
    for (const phone of phones) phone.allowed = false;
    for (const p of pages) {
      await act(p, stage === 'setup' ? 'back' : 'home');
      await expect(p.locator('[data-act="near"]')).toBeVisible();
      expect(await p.evaluate(() => !(window as any).readEvent && !(window as any).toggle)).toBe(true);
    }
    expect(phones.map((phone) => phone.types)).toEqual(sent);
    expect(phones.map((phone) => phone.asked)).toEqual([1, 1]);
  });
}

test('leaving a live game still stops the other clock', async ({ page }) => {
  const { other, phones, start } = await twoPhones(page);
  await start('5+0');
  await act(page, 'home');
  await expect(other.getByText(/to open Chessmesh|The clocks are stopped/)).toBeVisible();
  const clock = other.locator('[data-time="0"]:visible');
  const stopped = await clock.innerText();
  await other.waitForTimeout(1100);
  await expect(clock).toHaveText(stopped);
  expect(phones[0]!.types.filter((type) => type === 'bye')).toHaveLength(1);
});

test('a rematch requested after a quiet exit reaches the player who reopens Nearby', async ({ page }) => {
  const { other, start } = await twoPhones(page);
  await start('Untimed');
  await act(page, 'options');
  await act(page, 'resign');
  await act(page, 'confirm');
  await expect(other.locator('.result')).toContainText('You win');
  await act(other, 'home');
  await act(page, 'rematch');
  await expect(page.getByText('Cancel challenge')).toBeVisible();
  // A new greeting must be newer than the previous handshake, in whole seconds.
  await other.waitForTimeout(1100);
  await act(other, 'near');
  await act(other, 'accept');
  await move(other, 'd2d4');
  await piece(page, 'd4', /White pawn/);
});
