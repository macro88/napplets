import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { legal, replay } from '../src/rules.ts';

const html = readFileSync('dist/index.html', 'utf8');
const act = (page: Page, action: string) =>
  page
    .locator('[data-act="' + action + '"]:visible')
    .first()
    .click();
const square = (page: Page, coord: string) => page.locator('[data-act="sq:' + coord + '"]');
const playing = (page: Page) => page.locator('.battle-board.animating');
const notation = (page: Page) => page.locator('.notation span');

async function practice(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await page.setContent(html);
  await act(page, 'computer');
}

// Medium responds to b4 with a5, then recaptures with the rook.
// Switch after those first two plies to isolate the fight from quiet-move timing.
async function capture(page: Page, mode: 'untimed' | 'timed' | 'quiet' = 'untimed') {
  await practice(page);
  if (mode !== 'untimed') await page.locator('select[name=clock]').selectOption('3+2');
  if (mode === 'quiet') {
    await act(page, 'level:0');
    const choose = (line: string[], reply: string) => {
      const moves = legal(replay(line).p);
      expect(moves).toContain(reply);
      return (moves.indexOf(reply) + 0.5) / moves.length;
    };
    await page.evaluate(
      (choices) => {
        Math.random = () => choices.shift() ?? 0;
      },
      [choose(['b2b4'], 'a7a5'), choose(['b2b4', 'a7a5', 'b4a5'], 'b7b6')],
    );
  }
  await page.getByText('Start practice').click();
  await act(page, 'sq:b2');
  await act(page, 'sq:b4');
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(2);
  await act(page, 'board:1');
  await square(page, 'b4').press('Enter');
  await square(page, 'a5').press('Enter');
  await page.clock.runFor(32);
}

// Fingerprint the board pixels alone, excluding clocks, notation and controls.
const pixels = (page: Page) =>
  page.locator('.battle-board canvas.game').evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d')!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 0;
    for (let i = 0; i < data.length; i += 16) hash = (31 * hash + data[i]!) | 0;
    return hash;
  });

test('an untimed quiet move animates on the board before the computer replies', async ({ page }) => {
  await practice(page);
  await act(page, 'board:1');
  await act(page, 'start');
  await square(page, 'b2').press('Enter');
  await square(page, 'b4').press('Enter');
  await page.clock.runFor(32);
  const start = await pixels(page);
  await page.clock.fastForward(500);
  await expect(playing(page)).toBeVisible();
  expect(await pixels(page)).not.toEqual(start);
  await expect(notation(page)).toHaveCount(1);
  await page.clock.fastForward(650);
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(2);
  await expect(square(page, 'a5')).toHaveAttribute('aria-label', /Black pawn/);
});

test('untimed practice plays the capture before the computer recaptures', async ({ page }) => {
  await capture(page);
  const start = await pixels(page);
  expect(start).not.toBe(0);
  await page.clock.fastForward(3100);
  await expect(notation(page)).toHaveCount(3);
  await expect(playing(page)).toBeVisible();
  expect(await pixels(page)).not.toEqual(start);
  await page.clock.fastForward(2900);
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(4);
  await expect(square(page, 'a5')).toHaveAttribute('aria-label', /Black rook/);
  await expect(playing(page)).toBeVisible();
  await act(page, 'skip');
  await expect(playing(page)).toHaveCount(0);
  await expect(page.locator('.battle-board canvas.game')).toBeVisible();
});

for (const action of ['skip', 'board:0'])
  test(action + ' releases an untimed computer reply without waiting for playback', async ({ page }) => {
    await capture(page);
    await act(page, action);
    await expect(playing(page)).toHaveCount(0);
    await page.clock.fastForward(300);
    await expect(notation(page)).toHaveCount(4);
    await page.clock.fastForward(6500);
    await expect(notation(page)).toHaveCount(4);
  });

test('pausing during a capture leaves the computer turn for resume', async ({ page }) => {
  await capture(page);
  await act(page, 'pause');
  await page.clock.fastForward(6500);
  await act(page, 'resume');
  await expect(notation(page)).toHaveCount(3);
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(4);
});

test('a timed computer recapture starts a fresh fight without delaying play', async ({ page }) => {
  await capture(page, 'timed');
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(4);
  await page.clock.runFor(32);
  await page.clock.fastForward(770);
  await expect(playing(page)).toBeVisible();
  await page.clock.fastForward(300);
  await expect(playing(page)).toHaveCount(0);
});

test('a quiet timed reply takes precedence over the preceding fight', async ({ page }) => {
  await capture(page, 'quiet');
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(4);
  await expect(square(page, 'b6')).toHaveAttribute('aria-label', /Black pawn/);
  await page.clock.runFor(32);
  await page.clock.fastForward(300);
  await expect(playing(page)).toHaveCount(0);
  await square(page, 'e2').press('Enter');
  await square(page, 'e4').press('Enter');
  await expect(notation(page)).toHaveCount(5);
});

test('reduced motion takes the immediate computer path in untimed practice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await capture(page);
  await expect(playing(page)).toHaveCount(0);
  await page.clock.fastForward(300);
  await expect(notation(page)).toHaveCount(4);
  await expect(playing(page)).toHaveCount(0);
});
