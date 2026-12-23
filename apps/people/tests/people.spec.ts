import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { accentFills, contrastOf } from '@napplets/family-kit/testing';
import { installPeopleHost, peoplePhotos } from '../../../gallery/people-host.js';
import { retain, encodeHistory, decodeHistory } from '../src/model.js';
const file = (path: string) => readFileSync(new URL('../' + path, import.meta.url));
const html = file('dist/index.html').toString();
const key = (i: number) => i.toString(16).padStart(64, '0');
const run = (p: Page, expr: string) => p.evaluate('((d)=>{' + expr + '})(window.peopleDemo)');
const btn = (p: Page, name: string | RegExp) =>
  p.getByRole('button', { name, exact: typeof name === 'string' });
const click = (p: Page, name: string | RegExp) => btn(p, name).first().click({ timeout: 4500 });
const status = (p: Page, text: string) => expect(p.getByRole('status')).toContainText(text);
const open = async (p: Page, sample = {}, init = '') => {
  await p.route('https://people.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: html.replace(
        '<head>',
        () =>
          '<head><script>(' +
          installPeopleHost.toString() +
          ')(' +
          JSON.stringify(sample) +
          ');' +
          init +
          '</script>',
      ),
    }),
  );
  await p.goto('https://people.test/');
};
async function pack(p: Page) {
  await click(p, 'Discover');
  await click(p, /Coastal photographers/);
  await expect(p.getByText(/4 already followed/)).toBeVisible();
}
async function one(p: Page) {
  await open(p);
  await pack(p);
  await click(p, /Select Mira/);
  await click(p, 'Review 1 follow');
}
const approve = (p: Page) => click(p, 'Continue to approval');
const writes = (p: Page) => run(p, "return d.calls.filter(c=>c[0]==='follow'||c[0]==='unfollow')");
test('manifest and artwork hashes', () => {
  const manifest = JSON.parse(file('dist/.nip5a-manifest.json').toString());
  for (const [path, k] of [
    ['dist/index.html', 'x'],
    ['artwork/people.png', 'icon'],
    ['artwork/members.png', 'screenshot'],
  ]) {
    expect(manifest.tags.find((t) => t[0] === k)?.[1]).toBe(
      (k === 'screenshot' ? 'x ' : '') + createHash('sha256').update(file(path)).digest('hex'),
    );
  }
  expect(html).not.toContain('peopleDemo');
});
test('three additions, declined handoff and approval, exact undo', async ({ page: p }) => {
  await open(p);
  await pack(p);
  await click(p, 'Recent posts');
  await expect(p.getByText(/Low tide/)).toBeVisible();
  await click(p, 'Members');
  await click(p, /Select Mira/);
  await click(p, /Select Sam/);
  await click(p, /June Lau.*@/);
  await click(p, 'Full profile');
  await status(p, 'Profile not opened');
  expect(await run(p, "return d.calls.find(c=>c[0]==='open')[1]")).toEqual([
    'napplet:profile/open',
    { payload: { pubkey: key(17) } },
  ]);
  await click(p, 'Select');
  await click(p, '← Members');
  await click(p, 'Review 3 follows');
  await expect(p.getByText(/As Alex Stone/)).toBeVisible();
  expect(await writes(p)).toEqual([]);
  await run(p, 'd.deny=true');
  await approve(p);
  await status(p, 'cancelled');
  expect(await run(p, 'return d.follows().length')).toBe(14);
  await run(p, 'd.deny=false');
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, 'return d.follows()')).toEqual(
    Array.from({ length: 17 }, (_, i) => key(i + 1)),
  );
  await expect(btn(p, /Select Mira/)).toHaveCount(0);
  await click(p, /Mira Vale.*@/);
  await click(p, 'Unfollow');
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, 'return d.follows()')).toEqual([
    ...Array.from({ length: 14 }, (_, i) => key(i + 1)),
    key(16),
    key(17),
  ]);
  expect(await run(p, 'return d.current().content')).toBe('preserve');
  expect(await run(p, 'return d.current().tags.slice(0,15)')).toEqual(
    await run(p, 'return d.events.filter(e=>e.kind===3&&e.pubkey===d.owner).at(-1).tags'),
  );
});
test('lost receipt and stale read never replay a write', async ({ page: p }) => {
  await one(p);
  await run(p, 'd.lost=true');
  await approve(p);
  await status(p, 'uncertain');
  await click(p, 'Check again');
  await status(p, 'uncertain');
  await run(p, 'd.stale=null');
  await click(p, 'Check again');
  await status(p, 'Following updated');
  expect(await writes(p)).toHaveLength(1);
});
test('pack edition and basis are checked before every approval', async ({ page: p }) => {
  await one(p);
  await run(p, 'd.edition(d.pack.slice(1))');
  await approve(p);
  await status(p, 'Pack updated');
  await expect(btn(p, /Select Mira/)).toHaveCount(0);
  await click(p, /Select Sam/);
  await click(p, 'Review 1 follow');
  await run(p, 'd.replace([...d.initial,d.key(50)])');
  await approve(p);
  await status(p, 'Following changed');
  expect(await writes(p)).toEqual([]);
});
test('subscribed edition changes are separate, explicit decisions', async ({ page: p }) => {
  await open(p);
  await pack(p);
  await click(p, 'Subscribe to changes');
  await expect(btn(p, 'Unsubscribe')).toBeVisible();
  await run(p, 'd.edition([...d.pack.slice(5),...d.range(40,10)])');
  await click(p, '← Discover');
  await click(p, 'Groups');
  await click(p, /10 added/);
  await click(p, /Review pack updates/);
  await expect(p.getByText('Removed · 5')).toBeVisible();
  await p.locator('.pick').first().click();
  await p.locator('.pick').nth(1).click();
  await click(p, 'Review 2 follows');
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, 'return d.follows().slice(14)')).toEqual([key(40), key(41)]);
});
for (const bulk of [false, true])
  test(
    bulk ? 'twenty in one approval' : 'sixteen approved, four declined then retried',
    async ({ page: p }) => {
      await open(p);
      await pack(p);
      for (const b of await p.locator('.pick').all()) await b.click();
      await click(p, 'Review 20 follows');
      if (bulk) await p.getByRole('checkbox').check();
      else await run(p, 'd.declineAt=2');
      await approve(p);
      if (!bulk) {
        await status(p, 'cancelled');
        await expect(p.getByText('16 of 20 changes observed')).toBeVisible();
        await run(p, 'd.declineAt=0');
        await approve(p);
      }
      await status(p, 'Following updated');
      expect(await run(p, "return d.calls.filter(c=>c[0]==='follow').map(c=>c[1].length)")).toEqual(
        bulk ? [20] : [16, 4, 4],
      );
      expect(await run(p, 'return new Set(d.follows()).size')).toBe(34);
    },
  );
