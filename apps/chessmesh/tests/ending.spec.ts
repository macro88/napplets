import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { accentFills } from '@napplets/family-kit/testing';
import { apply, legal, start } from '../src/rules.ts';

const html = readFileSync('dist/index.html', 'utf8');
const tap = (page: Page, action: string) =>
  page.locator('[data-act="' + action + '"]:visible').first().click();

async function play(page: Page, line: string) {
  for (const move of line.split(' ')) {
    await tap(page, 'sq:' + move.slice(0, 2));
    await tap(page, 'sq:' + move.slice(2));
  }
}

test('a mating capture ends computer practice and keeps the last Battle scene skippable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.setContent(html);
  await tap(page, 'computer');
  await tap(page, 'level:0');
  // Steer Easy through legal replies. Keep the actual computer scheduler, rules and rendering.
  let p = start;
  const random: number[] = [];
  for (const m of 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6'.split(' ')) {
    const all = legal(p);
    expect(all).toContain(m);
    if (p.turn) random.push((all.indexOf(m) + 0.5) / all.length);
    p = apply(p, m);
  }
  await page.evaluate(values => { Math.random = () => values.shift() ?? 0; }, random);
  await tap(page, 'start');
  for (const [i, move] of ['e2e4', 'd1h5', 'f1c4'].entries()) {
    await play(page, move);
    await expect(page.locator('.notation span')).toHaveCount((i + 1) * 2);
  }
  await tap(page, 'board:1');
  await page.locator('[data-act="sq:h5"]').press('Enter');
  await page.locator('[data-act="sq:f7"]').press('Enter');
  await expect(page.getByRole('heading', { name: 'Checkmate', exact: true })).toBeInViewport();
  await expect(page.getByText('You win', { exact: true })).toBeVisible();
  await expect(page.locator('.result .battle-board.animating canvas.game')).toBeVisible();
  await tap(page, 'skip');
  await expect(page.locator('.battle-board.animating')).toHaveCount(0);
  await expect(page.locator('.result .battle-board canvas.game')).toBeVisible();
  await expect(page.locator('.result')).toContainText('1 – 0');
  await expect(page.locator('.result')).toContainText('Qxf7#');
  await expect(page.locator('.board.live')).toHaveCount(0);
  expect(await page.evaluate(accentFills)).toEqual(['Review game']);
  await tap(page, 'replay');
  await expect(page.locator('.notation')).toContainText('Qxf7#');
  await tap(page, 'rematch');
  await expect(page.getByText('Start practice')).toBeVisible();
});

test('stalemate is an immediate draw with the final position, including on small screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.setContent(html);
  await tap(page, 'local');
  await tap(page, 'start');
  await play(page, 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 a5c7 a6h6 h2h4 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6');
  await expect(page.getByRole('heading', { name: 'Stalemate', exact: true })).toBeInViewport();
  await expect(page.locator('.result')).toContainText('Draw');
  await expect(page.locator('.result')).toContainText('½ – ½');
  await expect(page.locator('.result .board .cell')).toHaveCount(64);
  await expect(page.locator('[data-act^="sq:"]')).toHaveCount(0);
  await expect(page.getByText('Review game')).toBeInViewport();
  await tap(page, 'home');
  await expect(page.getByText('Play nearby', { exact: true })).toBeVisible();
});

test('a terminal move replaces the board controls and announces the winner', async ({ page }) => {
  await page.setContent(html);
  await tap(page, 'local');
  await tap(page, 'start');
  await play(page, 'f2f3 e7e5 g2g4 d8h4');
  await expect(page.getByRole('heading', { name: 'Checkmate', exact: true })).toBeFocused();
  await expect(page.locator('.result')).toContainText('Black wins');
  await expect(page.locator('.result')).toContainText('0 – 1');
  await expect(page.getByText('White to move')).toHaveCount(0);
  await page.setViewportSize({ width: 200, height: 160 });
  expect(await page.locator('#app').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

for (const [action, reason] of [['draw', 'Draw agreed'], ['resign', 'Resignation']]) {
  test(reason + ' replaces the confirmation screen', async ({ page }) => {
    await page.setContent(html);
    await tap(page, 'local');
    await tap(page, 'start');
    await tap(page, 'options');
    await tap(page, action!);
    await tap(page, 'confirm');
    await expect(page.getByRole('heading', { name: reason, exact: true })).toBeInViewport();
    await expect(page.locator('#result-summary')).toContainText(action === 'draw' ? 'Draw' : 'Black wins');
    await expect(page.locator('[data-act="confirm"]')).toHaveCount(0);
  });
}

test('a threefold claim ends the game without waiting for fivefold repetition', async ({ page }) => {
  await page.setContent(html);
  await tap(page, 'local');
  await tap(page, 'start');
  await play(page, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  await tap(page, 'options');
  await tap(page, 'claim');
  await expect(page.getByRole('heading', { name: 'Threefold repetition' })).toBeInViewport();
  await expect(page.locator('#result-summary')).toContainText('Draw');
});

test('a timeout replaces open options and freezes the final score', async ({ page }) => {
  await page.clock.install();
  await page.setContent(html);
  await tap(page, 'local');
  await page.locator('select[name=clock]').selectOption('1+0');
  await tap(page, 'start');
  await tap(page, 'options');
  await page.clock.fastForward(61000);
  await expect(page.getByRole('heading', { name: 'Time expired' })).toBeInViewport();
  await expect(page.locator('#result-summary')).toContainText('Black wins');
  await page.clock.fastForward(61000);
  await expect(page.locator('#result-summary')).toContainText('0 – 1');
});
