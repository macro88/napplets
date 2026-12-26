import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const act = (page: Page, s: string) =>
  page
    .locator('[data-act="' + s + '"]:visible')
    .first()
    .click();
const square = (page: Page, coord: string) => page.locator('[data-act="sq:' + coord + '"]');
const board = (page: Page) => page.locator('.battle-board canvas.game');
const selected = (page: Page) => page.locator('[data-act^="board:"][aria-pressed=true]:visible');

async function start(page: Page) {
  await page.setContent(html);
  await act(page, 'local');
  await act(page, 'start');
}

// At phone size both cameras project the white king's pawn near the same
// point. Pass and Play turns the black pawn toward the second player.
async function tapBoard(page: Page, x: number, y: number) {
  const canvas = board(page);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + x * box!.width, box!.y + y * box!.height);
}

for (const [id, name] of [
  [1, 'Battle'],
  [2, 'Battle 3D'],
] as const) {
  test(name + ' accepts real board taps, rotates and obeys reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    const hasGL =
      id === 1 || (await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')));
    await act(page, 'board:' + id);
    // Some headless webviews lack WebGL. Exercise the same input path after fallback.
    await expect(selected(page)).toHaveText(hasGL ? name : 'Battle');
    const three = id === 2 && hasGL;
    await expect(page.locator('.battle-board canvas.sky')).toHaveCount(three ? 1 : 0);
    await expect(board(page)).toBeVisible();
    expect(
      await board(page).evaluate((c: HTMLCanvasElement) => {
        const blank = document.createElement('canvas');
        blank.width = c.width;
        blank.height = c.height;
        return c.width > 0 && c.height > 0 && c.toDataURL() !== blank.toDataURL();
      }),
    ).toBe(true);
    await tapBoard(page, 0.55, 0.74);
    await expect(square(page, 'e4')).toHaveAttribute('aria-label', /legal move/);
    await tapBoard(page, 0.55, 0.57);
    await expect(square(page, 'e4')).toHaveAttribute('aria-label', /White pawn/);
    await tapBoard(page, 0.55, 0.74);
    await expect(square(page, 'd5')).toHaveAttribute('aria-label', /legal move/);
    await tapBoard(page, 0.55, 0.57);
    await expect(square(page, 'd5')).toHaveAttribute('aria-label', /Black pawn/);
    await tapBoard(page, 0.55, 0.57);
    await expect(square(page, 'd5')).toHaveAttribute('aria-label', /legal move/);
    await tapBoard(page, 0.45, three ? 0.52 : 0.48);
    await expect(square(page, 'd5')).toHaveAttribute('aria-label', /White pawn/);
    await expect(page.locator('.notation')).toContainText('exd5');
    await expect(page.locator('.battle-board.animating')).toHaveCount(0);
    await expect(page.locator('[data-act="skip"]')).not.toBeVisible();
    if (three) {
      // The renderer must release its input handlers along with a lost WebGL context.
      await board(page).dispatchEvent('webglcontextlost');
      await expect(selected(page)).toHaveText('Battle');
      await expect(page.locator('canvas.sky')).toHaveCount(0);
      await expect(square(page, 'd5')).toHaveAttribute('aria-label', /White pawn/);
      await square(page, 'g8').press('Enter');
      await square(page, 'f6').press('Enter');
      await expect(page.locator('.notation span')).toHaveCount(4);
    }
  });
}