test('23 partial keys never replace 1500, selective restore preserves three additions', async ({
  page: p,
}) => {
  await open(p, { size: 1500 });
  await expect(p.getByText('Ari Chen')).toBeVisible();
  await run(p, 'd.partial=true;d.replace(d.initial.slice(0,23))');
  await click(p, 'Refresh');
  await expect(p.getByText(/Changes paused/)).toBeVisible();
  expect(
    await run(p, "return JSON.parse(d.memory.get('people.1.'+d.owner+'.history')).rows.length"),
  ).toBe(1);
  await run(p, 'd.partial=false;d.replace([...d.initial.slice(5),...d.range(5001,3)])');
  await click(p, /Retry/);
  await click(p, 'Review');
  await click(p, /Your list changed/);
  await expect(p.getByText('Added · 3')).toBeVisible();
  await click(p, /Select Ari/);
  await click(p, /Select Becca/);
  await click(p, 'Review 2 restores');
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, 'return d.follows().length')).toBe(1500);
  expect(await run(p, 'return d.follows().slice(-5)')).toEqual([5001, 5002, 5003, 1, 2].map(key));
});
test('private data and secret-shaped input stay out of requests', async ({ page: p }) => {
  await open(p);
  await pack(p);
  await click(p, /Sam Ito.*@/);
  await click(p, 'Private details');
  await p.getByLabel('Nickname').fill('quiet-secret');
  await click(p, 'Save contact');
  await click(p, 'Groups');
  await click(p, /Coast walks/);
  await click(p, 'New group');
  await p.getByLabel('Group name').fill('private-walks');
  await click(p, 'Create group');
  await expect(p.getByText(/Remove from group/)).toHaveCount(2);
  await run(p, 'd.change(d.second)');
  await expect(p.getByText(/private-walks/)).toHaveCount(0);
  await run(p, 'd.change(d.owner)');
  await click(p, 'Following');
  await p.getByPlaceholder('Find a person').fill('quiet-secret');
  await expect(p.getByText('Sam Ito')).toBeVisible();
  await click(p, 'Discover');
  await p.getByRole('searchbox').fill('nsec1notarealkey');
  await status(p, 'Private keys');
  expect(await run(p, 'return JSON.stringify(d.calls)')).not.toMatch(
    /private-walks|quiet-secret|nsec1/,
  );
  expect(await run(p, 'return JSON.stringify([...d.memory])')).not.toContain('nsec1');
  expect(await writes(p)).toEqual([]);
});
test('read-only selectors and stale reverse matches', async ({ page: p }) => {
  await open(p, { readOnly: true });
  await click(p, 'Followers');
  await expect(p.getByText(/Coverage may be incomplete/)).toBeVisible();
  await expect(p.getByText('Ari Chen')).toBeVisible();
  await expect(p.getByText('Yuri Hill')).toHaveCount(0);
  await click(p, '← Following');
  await pack(p);
  await expect(p.getByText(/Read only/)).toBeVisible();
  await expect(btn(p, /Review 1/)).toHaveCount(0);
});
test('retention, month boundaries, pinned copies, large dictionary', () => {
  const now = Date.UTC(2026, 11, 12),
    day = 86400000;
  const rows = [0, 26, 29, 31, 66, 67, 400, 430].map((age, i) => ({
    id: key(i),
    time: now - age * day,
    pin: age === 430,
    keys: [key(i)],
  }));
  const saved = retain(rows, now);
  expect(saved.map((r) => r.id)).toEqual([0, 1, 2, 4, 7].map(key));
  saved[0].keys = Array.from({ length: 5000 }, (_, i) => key(i));
  const data = encodeHistory(saved);
  expect(data.length).toBeLessThan(262144);
  expect(decodeHistory(data)).toEqual(saved);
  expect(() => decodeHistory('{"keys":"bad"}')).toThrow();
});
test('identity trace projection and late replies after teardown', async ({ page: p }) => {
  // Lean reference-shell 7fa21cd5, identity step 3 and identity-teardown steps 3–6.
  const trace = { signedOut: '', lateOutputs: [] };
  await open(p, {}, 'peopleDemo.change("");');
  await expect(p.getByText(/Sign in through/)).toBeVisible();
  expect(await p.evaluate('window.napplet.identity.getPublicKey()')).toBe(trace.signedOut);
  await run(
    p,
    'window.napplet.identity.getFollows=()=>new Promise(r=>d.complete=r);d.change(d.owner)',
  );
  await expect.poll(() => run(p, 'return !!d.complete')).toBe(true);
  await run(p, 'd.change("");d.complete([d.key(1)])');
  await expect(p.getByText(/Sign in through/)).toBeVisible();
  expect(await p.locator('.person').allTextContents()).toEqual(trace.lateOutputs);
  expect(await writes(p)).toEqual([]);
});
test('responsive and large-text frame, no page overflow', async ({ page: p }) => {
  await open(p);
  await pack(p);
  await click(p, /Select Mira/);
  for (const [width, height] of [
    [200, 160],
    [360, 690],
    [540, 450],
    [820, 600],
    [1140, 740],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(
      (size) => (document.documentElement.style.fontSize = size),
      width === 360 ? '200%' : '100%',
    );
    expect(
      await p.evaluate(() =>
        Array.from(document.querySelectorAll('html,.content,.intro,.directory')).every(
          (e) => e.scrollWidth <= e.clientWidth + 1,
        ),
      ),
    ).toBe(true);
  }
  await click(p, 'Review 1 follow');
  await click(p, 'Cancel');
  expect(await writes(p)).toEqual([]);
});
test('five thousand enriched follows, exact removal and selective restore in a capable host', async ({
  page: p,
}) => {
  await open(p, { size: 5000 });
  const search = p.getByPlaceholder('Find a person');
  await search.fill(key(5000));
  await p.locator('.person').click();
  await click(p, 'Unfollow');
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, `
    const original = d.events.filter(e => e.kind === 3 && e.pubkey === d.owner).at(-1);
    return d.current().content === original.content &&
      JSON.stringify(d.current().tags) === JSON.stringify(original.tags.slice(0, -1));
  `)).toBe(true);
  await click(p, '← Following');
  await run(p, `
    const added = ['p', d.key(6000), 'wss://new.example.invalid', 'new friend'];
    d.emit(d.owner, 3, [...d.current().tags, added], 'updated elsewhere');
  `);
  await click(p, 'Refresh');
  await click(p, 'Review');
  await click(p, /Following history/);
  await btn(p, /5000 follows/).last().click();
  await expect(p.getByText('Added · 1')).toBeVisible();
  await click(p, /Select /);
  await click(p, 'Review 1 restore');
  await expect(p.getByText(/relay hints and petnames/)).toBeVisible();
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, `
    const before = d.events.filter(e => e.kind === 3 && e.pubkey === d.owner)[1];
    return d.current().content === 'updated elsewhere' &&
      JSON.stringify(d.current().tags) === JSON.stringify([...before.tags, ['p', d.key(5000)]]);
  `)).toBe(true);
  expect(await writes(p)).toEqual([
    ['unfollow', [key(5000)], key(101)],
    ['follow', [key(5000)], key(101)],
  ]);
});
test('QR fallback, public references, address and explicit relay', async ({ page: p }) => {
  await open(p);
  await click(p, 'Discover');
  for (const prefix of ['npub1', 'nprofile1']) {
    await p.getByRole('searchbox').fill(prefix + key(15));
    await click(p, 'Search');
    await expect(p.getByRole('heading', { name: 'Mira Vale' })).toBeVisible();
    await click(p, '← Discover');
  }
  await p.getByText('Public search options').click();
  await p.getByLabel(/Search relay/).fill('wss://search.example.org');
  await run(
    p,
    'const q=window.napplet.outbox.query;window.napplet.outbox.query=async(f,o)=>{if(f[0].search)d.route=o.relays;return q(f,o)}',
  );
  await p.getByRole('searchbox').fill('mira@coast.example');
  await click(p, 'Search');
  await expect(btn(p, /Mira Vale.*Unverified|Mira Vale.*@/)).toBeVisible();
  expect(await run(p, 'return d.route')).toEqual(['wss://search.example.org']);
  expect(await writes(p)).toEqual([]);
});
test('periods use observed posts only and cancellation keeps all follows', async ({ page: p }) => {
  await open(p);
  await click(p, 'Review');
  for (const [period, count] of [
    [3, 3],
    [6, 2],
    [12, 1],
  ]) {
    await click(p, period + ' months');
    await expect(p.locator('.pick')).toHaveCount(count);
    if (count === 3) {
      for (const b of await p.locator('.pick').all()) await b.click();
      await click(p, 'Review 3 unfollows');
      await click(p, 'Cancel');
    }
    await click(p, '← Review');
  }
  await click(p, /No follow back seen/);
  await expect(btn(p, /Yuri Hill.*@/)).toBeVisible();
  expect(await writes(p)).toEqual([]);
});
test('quota failure keeps the last readable snapshot', async ({ page: p }) => {
  await open(p);
  await expect(p.getByText('Ari Chen')).toBeVisible();
  const original = await run(p, "return d.memory.get('people.1.'+d.owner+'.history')");
  await run(p, 'd.quota=true;d.replace(d.initial.slice(2))');
  await click(p, 'Refresh');
  await expect(p.getByText(/History could not be saved/)).toBeVisible();
  expect(await run(p, "return d.memory.get('people.1.'+d.owner+'.history')")).toBe(original);
});
test('review is withdrawn on identity change', async ({ page: p }) => {
  await one(p);
  await run(p, 'd.change(d.second)');
  await expect(btn(p, 'Continue to approval')).toHaveCount(0);
  await expect(p.getByText('No follows yet.')).toBeVisible();
  expect(await writes(p)).toEqual([]);
});
test('an unrelated tag change interrupts the next batch', async ({ page: p }) => {
  await open(p);
  await pack(p);
  for (const b of await p.locator('.pick').all()) await b.click();
  await click(p, 'Review 20 follows');
  await run(
    p,
    'const c=window.napplet.common;const follow=c.follow;c.follow=async(...xs)=>{const r=await follow(...xs);d.current().tags.shift();return r}',
  );
  await approve(p);
  await status(p, 'Other follow-list details changed');
  expect(await writes(p)).toHaveLength(1);
});
test('public creation requires a separate title and no private group metadata', async ({
  page: p,
}) => {
  await open(p);
  await click(p, 'Groups');
  await click(p, /Coast walks/);
  await click(p, 'Recent posts');
  await expect(p.getByText(/Low tide/)).toBeVisible();
  await click(p, 'Create follow pack');
  await expect(p.getByLabel('Public title')).toHaveValue('');
  await p.getByLabel('Public title').fill('Public sample');
  await approve(p);
  await status(p, 'Public creation approved');
  const args = await run(p, "return d.calls.find(c=>c[0]==='list')");
  expect(args[1].kind).toBe(39089);
  expect(args[2].map((item) => item.value)).toEqual([3, 4, 15].map(key));
  expect(JSON.stringify(args)).not.toMatch(/Coast walks|nickname|favourite/);
  expect(await writes(p)).toEqual([]);
});
test('ten thousand keys remain searchable when images and late names are unavailable', async ({
  page: p,
}) => {
  await open(p, { size: 10000 });
  const term = p.getByPlaceholder('Find a person');
  await term.fill(key(10000));
  await expect(p.locator('.person')).toHaveCount(1);
  await p.locator('.person').click();
  await p.getByText('Public key and actions').click();
  await expect(p.getByLabel('Public key', { exact: true })).toHaveValue(key(10000));
  expect(await writes(p)).toEqual([]);
});

