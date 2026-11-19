import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {finalizeEvent} from 'nostr-tools/pure';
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
const communityList = finalizeEvent({kind: 30267, created_at: clock, content: '', tags: [['d', 'napplets'],
  ['a', `35129:${grid.pubkey}:shared`], ['a', `35129:${tool.pubkey}:tools`]]}, new Uint8Array(32).fill(3));
const profiles = [
  profile(3, clock - 1, '{"display_name":"River Studio"}'),
  profile(1, clock - 2, '{"display_name":"Delta Studio","about":"<script>Publisher text</script>"}'),
  { ...profile(2, clock - 1, '{"display_name":"Spoof Studio"}'), sig: '0'.repeat(128) },
];

async function boot(page: Page, options: { relay?: boolean; direct?: boolean; legacyOnly?: boolean; pending?: boolean; legacyBrowser?: boolean; reliable?: boolean; pendingProfiles?: boolean; fullHost?: boolean; embedded?: boolean; initialPins?: string[]; pinReadFailures?: number; community?: 'populated' | 'held' | 'invalid'; holdRecommenderProfile?: boolean; holdArtwork?: boolean; failArtwork?: boolean; outbox?: 'available' | 'unavailable' } = {},
  feed?: ReturnType<typeof manifest>[]) {
  const external: string[] = [];
  await page.route(/^https?:/, route => {
    if (route.request().url() === 'https://parent.fixture.test/') return route.fulfill({contentType: 'text/html',
      body: '<!doctype html><button id=outside>Host focus</button><iframe title=Discover sandbox=allow-scripts src=https://fixture.test/ style="width:100%;height:950px;border:0"></iframe>'});
    if (route.request().url() === 'https://fixture.test/') return route.fulfill({ contentType: 'text/html', body: html });
    external.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(({ input, profiles, options, png, imageHash, paginated, communityList }) => {
    if (options.embedded && window === window.top) return;
    if (options.legacyBrowser) Reflect.deleteProperty(Object, 'hasOwn');
    const shell = window as Window & Record<string, unknown>;
    const fixture = {
      manifests: input,
      fail: false,
      holdRefresh: false,
      releaseRefresh: undefined as (() => void) | undefined,
      releaseProfiles: undefined as (() => void) | undefined,
      opens: [] as [string, string][],
      pins: [...options.initialPins ?? []],
      pinCalls: [] as [string, string, string][],
      pinReads: [] as string[],
      pinReadCounts: {} as Record<string, number>,
      pinFailureLimit: options.pinReadFailures ?? 0,
      communityProfileReads: 0,
      releaseCommunity: undefined as (() => void) | undefined,
      releaseRecommenderProfile: undefined as (() => void) | undefined,
      resourceUrls: [] as string[],
      releaseArtwork: undefined as (() => void) | undefined,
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
      domains: [{ domain: 'relay', status: 'available' },
        ...(options.outbox ? [{ domain: 'outbox', status: options.outbox }] : [])],
    };
    shell.napplet = {
      shell: { ready: async () => {} },
      relay: options.relay === false ? undefined : { query: async (filters: { kinds: number[]; authors?: string[]; until?: number; limit?: number }[]) => {
        if (filters[0]?.kinds[0] === 30267) {
          const records = options.community ? [{event: options.community === 'invalid' ? {...communityList, sig: '0'.repeat(128)} : communityList}] : [];
          if (options.community === 'held') return new Promise(resolve => {fixture.releaseCommunity = () => resolve(records);});
          return records;
        }
        if (filters[0]?.kinds[0] === 0) {
          const authors = new Set(filters.flatMap(filter => filter.authors ?? []));
          const result = profiles.filter(event => authors.has(event.pubkey)).map(event => ({ event }));
          if (authors.has(communityList.pubkey)) {
            fixture.communityProfileReads++;
            if (options.holdRecommenderProfile) return new Promise(resolve => {fixture.releaseRecommenderProfile = () => resolve(result);});
          }
          if (options.pendingProfiles) return new Promise<typeof result>(resolve => {
            fixture.releaseProfiles = () => resolve(result);
          });
          return result;
        }
        if (fixture.holdRefresh) await new Promise<void>(resolve => {
          fixture.releaseRefresh = () => { fixture.holdRefresh = false; resolve(); };
        });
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
          if (options.failArtwork) throw Error('Owned unavailable artwork');
          const blob = new Blob([Uint8Array.from(atob(png), char => char.charCodeAt(0))], {type: 'image/png'});
          if (options.holdArtwork) return new Promise(resolve => {fixture.releaseArtwork = () => resolve(blob);});
          return blob;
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
        ...(options.fullHost ? {recommendations: {version: 1, read: async () => ({status: 'ready', account: 'a'.repeat(64), revision: null, recommended: []}), recommend: async () => ({status:'cancelled'})}} : {}),
        publishedOpen: {
          version: 1,
          ...(options.fullHost ? {
            pinState: async (address: string) => {
              fixture.pinReads.push(address);
              const count = fixture.pinReadCounts[address] = (fixture.pinReadCounts[address] ?? 0) + 1;
              if (fixture.pinFailureLimit === -1 || count <= fixture.pinFailureLimit) return {status: 'unavailable'};
              return {status: fixture.pins.includes(address) ? 'pinned' : 'unpinned'};
            },
            pin: async (address: string, id: string) => {fixture.pinCalls.push(['pin', address, id]); fixture.pins.push(address); return {status: 'pinned'};},
            unpin: async (address: string, id: string) => {fixture.pinCalls.push(['unpin', address, id]); fixture.pins = fixture.pins.filter(value => value !== address); return {status: 'unpinned'};},
          } : {}),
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
  }, { input: feed ?? [grid, tool, spoof], profiles, options, png, imageHash, paginated: Boolean(feed), communityList });
  await page.goto(options.embedded ? 'https://parent.fixture.test/' : 'https://fixture.test/');
  return external;
}

test('browse, search signed metadata, inspect details and restore keyboard position in both themes', async ({ page }, info) => {
  const external = await boot(page);
  await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();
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
  await expect(page.locator('#detail-heading')).toBeFocused();
  await expect(page.locator('.detail-publisher')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Access', exact: true })).toBeVisible();
  await expect(page.getByText('unknown-feature unavailable.', { exact: true })).toBeVisible();
  await expect(page.locator('.access-details')).not.toHaveAttribute('open', '');
  await expect(page.getByRole('img', { name: 'Amber cells on a grid' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('details-dark.png') });
  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#fdfdfd' } }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({ path: info.outputPath('details-light.png') });
  await page.getByText('Delta Studio', { exact: true }).click();
  await expect(page.getByText(npubEncode(grid.pubkey))).toBeVisible();
  await expect(page.getByText('<script>Publisher text</script>', { exact: true })).toBeVisible();
  await page.getByText('Publication details', { exact: true }).click();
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
  await expect(page.getByText('No required access declared.')).toBeVisible();
});

test('sends the exact canonical coordinate and version once while pending, and restores focus on cancel', async ({ page }) => {
  await boot(page, { pending: true });
  const open = page.getByRole('button', { name: 'Open Grid Game' });
  await open.click();
  const opening = page.getByRole('button', { name: 'Opening Grid Game…' });
  await expect(opening).toHaveText('Opening…');
  await expect(opening).toHaveAttribute('aria-disabled', 'true');
  await expect(opening.locator('.open-spinner')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Relay Tool' })).toBeDisabled();
  await opening.evaluate((button: HTMLButtonElement) => button.click());
  expect(await page.evaluate(() => (window as any).fixture.opens)).toEqual([[gridAddress, grid.id]]);
  await page.evaluate(() => (window as any).fixture.resolve({ status: 'cancelled' }));
  await expect(page.locator('.row').filter({has: open}).getByText('Opening cancelled.')).toBeVisible();
  await expect(open).toBeEnabled();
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

test('keeps the search spinner through a redraw and clears it when a download fails', async ({ page }) => {
  await boot(page, { pending: true, pendingProfiles: true });
  const search = page.getByRole('searchbox');
  await search.fill('Grid');
  const open = page.getByRole('button', { name: 'Open Grid Game' });
  await open.click();
  const opening = page.getByRole('button', { name: 'Opening Grid Game…' });
  const original = await opening.elementHandle();
  await page.evaluate(() => (window as any).fixture.releaseProfiles());
  await expect.poll(() => original!.evaluate(element => element.isConnected)).toBe(false);
  await expect(opening.locator('.open-spinner')).toBeVisible();
  await expect(opening).toBeFocused();
  await page.evaluate(() => (window as any).fixture.resolve({status: 'failed', reason: 'download-unavailable'}));
  await expect(page.locator('.row').filter({has: open}).getByText(/could not download/)).toBeVisible();
  await expect(open).toBeEnabled();
  await expect(search).toHaveValue('Grid');
  await expect(open).toBeFocused();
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
  await expect(page.getByText('Some relays unavailable. Load more to retry their pages.')).toBeVisible();
  await page.getByRole('searchbox').fill('Grid Game');
  await expect(page.getByText('No matches in the loaded results.')).toBeVisible();
  await page.getByRole('button', {name: 'Load more', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Details for Grid Game'})).toBeVisible();
  await expect(page.getByText(/2 pages checked/)).toBeVisible();
  const calls = await page.evaluate(() => (window as Window & {fixture?: {catalogCalls: unknown[][]}}).fixture!.catalogCalls);
  expect(calls.map(([reset, , after]) => [reset, after])).toEqual([[true, 0], [true, 0], [false, 1]]);
  expect(new Set(calls.map(([, round]) => round)).size).toBe(1);
});


test('clears completed row feedback when the user changes the list context', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).fixture.status = 'opened'; });
  const feedback = page.locator('#row-open-status');
  const search = page.getByRole('searchbox', {name: 'Search Napplets'});
  const open = page.getByRole('button', {name: 'Open Grid Game', exact: true});
  const opened = async () => { await open.click(); await expect(feedback).toHaveText('Opened in Hypergolic.'); };
  const cleared = async () => { await expect(feedback).toBeHidden(); await expect(feedback).toBeEmpty(); };

  await opened();
  await search.fill('No matching body');
  await expect(page.getByText('No matches in the loaded results.')).toBeVisible();
  await cleared();
  await page.getByRole('button', {name: 'Clear search'}).click();
  await opened();
  await page.getByRole('button', {name: 'Tools', exact: true}).click();
  await cleared();
  await page.getByRole('button', {name: 'All', exact: true}).click();
  await opened();
  await page.getByLabel('Compatibility').selectOption('available');
  await cleared();
  await search.fill('Grid');
  await opened();
  await page.getByRole('button', {name: 'Discover', exact: true}).click();
  await cleared();
  await opened();
  await page.getByRole('button', {name: 'Details for Grid Game'}).click();
  await page.getByRole('button', {name: 'Back to Discover'}).click();
  await cleared();
});

test('keeps row feedback through publisher enrichment of the same search', async ({ page }) => {
  await boot(page, {pendingProfiles: true});
  await page.getByRole('searchbox').fill('Grid');
  await page.evaluate(() => { (window as any).fixture.status = 'opened'; });
  await page.getByRole('button', {name: 'Open Grid Game', exact: true}).click();
  const feedback = page.locator('#row-open-status');
  await expect(feedback).toHaveText('Opened in Hypergolic.');
  const originalRow = await page.getByRole('button', {name: 'Details for Grid Game'}).elementHandle();
  await page.evaluate(() => (window as any).fixture.releaseProfiles());
  await expect.poll(() => originalRow!.evaluate(element => element.isConnected)).toBe(false);
  await expect(feedback).toBeVisible();
  await expect(feedback).toHaveText('Opened in Hypergolic.');
});

for (const status of ['opened', 'cancelled', 'refresh-required', 'conflict'] as const) {
  test(`keeps row feedback scoped after a late ${status} response`, async ({ page }) => {
    await boot(page, {pending: true});
    await page.getByRole('button', {name: 'Open Grid Game', exact: true}).click();
    const search = page.getByRole('searchbox');
    await search.fill('Relay Tool');
    const toolOpen = page.getByRole('button', {name: 'Open Relay Tool', exact: true});
    await expect(toolOpen).toBeDisabled();
    await toolOpen.evaluate((button: HTMLButtonElement) => button.click());
    expect(await page.evaluate(() => (window as any).fixture.opens)).toHaveLength(1);
    await search.focus();
    await page.evaluate(status => (window as any).fixture.resolve({status}), status);
    await expect(page.locator('#row-open-status')).toBeHidden();
    await expect(page.locator('#row-open-status')).toBeEmpty();
    await expect(search).toBeFocused();

    if (status === 'refresh-required' || status === 'conflict') {
      await page.getByRole('button', {name: 'Clear search'}).click();
      const blocked = page.getByRole('button', {name: 'Open Grid Game', exact: true});
      await expect(blocked).toHaveAttribute('aria-disabled', 'true');
      await blocked.evaluate((button: HTMLButtonElement) => button.click());
      expect(await page.evaluate(() => (window as any).fixture.opens)).toHaveLength(1);
      await page.evaluate(event => { (window as any).fixture.manifests = [event]; }, newest);
      await page.getByRole('button', {name: 'Refresh', exact: true}).click();
      await expect(page.getByRole('button', {name: 'Open Grid Game v2', exact: true})).toBeVisible();
    } else {
      await expect(toolOpen).toBeEnabled();
      await toolOpen.click();
      await expect(page.locator('#row-open-status')).toHaveText('Opening cancelled.');
      await expect(toolOpen).toBeFocused();
      expect(await page.evaluate(() => (window as any).fixture.opens)).toHaveLength(2);
    }
  });
}

test('a late row refresh does not restore feedback or move focus to an old context', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { (window as any).fixture.status = 'refresh-required'; });
  await page.getByRole('button', {name: 'Open Grid Game', exact: true}).click();
  await page.evaluate(() => { (window as any).fixture.holdRefresh = true; });
  await page.getByRole('button', {name: 'Refresh directory', exact: true}).click();
  const search = page.getByRole('searchbox');
  await search.fill('Relay Tool');
  await page.evaluate(() => (window as any).fixture.releaseRefresh());
  await expect(page.getByRole('button', {name: 'Refresh', exact: true})).toHaveAttribute('aria-disabled', 'false');
  await expect(page.locator('#row-open-status')).toBeHidden();
  await expect(page.locator('#row-open-status')).toBeEmpty();
  await expect(search).toBeFocused();
  await expect(page.getByRole('button', {name: 'Details for Relay Tool'})).toBeVisible();
});

for (const declaration of ['required', 'optional'] as const) {
  for (const availability of ['available', 'unavailable'] as const) {
    test(`uses reported ${availability} Outbox for ${declaration} Outbox without Relay`, async ({ page }) => {
      const app = manifest({ title: 'Independent Outbox', d: 'independent-outbox',
        extra: [[declaration === 'required' ? 'R' : 'O', 'outbox']] });
      const external = await boot(page, { outbox: availability }, [app]);
      await page.getByRole('button', { name: 'Details for Independent Outbox', exact: true }).click();
      await expect(page.locator('.compat-state')).toHaveCount(0);
      if (availability === 'unavailable') await expect(page.locator('.access-consequence')).toContainText('Nostr relays unavailable');
      else await expect(page.locator('.access-consequence')).toHaveCount(0);
      await page.getByText('Access details', {exact:true}).click();
      await expect(page.locator('.capabilities .cap-row')).toHaveCount(1);
      if (availability === 'unavailable') await expect(page.getByText('Unavailable on this shell', {exact:true})).toBeVisible();
      await page.getByRole('button', { name: 'Open Napplet', exact: true }).click();
      const address = naddrEncode({ kind: KIND, identifier: 'independent-outbox', pubkey: app.pubkey });
      expect(await page.evaluate(() => (window as any).fixture.opens)).toEqual([[address, app.id]]);
      expect(external).toEqual([]);
    });
  }
}


test('detail uses signed metadata and keeps opening reachable at narrow widths', async ({ page }) => {
  await boot(page, { direct: true });
  await page.getByRole('button', { name: 'Details for Grid Game', exact: true }).click();
  await expect(page.locator('#detail-heading')).toHaveText('Grid Game');
  await expect(page.locator('.publication-date')).toHaveAttribute('datetime', new Date(grid.created_at * 1000).toISOString());
  await expect(page.locator('.access-summary')).toHaveText('Uses Nostr relays.');
  await expect(page.getByRole('heading', { name: 'Required', exact: true })).toBeHidden();
  await page.getByText('Access details', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Required', exact: true })).toBeVisible();
  await page.getByText('Access details', { exact: true }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByText('Publication details', { exact: true }).click();
  await expect(page.getByText(gridAddress, { exact: true })).toBeVisible();
  await page.locator('#detail .publication').scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Open Napplet', exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('detail names absent publisher media without inventing artwork', async ({ page }) => {
  await boot(page, { direct: true }, [tool]);
  await page.getByRole('button', { name: 'Details for Relay Tool', exact: true }).click();
  await expect(page.locator('#detail .detail-art')).toBeHidden();
  await expect(page.locator('#detail .detail-art img')).toHaveCount(0);
  await expect(page.locator('#publisher-name')).toContainText('npub');
});

test('access rows distinguish peer messages from external tools and explain unavailable optional access', async ({page}) => {
  const app=manifest({title:'Access meanings',extra:[['R','inc'],['R','cvm'],['O','dm']]});
  await boot(page,{},[app]);
  await page.getByRole('button',{name:'Details for Access meanings',exact:true}).click();
  await expect(page.locator('#detail')).toContainText('Messages between napplets');
  await expect(page.locator('#detail')).toContainText('External tools');
  await expect(page.locator('#detail')).toContainText('will not be granted');
  await expect(page.locator('#detail')).toContainText('features that need it will not work');
});


test('full host detail keeps a compact access summary and adjacent Open and Pin controls', async ({ page }, info) => {
  await boot(page, { direct: true, fullHost: true });
  await page.getByRole('button', { name: 'Details for Grid Game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Recommend publicly', exact: true })).toBeVisible();
  await expect(page.locator('.access-details')).not.toHaveAttribute('open', '');
  await expect(page.locator('#publication-reference')).not.toHaveAttribute('open', '');
  await expect(page.getByText('unknown-feature unavailable.', { exact: true })).toBeVisible();
  const open = page.getByRole('button', { name: 'Open Napplet', exact: true });
  const pin = page.getByRole('button', { name: 'Pin Grid Game to Home', exact: true });
  await expect(open).toBeInViewport();
  await expect(pin).toBeInViewport();
  const a = await open.boundingBox(), b = await pin.boundingBox();
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
  expect(a!.y + a!.height).toBeGreaterThan(815);
  await expect(pin.locator('svg')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Recommend publicly', exact: true }).locator('svg')).toHaveCount(1);
  expect(await page.locator('#publication-reference').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThan(844);
  await page.screenshot({path: info.outputPath('full-host-detail-light.png')});
  await page.evaluate(() => (window as any).fixture.theme({ colors: { background: '#0b141d' } }));
  await page.screenshot({path: info.outputPath('full-host-detail-dark.png')});
  await pin.click();
  await expect(page.getByText('Pinned to Home.', {exact:true})).toBeVisible();
});


test('access details render distinct decorative icons for the declared domains', async ({ page }) => {
  const app = manifest({ title: 'Access icons', d: 'access-icons',
    extra: [['R', 'identity'], ['R', 'relay'], ['R', 'cvm'], ['O', 'dm'], ['O', 'future']] });
  await boot(page, {}, [app]);
  await page.getByRole('button', { name: 'Details for Access icons', exact: true }).click();
  await page.getByText('Access details', { exact: true }).click();
  const icons = page.locator('.cap-row svg[aria-hidden="true"] path');
  await expect(icons).toHaveCount(5);
  const paths = await icons.evaluateAll(nodes => nodes.map(node => node.getAttribute('d')));
  expect(new Set(paths).size).toBe(5);
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    const ink = (row: string) => page.locator(row + ' .cap-icon').first().evaluate(icon => getComputedStyle(icon).color);
    const supported = await ink('[data-availability="available"]');
    const required = await ink('[data-availability="unavailable"][data-requirement="required"]');
    const optional = await ink('[data-availability="unavailable"][data-requirement="optional"]');
    expect(new Set([supported, required, optional]).size).toBe(3);
  }
});

for (const placement of ['row', 'detail'] as const) {
  test(`pending ${placement} pin preserves action geometry and announces progress`, async ({ page }) => {
    await page.setViewportSize({width: 320, height: 844});
    await boot(page, {fullHost: true});
    await page.evaluate(() => {
      const shell = window as any;
      shell.hypergolic.publishedOpen.pin = () => new Promise(resolve => { shell.fixture.resolve = resolve; });
    });
    if (placement === 'detail') await page.getByRole('button', {name: 'Details for Grid Game', exact: true}).click();
    const pin = page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true});
    const open = page.getByRole('button', {name: placement === 'row' ? 'Open Grid Game' : 'Open Napplet', exact: true});
    const beforePin = await pin.boundingBox(), beforeOpen = await open.boundingBox();
    await pin.click();
    const pending = page.getByRole('button', {name: 'Pinning Grid Game…', exact: true});
    await expect(pending).toHaveAttribute('aria-busy', 'true');
    await expect(pending).toHaveAttribute('aria-disabled', 'true');
    await expect(pending.locator('svg')).toBeHidden();
    await expect(pending.locator('.open-spinner')).toBeVisible();
    await expect(pending.locator('.open-label')).toBeVisible();
    expect(await pending.boundingBox()).toEqual(beforePin);
    expect(await open.boundingBox()).toEqual(beforeOpen);
    expect(await pending.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.evaluate(() => (window as any).fixture.resolve({status: 'cancelled'}));
    await expect(pin).not.toHaveAttribute('aria-busy');
    await expect(pin.locator('.open-label')).toBeVisible();
    await expect(pin.locator('.open-spinner')).toBeHidden();
  });
}


test('reachable recommendation is an explicit keyboard action with an accessible warning and retry-all route', async ({page}) => {
  await boot(page, {fullHost: true});
  await page.evaluate(() => {
    const target = window as Window & {hypergolic: {recommendations: unknown}; reachableFixture: {requests: unknown[]}};
    const state = target.reachableFixture = {requests: []};
    target.hypergolic.recommendations = {
      version: 1,
      read: async () => ({status: 'incomplete', failedRelays: ['wss://relay.example.org'],
        offer: {account: 'a'.repeat(64), revision: null, token: 'c'.repeat(32)}}),
      recommend: async (request: unknown) => {state.requests.push(request); return {status: 'cancelled'};},
    };
  });
  await page.getByRole('button', {name: 'Details for Grid Game'}).click();
  const reachable = page.getByRole('button', {name: 'Use reachable relays this time', exact: true});
  await expect(reachable).toBeHidden();
  await page.getByRole('button', {name: 'Recommend publicly', exact: true}).click();
  await expect(page.getByRole('status').filter({hasText: 'A newer list may exist'})).toContainText('relay.example.org');
  await expect(page.getByRole('button', {name: 'Retry all relays', exact: true})).toBeEnabled();
  await expect(reachable).toBeVisible();
  expect(await page.evaluate(() => (window as any).reachableFixture.requests)).toEqual([]);
  await reachable.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({hasText: 'Recommendation cancelled.'})).toBeVisible();
  await expect(reachable).toBeHidden();
  expect(await page.evaluate(() => (window as any).reachableFixture.requests)).toEqual([{
    coordinate: `35129:${grid.pubkey}:shared`, account: 'a'.repeat(64), revision: null, reachableToken: 'c'.repeat(32),
  }]);
});


test('pin state comes from the host and one tap toggles confirmed row and detail state', async ({page}) => {
  await boot(page, {fullHost: true});
  const pin = page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true});
  await expect(pin).toBeEnabled();
  await pin.click();
  const unpin = page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true});
  await expect(unpin).toHaveAttribute('aria-pressed', 'true');
  await expect(unpin.locator('.open-label')).toHaveText('Unpin');
  await expect(unpin.locator('.open-label')).toHaveCSS('position', 'static');
  await expect(unpin.locator('.open-label')).toHaveCSS('clip-path', 'none');
  await expect(unpin.locator('svg')).toHaveCSS('fill', await unpin.evaluate(button => getComputedStyle(button).color));
  await page.getByRole('button', {name: 'Details for Grid Game'}).click();
  await expect(page.locator('#detail').getByRole('button', {name: 'Unpin Grid Game from Home', exact: true})).toBeVisible();
  await page.locator('#detail').getByRole('button', {name: 'Unpin Grid Game from Home', exact: true}).click();
  await expect(page.locator('#detail').getByRole('button', {name: 'Pin Grid Game to Home', exact: true})).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => (window as any).fixture.pinCalls.map((row: string[]) => row[0]))).toEqual(['pin', 'unpin']);
  expect(await page.evaluate(() => (window as any).fixture.opens)).toEqual([]);
});

test('initial and refreshed pin state follows the host', async ({page}) => {
  await boot(page, {fullHost: true, initialPins: [gridAddress]});
  await expect(page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true})).toBeVisible();
  await page.evaluate(() => {(window as any).fixture.pins = [];});
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true})).toHaveAttribute('aria-pressed', 'false');
});


