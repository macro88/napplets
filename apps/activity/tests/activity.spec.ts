import { test, expect, type Page } from '@playwright/test';
import { accentFills, contrastOf } from '@napplets/family-kit/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installNotesHost } from '../../../gallery/notes-host.js';
import { createHash } from 'node:crypto';
import trace from './model-traces.json' with { type: 'json' };
import {
  installActivityHost,
  activityPhotos,
} from '../../../gallery/activity-host.js';

const read = (file: string) =>
  readFileSync(new URL('../' + file, import.meta.url));
const html = read('dist/index.html');
const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const run = (page: Page, code: string) =>
  page.evaluate('(()=>{const d=activityDemo;' + code + '})()');
async function open(page: Page, setup = '', photos = false) {
  let images = {};
  if (photos) {
    await page.route('https://activity.test/sample-art.png', (r) =>
      r.fulfill({
        body: read('design/coast-journal.png'),
        contentType: 'image/png',
      }),
    );
    await page.route('https://activity.test/art', (r) =>
      r.fulfill({ body: '<html></html>', contentType: 'text/html' }),
    );
    await page.goto('https://activity.test/art');
    images = await page.evaluate(activityPhotos);
  }
  await page.addInitScript({
    content:
      '(' +
      installActivityHost.toString() +
      ')(' +
      JSON.stringify({ images }) +
      ');{const d=activityDemo;' +
      setup +
      '}',
  });
  await page.route('https://activity.test/', (r) =>
    r.fulfill({ body: html, contentType: 'text/html' }),
  );
  await page.goto('https://activity.test/');
}
const reply = (p: Page) =>
  p
    .locator('#stream')
    .getByRole('button', { name: 'Reply to Maya Chen' })
    .first()
    .click();