const holdProfiles = (id: number) => `
  (() => {
    const d = window.peopleDemo;
    const query = window.napplet.outbox.query;
    const gate = new Promise(resolve => d.releaseProfiles = resolve);
    window.napplet.outbox.query = async (filters, options) => {
      const f = filters[0];
      if (f.kinds[0] === 0 && f.authors?.includes(d.key(${id}))) {
        d.held = f.authors;
        await gate;
      }
      return query(filters, options);
    };
  })();`;
const person = (p: Page, id: number) => p.locator('.person[data-focus="' + key(id) + '"]');

test('visible keys precede names and later pages keep the selected button while filling in', async ({ page: p }) => {
  await open(p, {}, `
    peopleDemo.edition(peopleDemo.range(15, 64));
    peopleDemo.profile(peopleDemo.key(47), 'Reef Shore', '');
    ${holdProfiles(47)}`);
  await click(p, 'Discover');
  await click(p, /Coastal photographers/);
  await click(p, 'Show more');
  await expect(p.locator('.person')).toHaveCount(64);
  await expect.poll(() => run(p, 'return !!d.held')).toBe(true);
  await expect(person(p, 47)).toContainText('00000000…00002f');
  const pick = p.locator('[data-select="' + key(47) + '"]');
  await pick.click();
  await expect(btn(p, 'Review 1 follow')).toBeEnabled();
  const chosen = await pick.elementHandle();
  await run(p, 'd.releaseProfiles()');
  await expect(person(p, 47)).toContainText('Reef Shore');
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  expect(await chosen.evaluate((element) => element.isConnected)).toBe(true);
  await click(p, 'Review 1 follow');
  await expect(person(p, 47)).toContainText('Reef Shore');
  expect(await writes(p)).toEqual([]);
});