test('switching during a capture preserves the position, turn and clock', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await page.setContent(html);
  await act(page, 'local');
  await page.locator('select[name=clock]').selectOption('3+2');
  await act(page, 'start');
  for (const s of ['e2', 'e4', 'd7', 'd5']) await act(page, 'sq:' + s);
  await act(page, 'board:2');
  await square(page, 'e4').press('Enter');
  await square(page, 'd5').press('Enter');
  await page.clock.runFor(32);
  await expect(page.locator('.battle-board.animating')).toBeVisible();
  const clocks = page.locator('[data-time]:visible');
  const times = await clocks.allTextContents();
  expect(times).toHaveLength(2);
  await act(page, 'board:0');
  await expect(page.locator('.battle-board')).toHaveCount(0);
  await expect(clocks).toHaveText(times);
  await expect(page.locator('.notation span')).toHaveCount(3);
  await expect(square(page, 'd5')).toHaveAttribute('aria-label', /White pawn/);
  await act(page, 'board:1');
  await expect(selected(page)).toHaveText('Battle');
  await expect(board(page)).toBeVisible();
  await expect(clocks).toHaveText(times);
  await page.clock.fastForward(2200);
  expect(await clocks.allTextContents()).not.toEqual(times);
  await square(page, 'g8').press('Enter');
  await square(page, 'f6').press('Enter');
  await expect(page.locator('.notation span')).toHaveCount(4);
  await expect(square(page, 'f6')).toHaveAttribute('aria-label', /Black knight/);
});

test('WebGL unavailability falls back to playable illustrated Battle', async ({ page }) => {
  await page.setContent(
    html.replace(
      '<head>',
      `<head><script>
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  </script>`,
    ),
  );
  await act(page, 'local');
  await act(page, 'start');
  await act(page, 'sq:e2');
  await act(page, 'sq:e4');
  await act(page, 'board:2');
  await expect(selected(page)).toHaveText('Battle');
  await expect(page.getByText(/3D unavailable/)).toBeVisible();
  await expect(page.locator('canvas.sky')).toHaveCount(0);
  await expect(board(page)).toBeVisible();
  await expect(square(page, 'e4')).toHaveAttribute('aria-label', /White pawn/);
  await square(page, 'e7').press('Enter');
  await square(page, 'e5').press('Enter');
  await expect(page.locator('.notation span')).toHaveCount(2);
});

test('a fresh guest restores the selected view and the saved game through shell storage', async ({
  page,
  context,
}) => {
  const slots = new Map<string, string>();
  await context.exposeFunction('readSlot', (key: string) => slots.get(key) ?? null);
  await context.exposeFunction('writeSlot', (key: string, value: string) => {
    slots.set(key, value);
  });
  const guest = html.replace(
    '<head>',
    '<head><script>window.napplet = {storage:{getItem:window.readSlot,setItem:window.writeSlot}}</script>',
  );
  await page.setContent(guest);
  await act(page, 'local');
  await act(page, 'start');
  await act(page, 'sq:e2');
  await act(page, 'sq:e4');
  await act(page, 'board:1');
  const key = 'chessmesh.v1.local';
  await expect
    .poll(() => {
      const data = slots.get(key + '.' + slots.get(key));
      return data && JSON.parse(data).style;
    })
    .toBe('battle');
  const other = await context.newPage();
  await other.setContent(guest);
  await other.locator('[data-act^="open:"]').first().click();
  await act(other, 'resume');
  await expect(selected(other)).toHaveText('Battle');
  await expect(board(other)).toBeVisible();
  await expect(square(other, 'e4')).toHaveAttribute('aria-label', /White pawn/);
  await expect(other.locator('.notation span')).toHaveCount(1);
});

test('orbiting and resetting the 3D camera preserves the turn and selection', async ({ page }) => {
  await start(page);
  test.skip(!(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))), 'No WebGL 2');
  await act(page, 'board:2');
  await tapBoard(page, 0.55, 0.74);
  await expect(square(page, 'e2')).toHaveAttribute('aria-pressed', 'true');
  const canvas = board(page);
  const box = (await canvas.boundingBox())!;
  const pixels = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await pixels();
  await page.mouse.move(box.x + 60, box.y + 90);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 130, { steps: 5 });
  await page.mouse.up();
  expect((await pixels()) === before).toBe(false);
  await act(page, 'resetCamera');
  await expect(page.locator('[data-act=resetCamera]')).toBeHidden();
  await expect(square(page, 'e2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.notation span')).toHaveCount(0);
  await tapBoard(page, 0.55, 0.57);
  await expect(square(page, 'e4')).toHaveAttribute('aria-label', /White pawn/);
});
