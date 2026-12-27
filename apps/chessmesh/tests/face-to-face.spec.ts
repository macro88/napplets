import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const act = (page: Page, id: string) => page.locator('[data-act="' + id + '"]:visible').first().click();
const square = (page: Page, name: string) => page.locator('[data-act="sq:' + name + '"]');
const turn = 'matrix(-1, 0, 0, -1, 0, 0)';

async function start(page: Page, style = 0) {
  await page.setContent(html);
  await act(page, 'local');
  await act(page, 'rotate:1');
  await act(page, 'board:' + style);
  await act(page, 'start');
}

test('opposite seats keep their squares and clocks while Classic pieces turn', async ({ page }) => {
  await start(page);
  const e7 = square(page, 'e7');
  const before = await e7.boundingBox();
  const top = page.locator('.player:visible').first();
  await expect(top).toHaveCSS('transform', turn);
  await expect(top).toContainText('Black');
  await expect(e7.locator('svg')).toHaveCSS('transform', 'none');
  await act(page, 'sq:e2');
  await act(page, 'sq:e4');
  expect(await e7.boundingBox()).toEqual(before);
  await expect(e7.locator('svg')).toHaveCSS('transform', turn);
  await expect(square(page, 'e4').locator('svg')).toHaveCSS('transform', turn);
  await expect(top).toContainText('Black to move');
  await act(page, 'pause');
  await act(page, 'resume');
  await expect(e7.locator('svg')).toHaveCSS('transform', turn);
  await act(page, 'sq:e7');
  await act(page, 'sq:e5');
  await expect(square(page, 'e5').locator('svg')).toHaveCSS('transform', 'none');
  await act(page, 'options');
  await act(page, 'flip');
  await act(page, 'close');
  await expect(top).toContainText('White to move');
  await expect(square(page, 'e4').locator('svg')).toHaveCSS('transform', turn);
});

test('the promotion chooser faces the player across the table', async ({ page }) => {
  await start(page);
  for (const m of 'g2g3 b7b5 f1g2 b5b4 d2d3 b4b3 e2e3 b3a2 g1f3 a2b1'.split(' ')) {
    await act(page, 'sq:' + m.slice(0, 2));
    await act(page, 'sq:' + m.slice(2));
  }
  await expect(page.getByRole('dialog')).toHaveCSS('transform', turn);
  await act(page, 'promote:a2b1q');
  await expect(square(page, 'b1')).toHaveAttribute('aria-label', /Black queen/);
  await expect(square(page, 'b1').locator('svg')).toHaveCSS('transform', 'none');
});

for (const [style, name] of [[1, 'Battle'], [2, 'Battle 3D']] as const) {
  test(name + ' keeps the same physical files when tapping from opposite seats', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page, style);
    const board = page.locator('.battle-board');
    await board.scrollIntoViewIfNeeded();
    const box = (await board.boundingBox())!;
    const tap = (file: number, rank: number) =>
      page.mouse.click(box.x + file * box.width, box.y + rank * box.height);
    await tap(0.555, 0.73);
    await expect(square(page, 'e4')).toHaveAttribute('aria-label', /legal move/);
    await tap(0.555, 0.55);
    await expect(board).toHaveCSS('transform', turn);
    expect(await board.boundingBox()).toEqual(box);
    await tap(0.445, 0.27);
    await expect(square(page, 'd5')).toHaveAttribute('aria-label', /legal move/);
    await tap(0.445, 0.45);
    await expect(board).toHaveCSS('transform', 'none');
    await tap(0.555, 0.55);
    await tap(0.445, 0.45);
    await expect(square(page, 'd5')).toHaveAttribute('aria-label', /White pawn/);
    await expect(board).toHaveCSS('transform', turn);
    await act(page, 'board:0');
    await expect(square(page, 'd5').locator('svg')).toHaveCSS('transform', turn);
  });
}

test('the Battle handoff waits for playback and also follows Skip', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await start(page, 1);
  const board = page.locator('.battle-board');
  const move = async (a: string, b: string) => {
    await square(page, a).press('Enter');
    await square(page, b).press('Enter');
  };
  await move('e2', 'e4');
  await expect(board).toHaveCSS('transform', 'none');
  await page.clock.runFor(1200);
  await expect(board).toHaveCSS('transform', turn);
  await move('d7', 'd5');
  await expect(board).toHaveCSS('transform', turn);
  await act(page, 'skip');
  await expect(board).toHaveCSS('transform', 'none');
  await move('e4', 'd5');
  await expect(board).toHaveCSS('transform', 'none');
  await act(page, 'skip');
  await expect(board).toHaveCSS('transform', turn);
  await expect(square(page, 'd5')).toHaveAttribute('aria-label', /White pawn/);
});