test('large directories prioritise visible keys and discard late names on account change', async ({ page: p }) => {
  await open(p, { size: 5000 }, holdProfiles(1));
  await expect(person(p, 1)).toContainText('00000000…000001');
  await expect.poll(() => run(p, 'return !!d.held')).toBe(true);
  expect(await run(p, 'return d.held.length')).toBeLessThan(32);
  expect(await run(p, "return d.calls.some(([type,f])=> type==='query' && f[0].authors?.includes(d.key(32)))")).toBe(false);
  await run(p, 'd.change(d.second); d.releaseProfiles();');
  await expect(p.getByText('No follows yet.')).toBeVisible();
  await expect(p.locator('.person')).toHaveCount(0);
  await expect(p.getByText('Ari Chen')).toHaveCount(0);
  expect(await writes(p)).toEqual([]);
});

test('the saved reading key survives a delayed check and new follows above it', async ({ page: p }) => {
  await open(p, { size: 160 });
  await click(p, 'Show more');
  await person(p, 43).evaluate((row) => {
    const body = row.closest('.content')!;
    body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top + 8;
  });
  const offset = () => person(p, 43).evaluate((row) =>
    row.getBoundingClientRect().top - row.closest('.content')!.getBoundingClientRect().top);
  const before = await offset();
  await expect.poll(() => run(p, "return JSON.parse(d.memory.get('people.1.'+d.owner+'.view') || '{}').place?.key")).toBe(key(43));
  await run(p, `
    const query = window.napplet.outbox.query;
    const gate = new Promise(resolve => d.resume = resolve);
    window.napplet.outbox.query = async (filters, options) => {
      if (filters[0].kinds[0] === 3 && filters[0].authors?.includes(d.owner)) await gate;
      return query(filters, options);
    };
    d.replace([...d.range(700, 4), ...d.initial]);
    d.change(d.owner);
  `);
  await expect(p.getByText(/Showing older information/)).toBeVisible();
  await expect(btn(p, /Retry/)).toHaveCount(0);
  await expect.poll(async () => Math.abs(await offset() - before)).toBeLessThan(2);
  await run(p, 'd.resume()');
  await expect(btn(p, 'Show 4 new above')).toBeVisible();
  await expect.poll(async () => Math.abs(await offset() - before)).toBeLessThan(2);
  await click(p, 'Show 4 new above');
  await expect(person(p, 700)).toBeInViewport();
  expect(await writes(p)).toEqual([]);
});

