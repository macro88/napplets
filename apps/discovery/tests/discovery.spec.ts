import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { naddrEncode, npubEncode } from 'nostr-tools/nip19';
import { digest, KIND } from '../src/catalog.ts';
import { clock, manifest, profile } from './fixtures.ts';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAJYAAAAwCAIAAAB8JhRGAAABHElEQVR4nO3bMQ7CQAxE0dyBnoYzhGPQc0yuRxVKhCIrWXl3xuyXTDVYbPxkREAs1/VBla7l87jc7rtFVCKCsHwEYfkIwvLRUcL36/ldQdfPM7t2mUTaS4YQQrPrmZSwoeKXN6+2w4/sOlWNH2dYGp93FwghhBBCCCGEEEIIIdQTmlc8BYcubRX4mvvPliY9ghBCCNWDghBCCNWDghBCCNWDyr8vjKfg0GVSWYfP30KWpuug9rfQ4WQQQgih+mQQQgih+mQQQjg34bB7mrYukxp5yaeeP/RX+wmXJrEr2kLz6zGJIIQQQnUEIYQQqiMIIexJ2HBXdLBLWPHsHLqyKv9fviaRfGmGDQpCCCGsQkhkG0FYPoKwfARh+WgDbPyP24XigaYAAAAASUVORK5CYII=';
const imageHash = digest(new Uint8Array(Buffer.from(png, 'base64')));
const grid = manifest({ title: 'Grid Game', extra: [
  ['t', 'game'], ['R', 'relay'], ['O', 'unknown-feature'],
  ['icon', imageHash, 'image/png'], ['screenshot', `x ${imageHash}`, 'alt Amber cells on a grid', 'm image/png'],
] });
const gridAddress = naddrEncode({ kind: KIND, identifier: 'shared', pubkey: grid.pubkey });
const tool = manifest({ publisher: 2, d: 'tools', format: 'legacy', title: 'Relay Tool', description: 'Inspect public events',
  timestamp: clock - 5, extra: [['t', 'tool']] });
const newest = manifest({ title: 'Grid Game v2', timestamp: clock - 1, extra: [['R', 'relay']] });
const spoof = { ...manifest({ title: 'Fake signature' }), sig: '1'.repeat(128) };
const profiles = [
  profile(1, clock - 2, '{"display_name":"Delta Studio","about":"<script>Publisher text</script>"}'),
  { ...profile(2, clock - 1, '{"display_name":"Spoof Studio"}'), sig: '0'.repeat(128) },
];