const send = (p: Page) => p.locator('form button').click();
const refresh = async (p: Page) => {
  await p.locator('#more').click();
  await p.getByRole('button', { name: 'Refresh', exact: true }).click();
};
test('manifest hashes and minimum capabilities', () => {
  const tags = JSON.parse(read('dist/.nip5a-manifest.json').toString()).tags;
  expect(tags).toContainEqual(['x', digest(html)]);
  expect(tags).toContainEqual([
    'icon',
    digest(read('artwork/activity.webp')),
    'image/webp',
  ]);
  for (const [k, v] of Object.entries({
    R: ['identity', 'outbox', 'storage'],
    O: ['common', 'intent', 'relay', 'resource', 'theme'],
  }))
    expect(
      tags
        .filter((t) => t[0] === k)
        .map((t) => t[1])
        .sort(),
    ).toEqual(v);
  for (const name of ['reply', 'conversations'])
    expect(
      tags.some((t) =>
        t.includes('x ' + digest(read('artwork/' + name + '.png'))),
      ),
    ).toBe(true);
  expect(html.toString()).not.toMatch(
    /<script[^>]*\ssrc=|<link[^>]*rel="stylesheet"|activityDemo|sample.invalid/,
  );
});
test('01, 02, 10, 11 and 17 · conversation attribution, deduplication and separate actor lists', async ({
  page,
}) => {
  await open(
    page,
    "d.make(d.maya,4,'private words',[['p',d.me]]);d.events.push(d.question)",
  );
  await expect(page.locator('article')).toHaveCount(3);
  await expect(page.locator('#stream')).toContainText('Quoted your note');
  await expect(page.locator('#stream')).not.toContainText('same question');
  await page.locator('#all').click();
  await expect(page.getByText('Replied to Maya Chen')).toBeVisible();
  await expect(page.locator('.group')).toHaveCount(2);
  await page.getByText('Becca Lane and 39 others reacted').click();
  await page.getByText('View all 40 reactions').click();
  await expect(page.locator('.person')).toHaveCount(40);
  await expect(page.locator('.person').first()).toContainText('❤️');
  await expect(page.locator('.person time')).toHaveCount(40);
  await page.getByText('Jo North and 11 others reposted').click();
  await page.getByText('View all 12 reposts').click();
  await expect(page.locator('.person')).toHaveCount(52);
  await expect(page.locator('body')).not.toContainText('private words');
  expect(
    await run(
      page,
      'return d.queries.flat().some(f=>f.kinds?.some(k=>[4,1059,14].includes(k)))',
    ),
  ).toBe(false);
});
test('03 and 04 · visible only, scoped mark all and local restart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 390 });
  await open(page, 'd.arrive(12)');
  await expect(page.locator('article')).toHaveCount(15);
  await expect(page.locator('article').first().locator('.new')).toHaveCount(0);
  await expect(page.locator('article').last().locator('.new')).toHaveCount(1);
  await page.locator('#more').click();
  await page.getByText('Mark all conversations as read').click();
  await expect(page.locator('.new')).toHaveCount(0);
  await page.locator('#all').click();
  await page.locator('.group').first().click();
  await expect(page.locator('.person .new')).toHaveCount(3);
  await page.getByText('Mark all as read').click();
  await expect(page.locator('.new')).toHaveCount(0);
  const memory = await run(page, 'return [...d.memory]');
  await page.addInitScript({
    content: 'window.saved=' + JSON.stringify(memory),
  });
  await page.reload();
  await run(
    page,
    'for(const [k,v] of saved)d.memory.set(k,v);d.change("");d.change(d.me)',
  );
  await expect(page.locator('#all')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.new')).toHaveCount(0);
});
test('05 · frozen batch starts at oldest and includes a late older reply once', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('article')).toHaveCount(3);
  const first = await page.locator('article').first().boundingBox();
  await run(page, 'd.arrive()');
  await expect(page.getByText('↑ 5 new replies')).toBeVisible();
  expect((await page.locator('article').first().boundingBox())?.y).toBe(
    first?.y,
  );
  await page.locator('#cue button').click();
  await expect(page.locator('article:focus')).toContainText('New question 1');
  await run(
    page,
    "const e=d.make(d.lee,1111,'Older reply',d.first,d.now-9000);d.emit(e);d.emit(e)",
  );
  await page.getByText('↑ 1 new reply').click();
  await expect(page.locator('article:focus')).toContainText('Older reply');
});
test('06, 07, 09 · exact public target, refusal, account isolation and NIP-22 reply', async ({
  page,
}) => {
  await open(
    page,
    "napplet.intent={available:async()=>({archetype:'note',available:true,candidates:[{contracts:[{convention:'napplet:note/open',params:['target']}]}]}),open:async(...args)=>{d.request=args;return {ok:false}}};d.decline=true",
  );
  await reply(page);
  const text =
    'Yes, a polariser on a 35 mm lens.\nThe water was perfectly still.';
  await page.locator('textarea').fill(text);
  await send(page);
  await expect(page.locator('form')).toContainText('Draft kept');
  await page.locator('#detail header button').last().click();
  await expect(page.locator('#reader')).toContainText('No compatible reader');
  expect(
    await run(
      page,
      'return d.request',
    ),
  ).toBeUndefined();
  await run(page, 'd.change(d.second)');
  await expect(page.locator('textarea')).toHaveCount(0);
  await expect(page.locator('#stream')).not.toContainText('Maya');
  await run(page, 'd.decline=false;d.change(d.me)');
  await expect(page.locator('textarea')).toHaveValue(text);
  await page.locator('#detail header button').first().click();
  await page.getByRole('button', { name: 'Reply to Lee Park' }).click();
  await expect(page.locator('textarea')).toHaveValue('');
  await page.locator('#detail header button').first().click();
  await reply(page);
  await expect(page.locator('textarea')).toHaveValue(text);
  await send(page);
  await expect(page.locator('.receipt')).toContainText('Published');
  expect(await run(page, 'return d.sends[1].template.tags')).toEqual(
    await run(
      page,
      "return [...d.first.slice(0,3),['e',d.question.id,'',d.maya],['k','1111'],['p',d.maya]]",
    ),
  );
  expect(await run(page, 'return d.sends[1].template.kind')).toBe(1111);
});
test('08 · lost acknowledgement survives reopen and never signs twice', async ({
  page,
}) => {
  await open(page, 'd.lose=true');
  await reply(page);
  await page.locator('textarea').fill('Thanks!');
  await send(page);
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  await page.locator('#detail header button').first().click();
  await reply(page);
  await run(page, 'window.dispatchEvent(new Event("online"))');
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  expect(await run(page, 'return d.sends.length')).toBe(1);
});
test('09 · exact NIP-10 note and NIP-22 video parents', async ({ page }) => {
  await open(
    page,
    "d.make(d.maya,1,'Note question',[['e',d.note.id,'','root'],['p',d.me]],d.now);const video=d.make(d.me,21,'Video');d.make(d.lee,1111,'Video question',[['E',video.id],['K','21'],['P',d.me],['e',video.id],['k','21'],['p',d.me]],d.now)",
  );
  for (const text of ['Note question', 'Video question']) {
    await page
      .locator('#stream article')
      .filter({ hasText: text })
      .locator('.actions button')
      .first()
      .click();
    await page.locator('textarea').fill('Thanks!');
    await send(page);
    await expect(page.locator('.receipt')).toContainText('Published');
    expect(
      await run(
        page,
        'const t=d.sends.at(-1).template;return t.tags.some(x=>x[0]==="e"&&x[1]===d.events.find(e=>e.content===' +
          JSON.stringify(text) +
          ').id)',
      ),
    ).toBe(true);
    await page.locator('#detail header button').first().click();
  }
  expect(await run(page, 'return d.sends.map(s=>s.template.kind)')).toEqual([
    1, 1111,
  ]);
});
test('12 · silent baseline and changed lists', async ({ page }) => {
  await open(page);
  await page.locator('#all').click();
  await expect(page.locator('.group')).toHaveCount(2);
  await expect(page.locator('#stream')).not.toContainText('Follows you');
  await run(page, "d.emit(d.make(d.lee,3,'',[['p',d.me]],d.now))");
  await expect(page.getByText(/Follows you/)).toHaveCount(1);
  await run(page, "d.emit(d.make(d.lee,3,'',[['p',d.me],['p',d.jo]],d.now+1))");
  await expect(page.getByText(/Follows you/)).toHaveCount(1);
});
test('13 and 14 · check shell receipt projection, target and public message', async ({
  page,
}) => {
  await open(
    page,
    String.raw`
 for(const content of ['Good work!','','wrong amount','secret']){
  const tags=[['p',d.me],['a',d.addr],['amount',content==='wrong amount'?'1':'1000000']];
  if(content==='secret')tags.push(['anon']);
  const req=d.make(d.maya,9734,content,tags);
  const z=d.make(d.id(91),9735,'',[['p',d.me],['a',d.addr],['description',JSON.stringify(req)],['bolt11','synthetic']],d.now);
  d.zaps.push({eventId:z.id,sender:d.maya,amount:1000000,content});
 }`,
  );
  await expect(page.getByText(/Zapped/)).toHaveCount(1);
  await page.locator('#all').click();
  await expect(page.getByText(/Zapped/)).toHaveCount(2);
  await expect(page.locator('#stream')).not.toContainText('wrong amount');
  await expect(page.locator('#stream')).not.toContainText('secret');
});
test('15 and 16 · one hop beyond following', async ({ page }) => {
  await open(page);
  for (const [name, count] of [
    ['Following', 1],
    ['Wider Network', 2],
    ['Everyone', 3],
  ] as const) {
    await page.locator('#controls > button').first().click();
    await page
      .locator('dialog strong')
      .getByText(name, { exact: true })
      .click();
    await expect(page.locator('#stream article')).toHaveCount(count);
  }
  expect(
    await run(page, 'return d.images.some(src=>src.endsWith("/3.jpg"))'),
  ).toBe(false);
});
test('mute and privacy boundaries, partial and failed refresh', async ({
  page,
}) => {
  await open(page, 'd.mutes.push(d.maya);d.partial=true');
  await expect(page.locator('#stream')).not.toContainText('Maya Chen');
  await expect(page.locator('#notice')).toContainText('missing');
  await run(page, 'd.partial=false;d.offline=true');
  await refresh(page);
  await expect(page.locator('#notice')).toContainText('Couldn’t refresh');
  await expect(page.locator('#stream')).toContainText('Lee Park');
  await run(page, 'd.offline=false');
  await page.locator('#notice button').click();
  await expect(page.locator('#notice')).toBeEmpty();
});
test('pinned identity and publication trace at SDK boundary', async ({
  page,
}) => {
  await open(page, 'd.change(' + JSON.stringify(trace.signedOut.pubkey) + ')');
  await expect(page.locator('#stream')).toContainText('Connect an account');
  await run(page, 'd.change(d.me)');
  await reply(page);
  await run(
    page,
    'const result=' +
      JSON.stringify(trace.published) +
      ';napplet.outbox.publish=async t=>({...result,eventId:d.id(900),event:{...result.event,...t,id:d.id(900),pubkey:d.me}})',
  );
  await page.locator('textarea').fill('hi');
  await send(page);
  await expect(page.locator('.receipt')).toContainText('Published');
});
test('only sending a reply gets the accent fill', async ({ page }) => {
  await open(page);
  await expect(page.locator('#stream article')).toHaveCount(3);
  await run(page, 'd.arrive()');
  await expect(page.locator('#cue button')).toBeVisible();
  expect(await page.evaluate(accentFills)).toEqual([]);
  await page.locator('#controls > button').first().click();
  await expect(page.locator('dialog')).toBeVisible();
  expect(await page.evaluate(accentFills)).toEqual([]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('#all').click();
  await expect(page.locator('.group').first()).toBeVisible();
  expect(await page.evaluate(accentFills)).toEqual([]);
  await page.locator('#talk').click();
  await reply(page);
  await page.locator('textarea').fill('Thanks for asking!');
  expect(await page.evaluate(accentFills)).toEqual(['Send reply ↑']);
  await send(page);
  await expect(page.locator('.receipt')).toContainText('Published');
  expect(await page.evaluate(accentFills)).toEqual([]);
});

test('a live theme change preserves the draft and contrasts the field and Send label', async ({ page }) => {
  await open(page, `napplet.theme = {
    get: async () => ({colors:{background:'#ffffff',text:'#202124',primary:'#293562'}}),
    onChanged(fn) { d.changeTheme = fn; return {close(){}}; }
  };`);
  await reply(page);
  const input = page.locator('textarea');
  await input.fill('A saved draft');
  const button = page.locator('form button');
  await expect(button).toHaveCSS('background-color', 'rgb(41, 53, 98)');
  await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
  await run(page, "d.changeTheme({colors:{background:'#152037',text:'#fefefe',primary:'#ffd364'}})");
  await expect(input).toHaveValue('A saved draft');
  await expect(input).toHaveCSS('outline-width', '3px');
  await expect(input).toHaveCSS('outline-offset', '3px');
  await expect(input).toHaveCSS('background-color', 'rgb(21, 32, 55)');
  await expect(button).toHaveCSS('color', 'rgb(0, 0, 0)');
  const [label, accent] = await button.evaluate(el =>
    [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(contrastOf(label, accent)).toBeGreaterThanOrEqual(4.5);
  const [border, surface] = await input.evaluate(el =>
    [getComputedStyle(el).borderColor, getComputedStyle(el.closest('form')!).backgroundColor]);
  expect(contrastOf(border, surface)).toBeGreaterThanOrEqual(3);
});

test('an unavailable theme keeps the inbox readable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, `napplet.theme = {
    get() { throw Error('declined'); },
    onChanged() { throw Error('declined'); }
  };`);
  await expect(page.locator('#stream article')).toHaveCount(3);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(33, 30, 29)');
  await reply(page);
  await expect(page.locator('textarea')).toBeEditable();
});

test('system appearances and phone targets when the shell provides no theme', async ({ page }) => {
  await open(page);
  await expect(page.locator('#stream article')).toHaveCount(3);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('body')).toHaveCSS('background-color',
      colorScheme === 'light' ? 'rgb(245, 242, 233)' : 'rgb(33, 30, 29)');
    for (const width of [320, 390]) {
      await page.setViewportSize({width, height: 844});
      const sizes = await page.locator('#inbox button:visible').evaluateAll(buttons =>
        buttons.map(b => b.getBoundingClientRect()).map(b => Math.min(b.width, b.height)));
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(48);
      const lines = await page.locator('#talk').evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    }
  }
});

test('small and large frames, both appearances, gallery capture', async ({
  page,
  browserName,
}) => {
  await open(page, '', true);
  await expect(page.locator('article')).toHaveCount(3);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [width, height] of [
      [200, 160],
      [320, 560],
      [900, 600],
      [2400, 1200],
      [390, 860],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() =>
          ['body', '#app', '#inbox', '#stream'].every((s) => {
            const e = document.querySelector(s)!;
            return e.scrollWidth <= e.clientWidth + 1;
          }),
        ),
      ).toBe(true);
    }
  }
  if (process.env.ACTIVITY_SHOTS && browserName === 'chromium') {
    await page.emulateMedia({ colorScheme: 'light' });
    await run(page, 'd.arrive()');
    await expect(page.locator('#cue button')).toHaveText('↑ 5 new replies');
    await page.screenshot({
      path: process.env.ACTIVITY_SHOTS + '/conversations.png',
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    await reply(page);
    await page
      .locator('textarea')
      .fill(
        'Yes, a polariser on a 35 mm lens.\nThe water was perfectly still.',
      );
    await expect(page.locator('.banner img')).toBeVisible();
    await expect(page.locator('#exchange')).toContainText('Lee Park');
    await page.screenshot({ path: process.env.ACTIVITY_SHOTS + '/reply.png' });
  }
});
test('explicit mention qualifies independently of an inherited participant', async ({
  page,
}) => {
  await open(
    page,
    "napplet.common={decodeNip19:async()=>({ok:true,nip19Type:'npub',hex:d.me})};d.make(d.jo,1111,'What about nostr:npub1xyz?',d.indirect.tags)",
  );
  await expect(page.getByText('Mentioned you')).toBeVisible();
  await expect(page.locator('#stream')).not.toContainText('same question');
});
test('mute denial suppresses artwork and missing reader leaves an editable answer', async ({
  page,
}) => {
  await open(
    page,
    'delete napplet.identity.getMutes;delete napplet.identity.getZaps',
  );
  await expect(page.locator('#notice')).toContainText(
    'Mute filtering unavailable',
  );
  await page.locator('.actions button').nth(1).click();
  await expect(page.locator('#reader')).toContainText('No compatible reader');
  await expect(page.locator('textarea')).toBeEditable();
  expect(await run(page, 'return d.images')).toEqual([]);
});
test('late results after sign-out cannot repopulate the previous inbox', async ({
  page,
}) => {
  await open(
    page,
    'const query=napplet.outbox.query;napplet.outbox.query=async (...args)=>{await new Promise(resolve=>d.release=resolve);return query(...args)}',
  );
  await page.waitForFunction('typeof activityDemo.release==="function"');
  await run(page, 'd.change("");d.release()');
  await expect(page.locator('#stream')).toContainText('Connect an account');
  await expect(page.locator('article')).toHaveCount(0);
  expect(await run(page, 'return d.streams.size')).toBe(0);
});
test('a selected exchange and saved draft survive a fresh document', async ({
  page,
}) => {
  await open(page, 'd.decline=true');
  await reply(page);
  await page.locator('textarea').fill('Exact.\nSecond line');
  await send(page);
  await expect(page.locator('form')).toContainText('Draft kept');
  const saved = await run(page, 'return [...d.memory]');
  await open(
    page,
    'for(const [k,v] of ' + JSON.stringify(saved) + ')d.memory.set(k,v)',
  );
  await expect(page.locator('textarea')).toHaveValue('Exact.\nSecond line');
  expect(await run(page, 'return d.sends.length')).toBe(0);
});
test('narrow mark-all preserves strangers, subsequent replies and expanded group members', async ({
  page,
}) => {
  await open(page);
  await page.locator('#controls > button').click();
  await page
    .locator('dialog strong')
    .getByText('Following', { exact: true })
    .click();
  await page.locator('#more').click();
  await page.getByText(/Mark all conversations/).click();
  await page.locator('#all').click();
  await expect(
    page.locator('article').filter({ hasText: 'Lee Park' }).locator('.new'),
  ).toHaveCount(1);
  await run(page, 'd.arrive(1)');
  await page.getByText('↑ 1 new reply').click();
  await expect(page.locator('article:focus .new')).toHaveCount(1);
});
test('compatible readers receive the exact short-note reply reference', async ({ page }) => {
  await open(page, `
    d.selectedNote = d.make(d.maya,1,'A short-note reply',[['e',d.note.id,'','root'],['p',d.me]],d.now);
    napplet.intent={
      available:async()=>({archetype:'note',available:true,candidates:[
        {contracts:[{convention:'napplet:note/open',params:['different']}]},
        {contracts:[{convention:'napplet:note/open',params:['target']}]}]}),
      open:async(...args)=>{d.request=args;return {ok:true}}
    };
  `);
  const row = page.locator('#stream article').filter({hasText: 'A short-note reply'});
  await row.getByRole('button', {name: 'Open thread'}).click();
  await expect.poll(() => run(page, 'return d.request')).toEqual([
    'napplet:note/open',
    { payload: { target: { type: 'event', id: await run(page, 'return d.selectedNote.id') } } },
  ]);
});

test('reader contract mismatch, large text and keyboard navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await open(
    page,
    `d.make(d.maya,1,'A short-note reply',[['e',d.note.id,'','root'],['p',d.me]],d.now);
    napplet.intent={available:async()=>({archetype:'note',available:true,candidates:[{contracts:[{convention:'napplet:note/open',params:['different']}]}]}),open:async()=>d.opened=true}`,
  );
  await page.addStyleTag({ content: 'html{font-size:200%}' });
  await page.locator('.actions button').nth(1).press('Enter');
  await expect(page.locator('#reader')).toContainText('No compatible reader');
  expect(await run(page, 'return !!d.opened')).toBe(false);
  expect(
    await page
      .locator('#exchange')
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  ).toBe(true);
  await page.locator('#detail header button').first().press('Enter');
  await expect(
    page.locator('article').first().locator('.actions button').first(),
  ).toBeFocused();
});
test('delayed parent stays readable and recovers the right label', async ({
  page,
}) => {
  await open(
    page,
    "d.make(d.lee,1,'Where is this?',[['e',d.id(9000),'','root'],['p',d.me]])",
  );
  await page.locator('#all').click();
  const item = page.locator('article').filter({ hasText: 'Where is this?' });
  await expect(item).toContainText('Original unavailable');
  await run(page, "d.make(d.me,1,'The lost note').id=d.id(9000)");
  await item.getByText('Retry').click();
  await expect(item).toContainText('Replied to you');
});
test('reading in the editor leaves the related preview unread', async ({
  page,
}) => {
  await open(page);
  await reply(page);
  await expect(
    page.locator('#exchange > article').first().locator('.new'),
  ).toHaveCount(0);
  await expect(
    page.locator('#exchange > article').last().locator('.new'),
  ).toHaveCount(1);
});

test('shows conversation text and restores the selected reply while profile enrichment is held', async ({page}) => {
  await open(page, `
    d.memory.set('activity/1/'+d.me+'/review', JSON.stringify({
      selected:d.question.id,all:false,read:[],known:[],pending:[],audience:'Everyone',
      anchors:{},followers:{},baseline:false,
    }));
    const query=napplet.outbox.query;
    napplet.outbox.query=async (filters,...rest)=>{
      if(filters.some(f=>f.kinds?.includes(0))) await new Promise(resolve=>d.resumeProfiles=resolve);
      return query(filters,...rest);
    };
  `);
  await expect.poll(() => run(page, 'return typeof d.resumeProfiles')).toBe('function');
  await expect(page.locator('#detail #exchange article').first()).toContainText('Did you use a filter?');
  await expect(page.locator('textarea')).toBeEditable();
  await expect(page.locator('#detail')).not.toContainText('Maya Chen');
  await page.locator('textarea').fill('Draft stays open');
  await run(page, 'd.resumeProfiles()');
  await expect(page.locator('#detail')).toContainText('Maya Chen');
  await expect(page.locator('textarea')).toHaveValue('Draft stays open');
});

test('a failed refresh leaves the older visible conversation and its scroll position in view', async ({page}) => {
  await page.setViewportSize({width:390,height:420});
  await open(page, 'd.arrive(12)');
  const existing = page.locator('#stream article').nth(8);
  await existing.scrollIntoViewIfNeeded();
  const initial = await existing.evaluate(el => ({id:el.dataset.id,y:el.getBoundingClientRect().top}));
  await run(page, 'd.offline=true; window.dispatchEvent(new Event("online"))');
  await expect(page.locator('#notice')).toContainText('Showing saved activity from this session');
  const after = await page.locator('#stream article[data-id="'+initial.id+'"]').evaluate(el => el.getBoundingClientRect().top);
  expect(Math.abs(after-initial.y)).toBeLessThan(2);
});

test('changing the approved relay selection retires the previous session rows before a failed retry', async ({page}) => {
  await open(page, `
    d.relay = 'wss://first.example';
    napplet.identity.getRelays = async () => ({[d.relay]:{read:true}});
  `);
  await expect(page.locator('#stream')).toContainText('Did you use a filter?');
  await run(page, 'd.relay="wss://second.example";d.offline=true;window.dispatchEvent(new Event("online"))');
  await expect(page.locator('#notice')).toContainText('Couldn’t refresh');
  await expect(page.locator('#stream article')).toHaveCount(0);
  await expect(page.locator('#notice')).not.toContainText('Showing saved activity');
});

test('an observed Outbox grant removal clears cached text and the active reply', async ({page}) => {
  await open(page);
  await reply(page);
  await expect(page.locator('textarea')).toBeEditable();
  await run(page, 'delete napplet.outbox;window.dispatchEvent(new Event("online"))');
  await expect(page.locator('textarea')).toHaveCount(0);
  await expect(page.locator('#stream article')).toHaveCount(0);
  await expect(page.locator('#notice')).toContainText('Activity read access is unavailable');
});

const deliveryRoutes = `
  d.lose=true;d.lookups=[];
  d.inboxes=['wss://one.example/','wss://two.example/'];
  d.key='activity/1/'+d.me+'/reply/'+d.question.id;
  napplet.outbox.resolveRelays=async ({pubkey,direction})=>{
    if(pubkey!==d.maya || direction!=='write')throw Error();
    return {source:'nip65',relays:d.inboxes};
  };
  napplet.outbox.getEvent=async (id,opts)=>{
    d.lookups.push(id);
    if(opts.author!==d.me||JSON.stringify(opts.relays)!==JSON.stringify(d.inboxes))throw Error();
    const event=d.events.find(e=>e.id===id);
    return {result:{event,sidecar:{relayHints:d.confirmed?d.inboxes:d.inboxes.slice(0,1)}}};
  };
`;

test('a reconnect checks the exact event on every frozen inbox and clears only its draft', async ({page}) => {
  await open(page, deliveryRoutes);
  await reply(page);
  await page.locator('textarea').fill('Thanks!');
  await send(page);
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  const id = await run(page, "return d.events.find(e=>e.content==='Thanks!').id");
  await expect.poll(() => run(page, 'return d.lookups')).toEqual([id]);
  await run(page, 'd.confirmed=true;window.dispatchEvent(new Event("online"))');
  await expect(page.locator('.receipt')).toContainText('✓ Published');
  expect(await run(page, 'return d.lookups')).toEqual([id,id]);
  expect(await run(page, 'return d.memory.has(d.key)')).toBe(false);
  expect(await run(page, 'return d.sends.length')).toBe(1);
});

const coldDelivery = deliveryRoutes + `
  d.confirmed=true;
  d.saved=d.make(d.me,1111,'saved',[...d.first.slice(0,3),['e',d.question.id,'',d.maya],['k','1111'],['p',d.maya]],d.now);
  d.memory.set(d.key, JSON.stringify({text:'saved',id:d.saved.id,status:'pending',created_at:d.now,inboxes:d.inboxes}));
`;
test('a restarted guest checks only the saved ID and discards late readback after sign-out', async ({page}) => {
  await open(page, coldDelivery+`
    d.read=napplet.outbox.getEvent;
    napplet.outbox.getEvent=(...args)=>new Promise(resolve=>{d.confirm=()=>resolve(d.read(...args));});
  `);
  await reply(page);
  await expect.poll(()=>run(page,'return typeof d.confirm')).toBe('function');
  await run(page, 'd.change("");d.confirm()');
  await expect(page.locator('#stream')).toContainText('Connect an account');
  expect(await run(page, 'return JSON.parse(d.memory.get(d.key)).status')).toBe('pending');
  await run(page, 'napplet.outbox.getEvent=d.read;d.change(d.me)');
  await expect(page.locator('.receipt')).toContainText('✓ Published');
  expect(await run(page, 'return d.sends.length')).toBe(0);
});

test('a cold-open readback cannot overwrite a newer draft', async ({page}) => {
  await open(page, coldDelivery+`
    const read=napplet.outbox.getEvent;
    napplet.outbox.getEvent=async (...args)=>{
      d.memory.set(d.key, JSON.stringify({text:'replacement'}));
      return read(...args);
    };
  `);
  await reply(page);
  await expect.poll(()=>run(page,'return JSON.parse(d.memory.get(d.key)).text')).toBe('replacement');
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  expect(await run(page, 'return d.sends.length')).toBe(0);
});

test('an inbox change, wrong body or partial result keeps a pending reply locked', async ({page}) => {
  await open(page, coldDelivery+`
    d.inboxes=['wss://other.example/'];
    const read=napplet.outbox.getEvent;
    napplet.outbox.getEvent=async (...args)=>({...await read(...args),incomplete:d.partial});
  `);
  await reply(page);
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  expect(await run(page, 'return d.lookups.length')).toBe(0);
  await run(page, 'd.inboxes=JSON.parse(d.memory.get(d.key)).inboxes;d.saved.content="different"');
  await page.getByText('Check delivery').click();
  await expect.poll(()=>run(page,'return d.lookups.length')).toBe(1);
  await run(page, 'd.saved.content="saved";d.partial=true');
  await page.getByText('Check delivery').click();
  await expect.poll(()=>run(page,'return d.lookups.length')).toBe(2);
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  expect(await run(page, 'return d.sends.length')).toBe(0);
});

test('an anonymous receipt needs a matching request and discloses no author or message', async ({page}) => {
  await open(page, `
    for(const issue of ['valid','missing','mismatch','leak']){
      const tags=[['p',d.me],['a',d.addr],['amount','1000000']];
      if(issue!=='missing')tags.push(['anon']);
      const req=d.make(d.maya,9734,'SECRET',tags);
      const z=d.make(d.id(91),9735,'',[['p',d.me],['P',d.maya],['a',issue==='mismatch'?'other':d.addr],['description',JSON.stringify(req)],['bolt11','synthetic']],d.now);
      d.zaps.push({eventId:z.id,sender:'anonymous',amount:1000000,content:issue==='leak'?'SECRET':undefined});
    }
  `);
  await page.locator('#all').click();
  const zap = page.locator('#stream article').filter({hasText:'Zapped'});
  await expect(zap).toHaveCount(1);
  await expect(zap).toContainText('Anonymous');
  await expect(zap).not.toContainText('Maya Chen');
  await expect(page.locator('#stream')).not.toContainText('SECRET');
});

test('Activity queries and subscriptions use read relays and distinct p and P filters', async ({page}) => {
  await open(page, `
    napplet.identity.getRelays=async()=>({'wss://read.example':{read:true},'wss://write.example':{write:true}});
    d.calls=[];
    d.readOnly=d.make(d.lee,1111,'Only on my read relay',d.first,d.now);
    for(const method of ['query','subscribe']){
      const original=napplet.outbox[method];
      napplet.outbox[method]=(filters,opts)=>{
        if(filters.some(f=>f['#P']))d.calls.push([method,opts?.relays,filters.some(f=>f['#p']&&!f['#P']),filters.some(f=>f['#P']&&!f['#p'])]);
        if(method==='query'&&!opts?.relays?.includes('wss://read.example')){
          return original(filters,opts).then(result=>({...result,events:result.events.filter(r=>r.event!==d.readOnly)}));
        }
        return original(filters,opts);
      };
    }
  `);
  await expect(page.locator('#stream')).toContainText('Only on my read relay');
  await expect.poll(()=>run(page, 'return d.calls')).toEqual(expect.arrayContaining([
    ['query',['wss://read.example'],true,true],['subscribe',['wss://read.example'],true,true],
  ]));
});

test('reconnect restores one live subscription and rechecks tied follower removals without #p', async ({page}) => {
  await open(page);
  await page.locator('#all').click();
  await run(page, "d.emit(d.make(d.lee,3,'',[['p',d.me]],d.now))");
  await expect(page.getByText(/Follows you/)).toHaveCount(1);
  await run(page, `
    const [old]=d.streams;
    old.closed();
    d.make(d.lee,3,'',[],d.now).id=d.id(0);
    d.queries.length=0;
    window.dispatchEvent(new Event('online'));
  `);
  await expect(page.getByText(/Follows you/)).toHaveCount(0);
  expect(await run(page, "return d.queries.flat().some(f=>f.kinds.includes(3)&&f.authors?.includes(d.lee)&&!f['#p'])")).toBe(true);
  expect(await run(page, 'return d.streams.size')).toBe(1);
  await run(page, 'd.arrive(1)');
  await expect(page.getByText(/1 new/)).toHaveCount(1);
});

const twoReaders = `
  d.note.id=d.id(9100);
  d.firstAnswer=d.make(d.lee,1,'The selected answer',[['e',d.note.id,'','root'],['p',d.me]],d.now);
  d.firstAnswer.id=d.id(9101);
  d.sibling=d.make(d.maya,1,'Another answer',d.firstAnswer.tags,d.now+1);
  d.sibling.id=d.id(9102);
  napplet.intent={
    available:async()=>({archetype:'note',available:true,candidates:['primary','alternate'].map(id=>({
      id,contracts:[{convention:'napplet:note/open',params:['target']}]
    }))}),
    open:async(...args)=>{d.request=args;return {ok:!d.problem,error:d.problem}}
  };
`;
const answer = (page: Page) => page.locator('#stream article').filter({hasText:'The selected answer'});

test('declined and busy handoffs restore the exact editor without forwarding draft text', async ({page}) => {
  await open(page, twoReaders);
  await answer(page).getByRole('button', {name:/Reply to/}).click();
  const editor = page.locator('textarea');
  await editor.fill('Keep this private draft here');
  for (const issue of ['user-denied','busy']) {
    await run(page, "d.problem='"+issue+"';d.request=null");
    await page.locator('#detail header button').last().click();
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue('Keep this private draft here');
    const id = await run(page,'return d.firstAnswer.id');
    await expect(page.locator('#reader')).toContainText(id);
    expect(await run(page,'return d.request')).toEqual([
      'napplet:note/open',{payload:{target:{type:'event',id}}},
    ]);
  }
});

const notesDist = process.env.ACTIVITY_NOTES_DIST;
for (const receiver of ['alternate', ...(notesDist ? ['Notes'] : [])]) {
  test('cold reader shows the selected answer, not its parent or sibling · '+receiver, async ({page,context}) => {
    await open(page, twoReaders);
    await answer(page).getByRole('button', {name:'Open thread'}).click();
    await expect.poll(()=>run(page, 'return !!d.request')).toBe(true);
    const [convention,{payload}] = await run(page,'return d.request');
    const events = await run(page,'return [d.note,d.sibling,d.firstAnswer]');
    const cold = await context.newPage();
    if (receiver==='Notes') {
      const artifact=readFileSync(join(notesDist!, 'index.html'));
      const manifest=JSON.parse(readFileSync(join(notesDist!, '.nip5a-manifest.json'),'utf8'));
      expect(manifest.tags).toContainEqual(['x',digest(artifact)]);
      expect(manifest.tags).toContainEqual(['z','note']);
      expect(manifest.tags).toContainEqual(['i',convention,'target']);
      await cold.addInitScript({content:'('+installNotesHost.toString()+')({});'+
        'notesDemo.events.push(...'+JSON.stringify(events)+');'+
        'napplet.intent={onDelivery:fn=>{fn('+JSON.stringify({convention,payload})+');return {close(){}}}}'});
      await cold.route('https://notes.test/',r=>r.fulfill({contentType:'text/html',body:artifact}));
      await cold.goto('https://notes.test/');
      await expect(cold.locator('#content > article .body')).toHaveText('The selected answer');
    } else {
      // Independent, offline reader fixture uses the same public reference contract.
      await cold.setContent('<article></article>');
      await cold.evaluate(({convention,payload,events})=>{
        if(convention!=='napplet:note/open'||payload?.target?.type!=='event')return;
        const note=events.find((e:{id:string;kind:number})=>e.id===payload.target.id && e.kind===1);
        document.querySelector('article')!.textContent=note?.content || 'Unavailable';
      },{convention,payload,events});
      await expect(cold.locator('article')).toHaveText('The selected answer');
    }
    await cold.close();
  });
}