test('pending unpin replaces the solid bookmark with a spinner and blocks repeated activation', async ({page}) => {
  await boot(page, {fullHost: true, initialPins: [gridAddress]});
  await page.evaluate(() => {
    const shell = window as any;
    shell.hypergolic.publishedOpen.unpin = () => {shell.fixture.unpins = (shell.fixture.unpins ?? 0) + 1; return new Promise(resolve => {shell.fixture.resolve = resolve;});};
  });
  const unpin = page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true});
  await unpin.click();
  const pending = page.getByRole('button', {name: 'Unpinning Grid Game…', exact: true});
  await expect(pending.locator('svg')).toBeHidden();
  await expect(pending.locator('.open-spinner')).toBeVisible();
  // Dispatch past the browser's aria-disabled click guard to exercise the owner guard too.
  await pending.dispatchEvent('click');
  expect(await page.evaluate(() => (window as any).fixture.unpins)).toBe(1);
  await page.evaluate(() => {const shell = window as any; shell.fixture.pins = []; shell.fixture.resolve({status: 'unpinned'});});
  await expect(page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true})).toHaveAttribute('aria-pressed', 'false');
});

test('unavailable pin state requires a fresh check and late reads cannot overwrite confirmed mutations', async ({page}) => {
  await boot(page, {fullHost: true});
  await page.evaluate(() => {
    const shell = window as any, original = shell.hypergolic.publishedOpen.pinState;
    shell.hypergolic.publishedOpen.pinState = () => Promise.resolve({status: 'unavailable'});
    shell.fixture.restorePinState = () => {shell.hypergolic.publishedOpen.pinState = original;};
    window.dispatchEvent(new Event('focus'));
  });
  const check = page.getByRole('button', {name: 'Check pin status for Grid Game', exact: true});
  await expect(check).toBeVisible();
  await expect(check).not.toHaveAttribute('aria-pressed');
  await page.evaluate(() => (window as any).fixture.restorePinState());
  await check.click();
  await expect(page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true})).toBeVisible();
  expect(await page.evaluate(() => (window as any).fixture.pinCalls)).toEqual([]);
  await page.evaluate(target => {
    const shell = window as any, original = shell.hypergolic.publishedOpen.pinState;
    shell.hypergolic.publishedOpen.pinState = (address: string, id: string) => address === target
      ? new Promise(resolve => {shell.fixture.releaseOldPinState = resolve;}) : original(address, id);
    window.dispatchEvent(new Event('focus'));
    shell.fixture.restoreHeldPinState = () => {shell.hypergolic.publishedOpen.pinState = original;};
  }, gridAddress);
  await expect.poll(() => page.evaluate(() => typeof (window as any).fixture.releaseOldPinState)).toBe('function');
  await page.evaluate(() => (window as any).fixture.restoreHeldPinState());
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true})).toBeVisible();
  await page.evaluate(() => (window as any).fixture.releaseOldPinState({status: 'unpinned'}));
  await expect(page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true})).toHaveAttribute('aria-pressed', 'true');
});


