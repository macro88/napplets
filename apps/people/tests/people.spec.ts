import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { installPeopleHost } from '../../../gallery/people-host.js';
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
  expect(await run(p, 'return d.follows().length')).toBe(4999);
  await click(p, '← Following');
  await click(p, 'Review');
  await click(p, /Your list changed/);
  await click(p, /Select /);
  await click(p, 'Review 1 restore');
  await approve(p);
  await status(p, 'Following updated');
  expect(await run(p, 'return d.current().tags.length')).toBe(5001);
  expect(
    await run(
      p,
      'return JSON.stringify(d.current().tags)===JSON.stringify(d.events.filter(e=>e.kind===3&&e.pubkey===d.owner).at(-1).tags)',
    ),
  ).toBe(true);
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
  await p.getByLabel(/Search relay/).fill('wss://search.example');
  await run(
    p,
    'const q=window.napplet.outbox.query;window.napplet.outbox.query=async(f,o)=>{if(f[0].search)d.route=o.relays;return q(f,o)}',
  );
  await p.getByRole('searchbox').fill('mira@coast.example');
  await click(p, 'Search');
  await expect(btn(p, /Mira Vale.*Unverified|Mira Vale.*@/)).toBeVisible();
  expect(await run(p, 'return d.route')).toEqual(['wss://search.example']);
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
