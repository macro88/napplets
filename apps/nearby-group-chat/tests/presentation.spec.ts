import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('the Discover listing ships an embedded icon and recoverable screenshots', async () => {
  const dist = new URL('../dist/', import.meta.url);
  const html = await readFile(new URL('index.html', dist), 'utf8');
  const manifest = JSON.parse(await readFile(new URL('.nip5a-manifest.json', dist), 'utf8'));
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const icon = html.match(/<link rel="icon" href="data:image\/webp;base64,([^"]+)"/);
  expect(icon).toBeTruthy();
  expect(manifest.tags.filter(([key]: string[]) => key === 'icon')).toEqual([
    ['icon', hash(Buffer.from(icon![1]!, 'base64')), 'image/webp'],
  ]);
  const shots: string[][] = manifest.tags.filter(([key]: string[]) => key === 'screenshot');
  expect(shots.length).toBeGreaterThanOrEqual(1);
  for (const shot of shots) {
    const digest = shot.find(field => field.startsWith('x '))!.slice(2);
    expect(shot).toContain('m image/webp');
    expect(shot.some(field => /^alt .+/.test(field))).toBe(true);
    expect(hash(await readFile(new URL(digest + '.webp', dist)))).toBe(digest);
  }
});