test('offscreen rows defer pin-state reads until their control enters the viewport', async ({page}) => {
  await page.setViewportSize({width: 390, height: 500});
  const feed = Array.from({length: 8}, (_, index) => manifest({d: `pin-${index}`, title: `Pin listing ${index}`, timestamp: clock - index}));
  await boot(page, {fullHost: true}, feed);
  await expect(page.getByText(/8 verified publications/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).fixture.pinReads.length)).toBeGreaterThan(0);
  const last = naddrEncode({kind: KIND, identifier: 'pin-7', pubkey: feed[7]!.pubkey});
  expect(await page.evaluate(() => (window as any).fixture.pinReads.length)).toBeLessThan(8);
  expect(await page.evaluate(address => (window as any).fixture.pinReads.includes(address), last)).toBe(false);
  await page.getByRole('button', {name: 'Details for Pin listing 7', exact: true}).scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(address => (window as any).fixture.pinReads.includes(address), last)).toBe(true);
});


test('first Pin click entering an embedded guest survives a held focus revalidation', async ({page}) => {
  await boot(page, {fullHost: true, embedded: true});
  const frame = page.frames().find(frame => frame.parentFrame() === page.mainFrame());
  if (!frame) throw Error('Missing embedded Discover');
  const pin = frame.getByRole('button', {name: 'Pin Grid Game to Home', exact: true});
  await expect(pin).not.toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', {name: 'Host focus'}).click();
  await frame.evaluate(() => {
    const shell = window as any;
    shell.hypergolic.publishedOpen.pinState = () => new Promise(resolve => {shell.fixture.releaseFocusPinRead = resolve;});
  });
  await pin.click();
  expect(await frame.evaluate(() => (window as any).fixture.pinCalls.map((row: string[]) => row[0]))).toEqual(['pin']);
});

