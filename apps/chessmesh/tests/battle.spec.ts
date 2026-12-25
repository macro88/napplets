import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { legal, replay } from '../src/rules.ts';

const html = readFileSync('dist/index.html', 'utf8');
const act = (page: Page, action: string) =>
  page.locator('[data-act="' + action + '"]:visible').first().click();

// Medium responds to b4 with a5, then recaptures with the rook.
// Control the guest clock so the assertions sample actual frames without racing CI.
async function capture(page: Page, mode: 'untimed' | 'timed' | 'quiet' = 'untimed') {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await page.setContent(html);
  await act(page, 'computer');
  if (mode !== 'untimed') await page.locator('select[name=clock]').selectOption('3+2');
  if (mode === 'quiet') {
    // Steer Easy to a non-capturing reply so the preceding scene can continue.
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
  await act(page, 'board:1');
  await page.getByText('Start practice').click();
  await act(page, 'sq:b2');
  await act(page, 'sq:b4');
  await page.clock.fastForward(300);
  await expect(page.locator('.notation span')).toHaveCount(2);
  await act(page, 'sq:b4');
  await act(page, 'sq:a5');
  await page.clock.runFor(32);
}

// Sample the advancing side of the canvas, not the Skip button or ticking clocks.
const pixels = (page: Page) =>
  page.locator('.scene canvas').evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d')!;
    return Array.from(ctx.getImageData(0, 160, 460, 1).data);
  });

test('untimed practice plays the capture before the computer recaptures', async ({ page }) => {
  await capture(page);
  const start = await pixels(page);
  expect(start.some(Boolean)).toBe(true);
  await page.clock.fastForward(1450);
  expect(await page.locator('.notation span').count()).toBe(3);
  expect(await pixels(page)).not.toEqual(start);
  await page.clock.fastForward(1650);
  await page.clock.fastForward(300);
  await expect(page.locator('.notation span')).toHaveCount(4);
  await expect(page.locator('[data-act="sq:a5"]')).toHaveAttribute('aria-label', /Black rook/);
  await expect(page.locator('.scene')).toBeVisible();
  await act(page, 'skip');
  await expect(page.locator('.scene')).toHaveCount(0);
});

for (const action of ['skip', 'board:0'])
  test(action + ' releases an untimed computer reply without waiting for playback', async ({ page }) => {
    await capture(page);
    await act(page, action);
    await expect(page.locator('.scene')).toHaveCount(0);
    await page.clock.fastForward(300);
    await expect(page.locator('.notation span')).toHaveCount(4);
    await page.clock.fastForward(3500);
    await expect(page.locator('.notation span')).toHaveCount(4);
  });

test('pausing during a capture leaves the computer turn for resume', async ({ page }) => {
  await capture(page);
  await act(page, 'pause');
  await page.clock.fastForward(3500);
  await act(page, 'resume');
  await expect(page.locator('.notation span')).toHaveCount(3);
  await page.clock.fastForward(300);
  await expect(page.locator('.notation span')).toHaveCount(4);
});

test('a timed computer recapture starts a fresh scene without delaying play', async ({ page }) => {
  await capture(page, 'timed');
  await page.clock.fastForward(300);
  await expect(page.locator('.notation span')).toHaveCount(4);
  await page.clock.runFor(32);
  await page.clock.fastForward(770);
  await expect(page.locator('.scene')).toBeVisible();
  await page.clock.fastForward(300);
  await expect(page.locator('.scene')).toHaveCount(0);
});

test('a quiet timed reply keeps the scene playing until the human moves', async ({ page }) => {
  await capture(page, 'quiet');
  await page.clock.fastForward(300);
  await expect(page.locator('.notation span')).toHaveCount(4);
  expect(await page.locator('.scene').count()).toBe(1);
  await act(page, 'sq:e2');
  await act(page, 'sq:e4');
  await expect(page.locator('.notation span')).toHaveCount(5);
  await expect(page.locator('.scene')).toHaveCount(0);
});

test('reduced motion takes the immediate computer path in untimed practice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await capture(page);
  await expect(page.locator('.scene')).toHaveCount(0);
  await page.clock.fastForward(300);
  await expect(page.locator('.notation span')).toHaveCount(4);
  await expect(page.locator('.scene')).toHaveCount(0);
});