test('a saved follow never enables an edit during a partial refresh', async ({ page: p }) => {
  await open(p);
  await expect(person(p, 1)).toContainText('Ari Chen');
  await run(p, `
    const query = window.napplet.outbox.query;
    const gate = new Promise(resolve => d.finish = resolve);
    window.napplet.outbox.query = async (filters, options) => {
      if (filters[0].kinds[0] !== 3 || !filters[0].authors?.includes(d.owner))
        return query(filters, options);
      await gate;
      return { ...await query(filters, options), incomplete: true };
    };
    d.change(d.owner);
  `);
  await expect(p.getByText(/Showing older information/)).toBeVisible();
  await person(p, 1).click();
  await expect(p.getByRole('heading', { name: 'Ari Chen' })).toBeVisible();
  await expect(btn(p, 'Unfollow')).toHaveCount(0);
  await run(p, 'd.finish()');
  await expect(p.getByText(/Showing older information/)).toHaveCount(0);
  await click(p, '← Following');
  await expect(p.getByText(/Changes paused/)).toBeVisible();
  await person(p, 1).click();
  await expect(p.getByRole('heading', { name: 'Ari Chen' })).toBeVisible();
  await expect(btn(p, 'Unfollow')).toHaveCount(0);
  expect(await writes(p)).toEqual([]);
});

test('refresh keeps the next visible key when the first disappears and thousands arrive above', async ({ page: p }) => {
  await open(p, { size: 80 });
  await expect(person(p, 1)).toContainText('Ari Chen');
  await person(p, 13).evaluate((row) => {
    const body = row.closest('.content')!;
    body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top + 4;
  });
  const offset = () => person(p, 14).evaluate((row) =>
    row.getBoundingClientRect().top - row.closest('.content')!.getBoundingClientRect().top);
  const before = await offset();
  await run(p, 'd.replace([...d.range(200, 5000), ...d.initial.filter(k => k !== d.key(13))])');
  await btn(p, 'Refresh').evaluate((button: HTMLButtonElement) => button.click());
  await expect(btn(p, 'Show earlier')).toBeVisible();
  expect(await p.locator('.person').count()).toBeLessThanOrEqual(96);
  expect(Math.abs(await offset() - before)).toBeLessThan(2);
  await expect(person(p, 13)).toHaveCount(0);
  expect(await writes(p)).toEqual([]);
});

test('checking an address asks only its domain and requires the exact public profile', async ({ page: p }) => {
  await open(p, {}, `
    const d = window.peopleDemo;
    const id = '${key(15)}';
    d.lookups=[];
    const event=d.events.find(e=>e.pubkey===id && e.kind===0);
    event.content=JSON.stringify({...JSON.parse(event.content),nip05:'mira@coast.example.org'});
    window.napplet.resource.bytes=async url=>{
      if(!url.includes('/.well-known/')) throw Error('No photo');
      d.lookups.push(url);
      return new Blob([JSON.stringify({names:{mira:d.match?id:'${key(3)}'},relays:{[id]:['wss://untrusted.example.net']}})]);
    };`);
  await click(p,'Discover');
  const input=p.getByRole('searchbox');
  for(const value of ['mira@127.0.0.1','mira@coast.example.org/path','mira@local','mira@coast.example.org#x']){
    await input.fill(value);
    await expect(btn(p,/Check mira with/)).toHaveCount(0);
  }
  await input.fill('mira@coast.example.org');
  const check='Check mira with coast.example.org';
  await expect(btn(p,check)).toBeVisible();
  expect(await run(p,'return d.lookups')).toEqual([]);
  await click(p,check);
  await status(p,'Could not confirm this address');
  await run(p,'d.match=true');
  await click(p,check);
  await expect(p.getByText(/domain and the public profile agree/)).toBeVisible();
  await expect(btn(p,/Mira Vale/).first()).toBeVisible();
  expect(await run(p,'return d.lookups')).toEqual(Array(2).fill('https://coast.example.org/.well-known/nostr.json?name=mira'));
  expect(await writes(p)).toEqual([]);
});