test('embedded detail and Open controls act on their first click after host focus', async ({page}) => {
  await boot(page, {fullHost: true, embedded: true});
  const frame = page.frames().find(frame => frame.parentFrame() === page.mainFrame());
  if (!frame) throw Error('Missing embedded Discover');
  await page.getByRole('button', {name: 'Host focus'}).click();
  await frame.getByRole('button', {name: 'Details for Grid Game', exact: true}).click();
  await expect(frame.getByRole('heading', {name: 'Grid Game', exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'Host focus'}).click();
  await frame.getByRole('button', {name: 'Open Napplet', exact: true}).click();
  expect(await frame.evaluate(() => (window as any).fixture.opens)).toEqual([[gridAddress, grid.id]]);
});


test('first detail open automatically recovers an unavailable saved pin with one read retry', async ({page}) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await boot(page, {fullHost: true, initialPins: [gridAddress], pinReadFailures: -1});
  await page.getByRole('button', {name: 'Details for Grid Game', exact: true}).click();
  const before = await page.evaluate(() => {const fixture = (window as any).fixture; fixture.pinFailureLimit = 0; return fixture.pinReads.length;});
  await page.clock.runFor(301);
  const unpin = page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true});
  await expect(unpin).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => (window as any).fixture.pinReads.length)).toBeGreaterThan(before);
  expect(await page.evaluate(() => (window as any).fixture.pinCalls)).toEqual([]);
});