async function boot(page: Page, options: { relay?: boolean; direct?: boolean; legacyOnly?: boolean; pending?: boolean; legacyBrowser?: boolean; reliable?: boolean } = {},
  feed?: ReturnType<typeof manifest>[]) {
  const external: string[] = [];
  await page.route(/^https?:/, route => {
    if (route.request().url() === 'https://fixture.test/') return route.fulfill({ contentType: 'text/html', body: html });
    external.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(({ input, profiles, options, png, imageHash, paginated }) => {
    if (options.legacyBrowser) Reflect.deleteProperty(Object, 'hasOwn');
    const shell = window as Window & Record<string, unknown>;
    const fixture = {
      manifests: input,
      fail: false,
      opens: [] as [string, string][],
      resourceUrls: [] as string[],
      catalogCalls: [] as [boolean, string, number][],
      status: 'cancelled',
      reason: undefined as string | undefined,
      resolve: undefined as ((result: { status: string }) => void) | undefined,
      theme: undefined as ((value: unknown) => void) | undefined,
    };
    shell.fixture = fixture;
    shell.hypergolicSupportReport = {
      schemaVersion: 2, scope: 'published-napplets', shell: 'Hypergolic', profile: 'hypergolic-native-test',
      namedManifestFormats: options.legacyOnly ? ['legacy'] : ['legacy', 'nip-5d'],
      domains: [{ domain: 'relay', status: 'available' }],
    };
    shell.napplet = {
      shell: { ready: async () => {} },
      relay: options.relay === false ? undefined : { query: async (filters: { kinds: number[]; authors?: string[]; until?: number; limit?: number }[]) => {
        if (filters[0]?.kinds[0] === 0) {
          const authors = new Set(filters.flatMap(filter => filter.authors ?? []));
          return profiles.filter(event => authors.has(event.pubkey)).map(event => ({ event }));
        }
        if (fixture.fail) throw new Error('Network unavailable');
        const filter = filters[0];
        const manifests = paginated && filter
          ? fixture.manifests.filter(event => event.created_at <= (filter.until ?? Infinity)).slice(0, filter.limit)
          : fixture.manifests;
        return manifests.map(event => ({ event }));
      } },
      theme: {
        get: async () => ({ colors: { background: '#ffffff' } }),
        onChanged: (listener: (theme: unknown) => void) => {
          fixture.theme = listener;
          return { close() {} };
        },
      },
      resource: {
        bytes: async (url: string) => {
          fixture.resourceUrls.push(url);
          if (url !== `blossom:sha256:${imageHash}`) throw new Error('Unavailable');
          return new Blob([Uint8Array.from(atob(png), char => char.charCodeAt(0))], { type: 'image/png' });
        },
      },
    };
    if (options.direct !== false) {
      shell.hypergolic = {
        ...(options.reliable ? {catalogPage: {
          version: 1,
          read: async (reset: boolean, round: string, after: number) => {
            fixture.catalogCalls.push([reset, round, after]);
            if (fixture.catalogCalls.length === 1) throw new Error('First page reply was lost');
            return {page: after + 1, until: 1_790_000_000, events: [{event: input[after]}],
              more: after === 0, partial: after === 0, gap: false, bounded: false};
          },
        }} : {}),
        publishedOpen: {
          version: 1,
          open: (address: string, id: string) => {
            fixture.opens.push([address, id]);
            if (options.pending && fixture.opens.length === 1) {
              return new Promise(resolve => { fixture.resolve = resolve; });
            }
            return Promise.resolve({ status: fixture.status, ...(fixture.reason ? { reason: fixture.reason } : {}) });
          },
        },
      };
    }
  }, { input: feed ?? [grid, tool, spoof], profiles, options, png, imageHash, paginated: Boolean(feed) });
  await page.goto('https://fixture.test/');
  return external;
}

test('browse, search signed metadata, inspect details and restore keyboard position in both themes', async ({ page }, info) => {
  const external = await boot(page);
  await expect(page.getByRole('heading', { name: 'Find a Napplet to try' })).toBeVisible();
  const first = page.getByRole('button', { name: 'Details for Relay Tool' });
  const second = page.getByRole('button', { name: 'Details for Grid Game' });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(page.getByRole('listitem').first()).toContainText('Relay Tool');
  await expect(page.getByText('Fake signature')).toHaveCount(0);
  await expect(page.locator('#results img').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('home-light.png') });
  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#0b141d' } }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: info.outputPath('home-dark.png') });
  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#fdfdfd' } }));

  const search = page.getByRole('searchbox', { name: 'Search Napplets' });
  await search.fill('Delta Studio');
  await expect(page.getByRole('heading', { name: 'Search results', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Results for “Delta Studio”' })).toBeVisible();
  await expect(second).toBeVisible();
  await expect(first).toHaveCount(0);
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Games', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({ path: info.outputPath('search-light.png') });

  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#0b141d' } }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(search).toHaveValue('Delta Studio');
  await page.screenshot({ path: info.outputPath('search-dark.png') });
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Napplet details' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Publisher' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Capabilities' })).toBeVisible();
  await expect(page.getByText('Optional features unavailable')).toBeVisible();
  await expect(page.getByText('unknown-feature', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Amber cells on a grid' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('details-dark.png') });
  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#fdfdfd' } }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({ path: info.outputPath('details-light.png') });
  await page.getByText('Delta Studio', { exact: true }).click();
  await expect(page.getByText(npubEncode(grid.pubkey))).toBeVisible();
  await expect(page.getByText('<script>Publisher text</script>', { exact: true })).toBeVisible();
  await page.getByText('View publication', { exact: true }).click();
  await expect(page.getByText(gridAddress)).toBeVisible();
  await page.screenshot({ path: info.outputPath('publication-light.png') });

  await page.getByRole('button', { name: 'Back to search results' }).click();
  await expect(second).toBeFocused();
  await expect(search).toHaveValue('Delta Studio');
  await expect(page.getByRole('button', { name: 'Games', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(external).toEqual([]);
});

test('Settings fallback shows selectable address and compatibility truthfully', async ({ page }) => {
  await boot(page, { direct: false, legacyOnly: true });
  await page.getByRole('button', { name: 'Details for Grid Game' }).click();
  await expect(page.getByText('Manifest format unavailable on this shell')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open via Settings' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Discover' }).click();
  await page.getByRole('button', { name: 'Details for Relay Tool' }).click();
  await page.getByRole('button', { name: 'Open via Settings' }).click();
  await expect(page.getByText('Publication address', { exact: true })).toBeVisible();
  await expect(page.getByText(/Settings looks up the latest eligible release/)).toBeVisible();
  await expect(page.getByText('The publisher did not declare any capabilities.')).toBeVisible();
});

test('sends the exact canonical coordinate and version once while pending, and restores focus on cancel', async ({ page }) => {
  await boot(page, { pending: true });
  const open = page.getByRole('button', { name: 'Open Grid Game' });
  await open.click();
  await expect(open).toHaveAttribute('aria-disabled', 'true');
  await open.evaluate((button: HTMLButtonElement) => button.click());
  expect(await page.evaluate(() => (window as any).fixture.opens)).toEqual([[gridAddress, grid.id]]);
  await page.evaluate(() => (window as any).fixture.resolve({ status: 'cancelled' }));
  await expect(page.getByText('Opening cancelled.')).toBeVisible();
  await expect(open).toBeFocused();

  await page.getByRole('button', { name: 'Details for Grid Game' }).click();
  await page.evaluate(() => { (window as any).fixture.status = 'refresh-required'; });
  await page.getByRole('button', { name: 'Open Napplet' }).click();
  await expect(page.getByText(/The release changed/)).toBeVisible();
  await page.evaluate(event => { (window as any).fixture.manifests = [event]; }, newest);
  await page.getByRole('button', { name: 'Refresh directory' }).click();
  await expect(page.getByRole('heading', { name: 'Grid Game v2' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).fixture.opens)).toHaveLength(2);
  await page.evaluate(() => { (window as any).fixture.status = 'opened'; });
  await page.getByRole('button', { name: 'Open Napplet' }).click();
  await expect(page.getByText('Opened in Hypergolic.')).toBeVisible();
  expect(await page.evaluate(() => (window as any).fixture.opens.at(-1))).toEqual([gridAddress, newest.id]);
});

test('uses bounded failure reasons and keeps the older base-status fallback', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Details for Grid Game' }).click();
  const open = page.getByRole('button', { name: 'Open Napplet' });
  for (const [status, reason, message] of [
    ['failed', 'lookup-unavailable', 'Hypergolic could not complete its relay lookup. Try again.'],
    ['failed', 'download-unavailable', 'Hypergolic could not download this release from its published servers. Try again.'],
    ['failed', 'hash-mismatch', 'The downloaded file did not match the signed release.'],
    ['failed', 'invalid-html', 'The signed release did not meet Hypergolic’s napplet HTML requirements.'],
    ['failed', 'stage-unavailable', 'Hypergolic could not prepare this verified release. Try again.'],
    ['unavailable', 'workspace-full', 'Your workspace is full. Close a napplet and try again.'],
    ['failed', 'unknown failure', 'Hypergolic could not verify or load this release. Try again.'],
    ['failed', 'workspace-full', 'Hypergolic could not verify or load this release. Try again.'],
    ['failed', undefined, 'Hypergolic could not verify or load this release. Try again.'],
  ] as const) {
    await page.evaluate(values => {
      const root = window as Window & {fixture?: {status: string; reason?: string}};
      Object.assign(root.fixture!, values);
    }, {status, reason});
    await open.click();
    await expect(page.getByText(message, {exact: true})).toBeVisible();
    await expect(open).toBeFocused();
  }
});

test('keeps saved rows with a stale label when refresh fails', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Details for Grid Game' })).toBeVisible();
  await page.evaluate(() => { (window as any).fixture.fail = true; });
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByText(/Showing saved results from this session/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Grid Game' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Details for Grid Game' })).toBeVisible();
  await page.evaluate(() => { (window as any).fixture.fail = false; });
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open Grid Game' })).toBeVisible();
});

test('missing relay grant is distinct from an empty directory', async ({ page }) => {
  await boot(page, { relay: false });
  await expect(page.getByText(/Directory access is unavailable/)).toBeVisible();
  await expect(page.getByText(/No eligible/)).toHaveCount(0);
});

test('starts and verifies signed relay data in a guest realm without Object.hasOwn', async ({ page }) => {
  await boot(page, { legacyBrowser: true });
  await expect(page.getByRole('button', { name: 'Details for Grid Game' })).toBeVisible();
  await expect(page.getByText('Fake signature')).toHaveCount(0);
});


test('search and filters stay reachable after seven pages on a phone', async ({ page }, info) => {
  const feed = Array.from({ length: 56 }, (_, index) => manifest({
    d: `catalog-game-${index}`,
    title: `Catalog game ${String(index + 1).padStart(2, '0')}`,
    timestamp: clock - index,
    extra: [['t', 'game'], ...(index % 2 ? [['R', 'unknown-feature']] : [])],
  }));
  const external = await boot(page, {}, feed);
  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(8);
  const more = page.getByRole('button', { name: 'Load more' });
  for (let count = 15; count <= 50; count += 7) {
    await more.click();
    await expect(rows).toHaveCount(count);
  }
  const bottom = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    return window.scrollY;
  });
  expect(bottom).toBeGreaterThan(1_000);
  const controls = page.locator('#browse-controls');
  await expect.poll(async () => (await controls.boundingBox())?.y).toBe(0);
  await expect(page.locator('#coverage')).toContainText('50 verified publications');
  await page.screenshot({ path: info.outputPath('sticky-browse-light.png') });
  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#0b141d' } }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: info.outputPath('sticky-browse-dark.png') });

  const last = page.getByRole('button', { name: 'Details for Catalog game 50' });
  await last.click();
  await expect(controls).toBeHidden();
  await page.getByRole('button', { name: 'Back to Discover' }).click();
  await expect(last).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(bottom);

  const search = page.getByRole('searchbox', { name: 'Search Napplets' });
  await search.click();
  expect(await page.evaluate(() => window.scrollY)).toBe(bottom);
  await search.fill('Catalog game');
  await expect(search).toBeFocused();
  await expect(rows).toHaveCount(50);
  const heading = page.getByRole('heading', { name: 'Results for “Catalog game”' });
  await expect(heading).toBeInViewport();
  expect((await heading.boundingBox())!.y + 1)
    .toBeGreaterThanOrEqual((await controls.boundingBox())!.height);
  await search.press('Enter');
  await expect(heading).toBeFocused();

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const compatibility = page.getByLabel('Compatibility');
  await compatibility.focus();
  await compatibility.selectOption('available');
  await expect(compatibility).toBeFocused();
  await expect(rows).toHaveCount(25);
  await expect(heading).toBeInViewport();
  expect(external).toEqual([]);
});


test('retries a lost first page in the same round and shows a recovered signed publication', async ({page}) => {
  await boot(page, {reliable: true}, [tool, grid]);
  await page.getByRole('button', {name: 'Retry', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Details for Relay Tool'})).toBeVisible();
  await expect(page.getByText(/1 page checked/)).toBeVisible();
  await expect(page.getByText('Some Network relays could not be read. Loading more retries their missing pages.')).toBeVisible();
  await page.getByRole('searchbox').fill('Grid Game');
  await expect(page.getByText('No matches in the loaded results.')).toBeVisible();
  await page.getByRole('button', {name: 'Load more', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Details for Grid Game'})).toBeVisible();
  await expect(page.getByText(/2 pages checked/)).toBeVisible();
  const calls = await page.evaluate(() => (window as Window & {fixture?: {catalogCalls: unknown[][]}}).fixture!.catalogCalls);
  expect(calls.map(([reset, , after]) => [reset, after])).toEqual([[true, 0], [true, 0], [false, 1]]);
  expect(new Set(calls.map(([, round]) => round)).size).toBe(1);
});