test('names remain local by default and survive a selected search relay failure', async ({ page: p }) => {
  await open(p);
  await expect(btn(p,/Mira Vale|Alex Stone|Lake/).first()).toBeVisible();
  await run(p,`
    d.routes=[];
    const q=window.napplet.outbox.query;
    window.napplet.outbox.query=async(f,o)=>{
      if(f[0].search){d.routes.push(o.relays);throw Error('offline');}
      return q(f,o);
    }`);
  await click(p,'Discover');
  await p.getByRole('searchbox').fill('Lake');
  await click(p,'Search');
  await expect(p.getByText(/Only loaded profiles/)).toBeVisible();
  await expect(btn(p,/Lake/).first()).toBeVisible();
  expect(await run(p,'return d.routes')).toEqual([]);
  await click(p,'← Discover');
  await p.getByText('Public search options').click();
  await click(p,'search.nos.today');
  await expect(p.getByLabel(/Search relay/)).toHaveValue('wss://search.nos.today');
  await p.getByRole('searchbox').fill('Lake');
  await click(p,'Search');
  await expect(p.getByText(/Search incomplete/)).toBeVisible();
  await expect(btn(p,/Lake/).first()).toBeVisible();
  expect(await run(p,'return d.routes')).toEqual([['wss://search.nos.today']]);
  expect(await writes(p)).toEqual([]);
});

test('private group preview does not transfer keys even with a preferred profile reader', async ({ page: p }) => {
  await open(p, {}, `
    window.peopleDemo.sent=[];
    window.napplet.intent={open:async(...args)=>window.peopleDemo.sent.push(args)};
  `);
  await click(p,'Groups');
  await click(p,/Coast walks/);
  await expect(p.getByText(/Private feed handoff unavailable/)).toBeVisible();
  await click(p,'Recent posts');
  await expect(p.getByText(/Low tide/)).toBeVisible();
  expect(await run(p,'return d.sent')).toEqual([]);
  expect(await run(p,'return JSON.stringify(d.calls)')).not.toContain('Coast walks');
  expect(await writes(p)).toEqual([]);
});

test('without Resource, address checks stay off and an explicit profile search still works', async ({ page:p }) => {
  await open(p, {}, 'delete window.napplet.resource');
  await click(p,'Discover');
  const search=p.getByRole('searchbox');
  await search.fill('mira@coast.example.org');
  await expect(btn(p,/Check mira with/)).toHaveCount(0);
  await search.fill('Mira Vale');
  await p.getByText('Public search options').click();
  await click(p,'relay.ditto.pub');
  await click(p,'Search');
  await expect(btn(p,/Mira Vale/).first()).toBeVisible();
});

async function openPublicLists(p: Page) {
  await p.getByPlaceholder('Find a person').fill(key(3));
  await p.locator('.person').first().click();
  await p.getByText('Public key and actions').click();
  await click(p, 'Public lists and mutes');
}
const memberCalls = (p: Page) => run(p, "return d.calls.filter(c=>c[0].startsWith('list'))");

test('review each public membership change for a 1,000-person account', async ({ page: p }) => {
  await open(p, { size: 1000 });
  await run(p, `
    for (const kind of [30000,39089]) d.emit(d.owner,kind,
      [['d','list-'+kind],['title','Example '+kind],['p',d.key(9)],['t','keep']]);
  `);
  await openPublicLists(p);
  for (const kind of [10000,30000,39089]) {
    const add = kind===10000 ? 'Mute publicly' : 'Add to Example '+kind;
    const remove = kind===10000 ? 'Remove public mute' : 'Remove from Example '+kind;
    const ref=kind===10000 ? {kind} : {kind,identifier:'list-'+kind};
    const item={itemType:'pubkey',value:key(3),visibility:'public'};
    const count=(await memberCalls(p)).length;
    await click(p,new RegExp(add));
    await expect(p.getByLabel('Public key',{exact:true})).toHaveValue(key(3));
    expect(await memberCalls(p)).toHaveLength(count);
    await approve(p);
    await status(p,'Public change approved.');
    expect((await memberCalls(p)).at(-1)).toEqual(['list',ref,[item],{create:kind===10000}]);
    await click(p,new RegExp(remove));
    expect(await memberCalls(p)).toHaveLength(count+1);
    await approve(p);
    await status(p,'Public change approved.');
    expect((await memberCalls(p)).at(-1).slice(0,3)).toEqual(['list-remove',ref,[item]]);
    await expect(btn(p,new RegExp(add))).toBeVisible();
  }
  expect(await run(p,'return d.follows().length')).toBe(1000);
  expect(await writes(p)).toEqual([]);
});

test('a stale public membership review cannot submit on another edition', async ({ page:p }) => {
  await open(p);
  await run(p,"d.emit(d.owner,39089,[['d','sample'],['title','Summer'],['p',d.key(3)]])");
  await openPublicLists(p);
  await click(p,/Remove from Summer/);
  await run(p,"d.emit(d.owner,39089,[['d','sample'],['title','Updated'],['p',d.key(3)]])");
  await approve(p);
  await status(p,'The list changed');
  expect(await memberCalls(p)).toEqual([]);
});