test('persistently unavailable pin reads retry only once and leave the explicit Check path', async ({page}) => {
  await boot(page, {fullHost: true, pinReadFailures: -1});
  const check = page.getByRole('button', {name: 'Check pin status for Grid Game', exact: true});
  await expect(check).toBeVisible();
  await expect.poll(() => page.evaluate(address => (window as any).fixture.pinReadCounts[address], gridAddress)).toBe(2);
  await page.waitForTimeout(650);
  expect(await page.evaluate(address => (window as any).fixture.pinReadCounts[address], gridAddress)).toBe(2);
  await expect(check).not.toHaveAttribute('aria-pressed');
  expect(await page.evaluate(() => (window as any).fixture.pinCalls)).toEqual([]);
});

test('confirmed state survives a transient revalidation and mutation cancels its queued retry', async ({page}) => {
  await boot(page, {fullHost: true, initialPins: [gridAddress]});
  const unpin = page.getByRole('button', {name: 'Unpin Grid Game from Home', exact: true});
  await expect(unpin).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(target => {
    const shell = window as any, original = shell.hypergolic.publishedOpen.pinState;
    shell.hypergolic.publishedOpen.pinState = async (address: string, id: string) => {
      if (address !== target) return original(address, id);
      shell.fixture.transientPinRead = true;
      return {status: 'unavailable'};
    };
    shell.fixture.restorePinRead = () => {shell.hypergolic.publishedOpen.pinState = original;};
    window.dispatchEvent(new Event('focus'));
  }, gridAddress);
  await expect.poll(() => page.evaluate(() => (window as any).fixture.transientPinRead)).toBe(true);
  await expect(unpin).not.toHaveAttribute('aria-disabled', 'true');
  await expect(unpin).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => (window as any).fixture.restorePinRead());
  await unpin.click();
  await expect(page.getByRole('button', {name: 'Pin Grid Game to Home', exact: true})).toHaveAttribute('aria-pressed', 'false');
  const reads = await page.evaluate(address => (window as any).fixture.pinReadCounts[address], gridAddress);
  await page.waitForTimeout(650);
  expect(await page.evaluate(address => (window as any).fixture.pinReadCounts[address], gridAddress)).toBe(reads);
  expect(await page.evaluate(() => (window as any).fixture.pinCalls.map((row: string[]) => row[0]))).toEqual(['unpin']);
});