test('creation stops after 16 keys and a refused batch remains reviewable', async ({ page:p }) => {
  await open(p,{},`
    const d=window.peopleDemo;
    const id='people.1.'+d.owner+'.book';
    const book=JSON.parse(d.memory.get(id));
    book.groups.walks.keys=d.range(1,20);
    d.memory.set(id,JSON.stringify(book));`);
  await click(p,'Groups');
  await click(p,/Coast walks/);
  await click(p,'Create public list');
  await p.getByLabel('Public title').fill('New set');
  await approve(p);
  await expect(p.getByText('16 approved. 4 remaining.')).toBeVisible();
  const first=(await memberCalls(p))[0];
  expect(first[2]).toHaveLength(16);
  expect(first[3]).toEqual({create:true,title:'New set'});
  expect(await memberCalls(p)).toHaveLength(1);
  await run(p, 'd.support = window.napplet.lists.supported; window.napplet.lists.supported = async () => []');
  await approve(p);
  await status(p, 'This public list is unavailable');
  expect(await memberCalls(p)).toHaveLength(1);
  await expect(p.getByText('16 approved. 4 remaining.')).toBeVisible();
  await run(p, 'window.napplet.lists.supported = d.support; d.deny = true');
  await approve(p);
  await status(p, 'Request cancelled');
  await expect(p.getByText('16 approved. 4 remaining.')).toBeVisible();
  const second=(await memberCalls(p))[1];
  expect(second[1]).toEqual(first[1]);
  expect(second[2].map((item:{value:string})=>item.value)).toEqual([17,18,19,20].map(key));
  expect(second[3]).toEqual({create:false});
  expect(JSON.stringify([first,second])).not.toContain('Coast walks');
  await run(p,'d.deny=false');
  await approve(p);
  await status(p,'Public creation approved');
  expect(await run(p,'return d.events.find(e=>e.kind===30000).tags.filter(t=>t[0]==="p").length')).toBe(20);
});

test('unsupported public operations stay hidden and a revoked list cannot be submitted', async ({ page:p }) => {
  await open(p, {}, `
    window.napplet.lists.supported=async()=>[{kind:10000,supportedItemTypes:['pubkey']}];
    const d=window.peopleDemo;
    d.emit(d.owner,30000,[['d','list'],['title','Summer']]);`);
  await openPublicLists(p);
  await expect(btn(p,/Add to Summer/)).toHaveCount(0);
  await click(p,/Mute publicly/);
  await run(p,'window.napplet.lists.supported=async()=>[]');
  await approve(p);
  await status(p,'This public list is unavailable');
  expect(await memberCalls(p)).toEqual([]);
});

test('without Relay, private groups still work and public edits stay hidden', async ({ page: p }) => {
  await open(p, {}, 'delete window.napplet.relay');
  await click(p, 'Groups');
  await click(p, /Coast walks/);
  await expect(btn(p, 'Edit members')).toBeEnabled();
  await expect(btn(p, 'Create public list')).toHaveCount(0);
  await expect(btn(p, 'Create follow pack')).toHaveCount(0);
  await expect(p.getByText(/Lists and Relay/)).toBeVisible();
  expect(await memberCalls(p)).toEqual([]);
});

test('renewal is required before the first pack request', async ({ page: p }) => {
  await open(p);
  await click(p, 'Groups');
  await click(p, /Coast walks/);
  await click(p, 'Create follow pack');
  await p.getByLabel('Public title').fill('Public pack');
  await run(p, 'delete window.napplet.relay');
  await approve(p);
  await status(p, 'Lists and Relay');
  expect(await memberCalls(p)).toEqual([]);
  await expect(p.getByLabel('Public title')).toHaveValue('Public pack');
});

test('refused mutes can be reviewed again, uncertain mutes require a fresh check', async ({ page: p }) => {
  await open(p);
  await openPublicLists(p);
  await click(p, /Mute publicly/);
  await run(p, 'd.deny = true');
  await approve(p);
  await status(p, 'Request cancelled');
  await run(p, `
    d.deny = false;
    const add = window.napplet.lists.add;
    window.napplet.lists.add = async (...args) => {
      await add(...args);
      return {ok: false, error: 'publication-result-unknown'};
    };
  `);
  await approve(p);
  await status(p, 'Check the list');
  await expect(btn(p, 'Continue to approval')).toHaveCount(0);
  await expect(btn(p, /Remove public mute/)).toBeVisible();
  expect(await memberCalls(p)).toHaveLength(2);
});

test('an unreadable receipt after creation returns to Groups without replay', async ({ page: p }) => {
  await open(p);
  await click(p, 'Groups');
  await click(p, /Coast walks/);
  await click(p, 'Create follow pack');
  await p.getByLabel('Public title').fill('Public walks');
  await run(p, `
    const add = window.napplet.lists.add;
    window.napplet.lists.add = async (...args) => {
      await add(...args);
      throw Error('Lost receipt');
    };
  `);
  await approve(p);
  await status(p, 'Check the list');
  await expect(btn(p, /Public walks/)).toBeVisible();
  await expect(btn(p, 'Continue to approval')).toHaveCount(0);
  expect(await memberCalls(p)).toHaveLength(1);
});