test('compact phone feed keeps search, publisher, age and touch actions visible in both themes', async ({page}, info) => {
  await boot(page, {fullHost: true, community: 'populated', initialPins: [gridAddress]});
  const card = page.locator('#community-recommendation');
  await expect(card.locator('.community-attribution')).toHaveText('Recommended by River Studio');
  await expect(card.locator('img')).toHaveCount(1);
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth', 150);
  const first = page.locator('#results .row').first();
  await expect(first.locator('.row-publisher')).toContainText('by ');
  await expect(first.locator('time')).toHaveAttribute('datetime', /T/);
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 844});
    await expect(page.getByRole('heading', {name: 'Discover', exact: true})).toBeInViewport();
    await expect(page.getByRole('searchbox', {name: 'Search Napplets'})).toBeInViewport();
    expect(await page.locator('#browse-controls').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(65);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      await page.screenshot({path: info.outputPath(`feed-community-${width}-${theme}.png`)});
    }
  }
});

test('community navigation below the page top opens direct details and keeps selection on Back', async ({page}) => {
  await page.setViewportSize({width: 390, height: 500});
  await boot(page, {fullHost: true, community: 'populated'});
  const card = page.locator('#community-recommendation');
  await expect(card.locator('.community-attribution')).toHaveText('Recommended by River Studio');
  await expect(card.locator('.community-position')).toHaveText('1 / 2');
  await expect(page.getByRole('button', {name: 'Previous recommendation'})).toBeDisabled();
  await page.evaluate(() => window.scrollTo(0, 80));
  await page.getByRole('button', {name: 'Next recommendation'}).click();
  await expect(card.locator('.community-position')).toHaveText('2 / 2');
  await expect(page.getByRole('button', {name: 'Next recommendation'})).toBeDisabled();
  const target = card.getByRole('button', {name: 'Details for Relay Tool recommended by River Studio'});
  await target.click();
  await expect(page.locator('#detail-heading')).toHaveText('Relay Tool');
  await page.getByRole('button', {name: 'Back to Discover', exact: true}).click();
  await expect(card.locator('.community-position')).toHaveText('2 / 2');
  await expect(target).toBeFocused();
  await page.getByRole('button', {name: 'Previous recommendation'}).click();
  await expect(card.locator('.community-title')).toHaveText('Grid Game');
  expect(await page.evaluate(() => (window as any).fixture.opens)).toEqual([]);
});

test('a late recommendation stays deferred during search and returns without stealing focus', async ({page}) => {
  await boot(page, {community: 'held'});
  const search = page.getByRole('searchbox', {name: 'Search Napplets'});
  await search.fill('Grid');
  await page.evaluate(() => (window as any).fixture.releaseCommunity());
  await expect.poll(() => page.evaluate(() => (window as any).fixture.communityProfileReads)).toBe(1);
  await expect(page.locator('#community-recommendation')).toBeHidden();
  await expect(search).toBeFocused();
  await page.getByRole('button', {name: 'Discover', exact: true}).click();
  await expect(page.locator('#community-recommendation')).toBeVisible();
  await expect(search).toBeFocused();
});

test('late recommendations leave scrolled rows in place until the user returns to the top', async ({page}) => {
  await page.setViewportSize({width: 390, height: 500});
  const feed = [grid, tool, ...Array.from({length: 6}, (_, index) => manifest({d: `more-${index}`, title: `More app ${index}`, timestamp: clock - 20 - index}))];
  await boot(page, {community: 'held'}, feed);
  await page.getByRole('button', {name: 'Details for More app 3', exact: true}).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await page.evaluate(() => (window as any).fixture.releaseCommunity());
  await expect.poll(() => page.evaluate(() => (window as any).fixture.communityProfileReads)).toBe(1);
  await expect(page.locator('#community-recommendation')).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('#community-recommendation')).toBeVisible();
});