test('a readable list can still exceed the replacement limit', async ({ page: p }) => {
  await open(p, { size: 5000 }, `
    window.napplet.common.unfollow = async () => {
      window.peopleDemo.attempts = (window.peopleDemo.attempts || 0) + 1;
      return { ok: false, error: 'follow-list-too-large' };
    };
  `);
  await p.getByPlaceholder('Find a person').fill(key(5000));
  await p.locator('.person').click();
  await click(p, 'Unfollow');
  await approve(p);
  await status(p, 'This shell cannot publish a list this large');
  expect(await run(p, 'return d.attempts')).toBe(1);
  expect(await run(p, 'return d.follows().length')).toBe(5000);
  await click(p, 'Cancel');
  await expect(btn(p, 'Unfollow')).toBeEnabled();
});

for (const scheme of ['light', 'dark'] as const) {
  test('family controls and selection in ' + scheme, async ({ page, browserName }) => {
    await page.emulateMedia({ colorScheme: scheme });
    // Use the gallery's synthetic portraits so the listing and the tested
    // journey show the same two choices. No live account or relay is involved.
    await page.route('https://people.test/art', r => r.fulfill({ contentType: 'text/html', body: '<body></body>' }));
    await page.route('https://people.test/sample-art.png', r => r.fulfill({
      contentType: 'image/png', body: file('design/coast-journal.png'),
    }));
    await page.goto('https://people.test/art');
    const images = await page.evaluate(peoplePhotos);
    await open(page, { images });
    const check = async (view: string, expected: string[] = []) => {
      expect(await page.evaluate(accentFills), view).toEqual(expected);
      expect(await page.locator('html').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      if (process.env.PEOPLE_SHOTS) {
        await page.mouse.move(0, 0);
        await page.screenshot({ path: process.env.PEOPLE_SHOTS + '/' + browserName + '/' + view + '-' + scheme + '.png' });
      }
    };
    await expect(page.getByText('All following')).toBeVisible();
    await check('following');
    await click(page, 'Groups');
    await expect(btn(page, 'New group')).toBeVisible();
    await check('groups');
    await click(page, 'New group');
    await check('new-group', ['Create group']);
    await click(page, '← Groups');
    await click(page, 'Discover');
    await expect(btn(page, /Coastal photographers/)).toBeVisible();
    await check('discover');
    await click(page, /Coastal photographers/);
    await expect(page.locator('.banner img')).toBeVisible();
    await click(page, /Select Mira/);
    await click(page, /Select Sam/);
    for (const name of ['Mira', 'Sam']) {
      await expect(btn(page, new RegExp('Select ' + name))).toHaveAttribute('aria-pressed', 'true');
    }
    for (const name of ['mira', 'sam', 'june', 'finn']) {
      await expect(page.locator('.item img[data-url$="/' + name + '.jpg"]:not([hidden])')).toBeVisible();
    }
    await expect(page.locator('.pick').first()).toHaveCSS('height', '48px');
    await expect(page.locator('.banner')).toHaveCSS('width', '390px');
    await check('members', ['Review 2 follows']);
    await click(page, /June Lau.*@/);
    await expect(page.locator('.portrait img:not([hidden])')).toBeVisible();
    await expect(page.locator('.blur img:not([hidden])')).toBeVisible();
    await expect(page.locator('.name')).toHaveCSS('font-family', /Georgia/);
    await check('person', ['Select']);
    await click(page, '← Members');
    await click(page, 'Recent posts');
    await expect(page.getByText(/Low tide/)).toBeVisible();
    await check('posts');
    await click(page, 'Members');
    await click(page, 'Review 2 follows');
    await expect(btn(page, 'Continue to approval')).toBeVisible();
    await check('review', ['Continue to approval']);
    await click(page, 'Cancel');
    expect(await writes(page)).toEqual([]);
  });
}

test('the shell can change the theme without losing the selection', async ({ page }) => {
  await open(page, {}, `
    window.napplet.theme = {
      get: async () => ({ colors: { background: '#121212', text: '#fffafa', primary: '#ccfffe' } }),
      onChanged: (fn) => { window.changeTheme = fn; return { close() {} }; }
    };
  `);
  await pack(page);
  await click(page, /Select Mira/);
  const review = btn(page, 'Review 1 follow');
  const colors = () => review.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.color, style.backgroundColor] as const;
  });
  await expect(review).toHaveCSS('background-color', 'rgb(204, 255, 254)');
  expect(contrastOf(...await colors())).toBeGreaterThanOrEqual(4.5);
  await page.evaluate("window.changeTheme({colors:{background:'#fffafa',text:'#121212',primary:'#582222'}})");
  await expect(review).toHaveCSS('background-color', 'rgb(88, 34, 34)');
  expect(contrastOf(...await colors())).toBeGreaterThanOrEqual(4.5);
  await expect(btn(page, /Select Mira/)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await review.focus();
  await expect(review).toHaveCSS('outline-width', '3px');
  await expect(review).toHaveCSS('outline-offset', '3px');
});

test('first visit and a person without artwork keep their main actions', async ({ page }) => {
  await open(page, { size: 0 }, 'delete window.napplet.resource;');
  await expect(btn(page, 'Find people')).toBeVisible();
  expect(await page.evaluate(accentFills)).toEqual(['Find people']);
  await click(page, 'Find people');
  await click(page, /Coastal photographers/);
  await click(page, /June Lau.*@/);
  await expect(page.locator('.portrait')).toHaveText('J');
  await expect(page.locator('.banner')).toBeVisible();
  expect(await page.evaluate(accentFills)).toEqual(['Select']);
  expect(await writes(page)).toEqual([]);
});