test('zero or invalid recommendations add no empty feed section', async ({page}) => {
  await boot(page, {community: 'invalid'});
  await expect(page.locator('#results .row')).toHaveCount(2);
  await expect(page.locator('#community-recommendation')).toBeHidden();
  await expect(page.locator('.community-app')).toHaveCount(0);
});

test('late verified recommendation names upgrade quietly while preserving the selected app', async ({page}) => {
  await boot(page, {community: 'populated', holdRecommenderProfile: true});
  const card = page.locator('#community-recommendation');
  await expect(card).toBeVisible();
  const before = await card.locator('.community-app').getAttribute('data-community-app');
  await expect(card.locator('.community-attribution')).not.toHaveText('Recommended by River Studio');
  await page.evaluate(() => (window as any).fixture.releaseRecommenderProfile());
  await expect(card.locator('.community-attribution')).toHaveText('Recommended by River Studio');
  expect(await card.locator('.community-app').getAttribute('data-community-app')).toBe(before);
  await expect(card.locator('.community-position')).toHaveText('1 / 2');
});


test('recommendations arriving during detail preserve the active view and the returning row position', async ({page}) => {
  await boot(page, {community: 'held'});
  const row = page.getByRole('button', {name: 'Details for Grid Game', exact: true});
  const before = await row.boundingBox();
  await row.click();
  await expect(page.locator('#detail-heading')).toBeFocused();
  await page.evaluate(() => (window as any).fixture.releaseCommunity());
  await expect.poll(() => page.evaluate(() => (window as any).fixture.communityProfileReads)).toBe(1);
  await expect(page.locator('.community-app')).toHaveCount(0);
  await expect(page.locator('#detail-heading')).toBeFocused();
  await page.getByRole('button', {name: 'Back to Discover', exact: true}).click();
  await expect(row).toBeFocused();
  expect(await row.boundingBox()).toEqual(before);
  await expect(page.locator('#community-recommendation')).toBeHidden();
});


test('same-publisher apps have legible title initials and stable distinct colours in both themes', async ({page}, info) => {
  const faultline = manifest({d: 'faultline', title: 'Faultline'});
  const duck = manifest({d: 'duck-duck-duel', title: 'Duck Duck Duel', timestamp: clock - 11});
  await boot(page, {}, [faultline, duck]);
  const first = page.locator('.row').filter({has: page.getByRole('button', {name: 'Details for Faultline', exact: true})}).locator('.app-initials');
  const second = page.locator('.row').filter({has: page.getByRole('button', {name: 'Details for Duck Duck Duel', exact: true})}).locator('.app-initials');
  await expect(first).toHaveText('F'); await expect(second).toHaveText('DD');
  const colours = async () => Promise.all([first, second].map(locator => locator.evaluate(el => {
    const style = getComputedStyle(el); return {background: style.backgroundColor, ink: style.color};
  })));
  const initial = await colours();
  expect(initial[0]!.background).not.toBe(initial[1]!.background);
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    expect(await colours()).toEqual(initial);
    await page.screenshot({path: info.outputPath(`initials-${theme}.png`)});
    for (const colour of initial) {
      const luminance = (rgb: string) => rgb.match(/\d+/g)!.slice(0, 3).map(Number).map(value => {
        const channel = value / 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index]!, 0);
      expect((luminance(colour.background) + .05) / (luminance(colour.ink) + .05)).toBeGreaterThan(4.5);
    }
  }
  await page.getByRole('button', {name: 'Details for Faultline', exact: true}).click();
  await expect(page.locator('.app-icon-large .tile-pattern i')).toHaveCount(9);
});

test('title initials remain during artwork loading and verified art replaces them cleanly', async ({page}) => {
  await boot(page, {holdArtwork: true});
  const icon = page.locator('.row').filter({has: page.getByRole('button', {name: 'Details for Grid Game', exact: true})}).locator('.app-icon');
  await expect(icon.locator('.app-initials')).toHaveText('GG');
  await expect(icon.locator('img')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => typeof (window as any).fixture.releaseArtwork)).toBe('function');
  await page.evaluate(() => (window as any).fixture.releaseArtwork());
  await expect(icon.locator('img')).toHaveJSProperty('naturalWidth', 150);
  await expect(icon.locator('.app-initials')).toHaveCount(0);
});

test('failed signed artwork leaves the same readable fallback in a row and its recommendation', async ({page}) => {
  await boot(page, {community: 'populated', failArtwork: true});
  const card = page.locator('#community-recommendation');
  await expect(card.getByRole('heading', {name: 'Recommended', exact: true})).toBeVisible();
  await expect(card.locator('.app-initials')).toHaveText('GG');
  const row = page.locator('.row').filter({has: page.getByRole('button', {name: 'Details for Grid Game', exact: true})});
  await expect(row.locator('.app-initials')).toHaveText('GG');
  expect(await card.locator('.app-initials').evaluate(el => getComputedStyle(el).backgroundColor))
    .toBe(await row.locator('.app-initials').evaluate(el => getComputedStyle(el).backgroundColor));
  await expect(card.locator('img')).toHaveCount(0);
  await expect(row.locator('img')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).fixture.resourceUrls.length)).toBeGreaterThan(0);
});
