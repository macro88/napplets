import { accentFills, contrastOf } from '@napplets/family-kit/testing';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import trace from './model-traces.json' with { type: 'json' };
import { installNotesHost } from '../../../gallery/notes-host.js';
const html = readFileSync(
  new URL('../dist/index.html', import.meta.url),
  'utf8',
);
const manifest = JSON.parse(
  readFileSync(
    new URL('../dist/.nip5a-manifest.json', import.meta.url),
    'utf8',
  ),
);
async function open(page: Page, setup = '') {
  await page.route('https://notes.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: html.replace(
        '<head>',
        () =>
          '<head><script>(' +
          installNotesHost.toString() +
          ')({});' +
          setup +
          '</script>',
      ),
    }),
  );
  await page.goto('https://notes.test/');
}
const run = (page: Page, expression: string) => page.evaluate(expression);
test('single file with exact capability declarations and digest', () => {
  expect(manifest.tags).toContainEqual([
    'x',
    createHash('sha256').update(html).digest('hex'),
  ]);
  expect(
    manifest.tags
      .filter((t) => t[0] === 'R')
      .map((t) => t[1])
      .sort(),
  ).toEqual(['identity', 'outbox', 'storage']);
  expect(manifest.tags).toContainEqual(['O', 'intent']);
  expect(manifest.tags).toContainEqual(['z', 'note']);
  expect(manifest.tags).toContainEqual(['i', 'napplet:note/open', 'target']);
  expect(html).not.toMatch(/<script[^>]*\ssrc=|<link[^>]*rel="stylesheet"/);
});
test('author handoff requests only the public key and falls back after refusal', async ({ page }) => {
  await open(page, `
    napplet.intent = {
      onDelivery: () => ({ close() {} }),
      open: async (...args) => { window.profileRequest = args; return {ok: !window.refuseProfile}; }
    };
  `);
  const byline = page.locator('#stream').getByRole('button', {name: 'View profile of Lee Park'});
  await byline.click();
  await expect.poll(() => run(page, 'window.profileRequest')).toEqual([
    'napplet:profile/open',
    {payload: {pubkey: await run(page, 'notesDemo.lee')}},
  ]);
  await expect(page.locator('#detail')).toBeHidden();
  await run(page, 'window.refuseProfile = true');
  await byline.click();
  await expect(page.locator('#content .profile-key')).toHaveText(await run(page, 'notesDemo.lee'));
  await page.locator('#back').click();
  await expect(byline).toBeFocused();
});

test('cold and warm note deliveries open the exact reply with thread context', async ({ page }) => {
  await open(page, `
    const pauseIdentity = napplet.identity.getPublicKey;
    napplet.identity.getPublicKey = () => new Promise(resolve => {
      window.finishIdentity = async () => resolve(await pauseIdentity());
    });
    const root = notesDemo.original;
    const parent = notesDemo.emit(notesDemo.maya, 1, 'Earlier question', [['e',root.id,'','root']]);
    const selected = notesDemo.emit(notesDemo.lee, 1, 'The exact selected answer', [
      ['e',root.id,'','root'], ['e',parent.id,'','reply']
    ]);
    const sibling = notesDemo.emit(notesDemo.jules, 1, 'A different answer', [
      ['e',root.id,'','root'], ['e',parent.id,'','reply']
    ]);
    window.deliver = (payload, convention = 'napplet:note/open') => receive({convention, payload});
    let receive;
    napplet.intent = { onDelivery: fn => {
      receive = fn;
      deliver({target:{type:'event',id:selected.id}});
      return {close() {}};
    }};
    window.sibling = sibling.id;
  `);
  await expect(page.locator('#detail')).toBeHidden();
  await run(page, 'finishIdentity()');
  const selected = page.locator('#content > article .body');
  await expect(selected).toHaveText('The exact selected answer');
  await expect(page.getByRole('button', {name: /Replying to .*Earlier question/})).toBeVisible();
  await expect(page.getByRole('button', {name: 'View thread root'})).toBeVisible();
  await run(page, `
    deliver({target:{type:'profile',id:window.sibling}});
    deliver({target:{type:'event',id:'bad'}});
    deliver({target:{type:'event',id:window.sibling}},'napplet:note/edit');
  `);
  await expect(selected).toHaveText('The exact selected answer');
  await run(page, "deliver({target:{type:'event',id:window.sibling}})");
  await expect(selected).toHaveText('A different answer');
  await page.locator('#back').click();
  await expect(selected).toHaveText('The exact selected answer');
});

test('grouped repost, follow-filtered replies and oldest new note', async ({
  page,
}) => {
  await open(page);
  await expect(
    page.getByText('Maya Wu and Jules Chan reposted', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('#stream [data-note]')).toHaveCount(2);
  await run(page, 'notesDemo.arrive(20)');
  await page.getByRole('button', { name: '↑ 20 new notes' }).click();
  await expect(page.locator('#stream article:focus .body')).toHaveText(
    'Field note 1 from the coast path.',
  );
  await run(
    page,
    "notesDemo.emit(notesDemo.maya,1,'This is a reply to Lee',[['e',notesDemo.original.id,'','root']])",
  );
  await expect(page.locator('#arrival button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Reply to Lee Park' }).click();
  await expect(page.locator('#content')).toContainText(
    'I could see the islands',
  );
});
test('draft survives signing refusal, belongs to account and returns under parent', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Reply to Lee Park' }).click();
  const exact =
    'Which route did you take?\nI’m planning a walk there on Sunday.';
  await page.getByLabel('Replying to Lee Park').fill(exact);
  await run(page, 'notesDemo.decline()');
  await page.locator('form button').click();
  await expect(page.locator('form')).toContainText('Draft kept');
  await run(page, 'notesDemo.change(notesDemo.second)');
  await expect(page.locator('textarea')).toHaveValue('');
  await expect(page.locator('#content article').first()).toContainText(
    'First light on the ridge.',
  );
  await run(page, 'notesDemo.change(notesDemo.owner)');
  await expect(page.locator('textarea')).toHaveValue(exact);
  await expect(page.locator('#content article').first()).toContainText(
    'First light on the ridge.',
  );
  await page.locator('form button').click();
  await expect(page.locator('textarea')).toHaveValue('');
  await expect(
    page.locator('#content .body').filter({ hasText: exact }),
  ).toHaveCount(1);
});
test('the latest edit survives a slow draft save, switching accounts and a fresh open', async ({page}) => {
  await open(page, `
    const save = napplet.storage.setItem;
    let holdFirst = true;
    napplet.storage.setItem = async (key, value) => {
      if (holdFirst && key === notesDemo.owner + '/draft/' + notesDemo.original.id) {
        holdFirst = false;
        await new Promise(resolve => { window.finishFirstSave = resolve; });
      }
      await save(key, value);
    };`);
  const draft = page.getByLabel('Replying to Lee Park');
  const latest = 'Meet at the north entrance.\nI will bring the map.';
  await page.getByRole('button', {name: 'Reply to Lee Park'}).click();
  await draft.fill('Meet at the south entrance.');
  await expect.poll(() => run(page, 'typeof finishFirstSave')).toBe('function');
  await run(page, 'notesDemo.change(notesDemo.second)');
  await expect(draft).toHaveValue('');
  await draft.fill('A separate reply.');
  await run(page, 'notesDemo.change(notesDemo.owner)');
  await expect(draft).toHaveValue('Meet at the south entrance.');
  await draft.fill(latest);
  await run(page, 'finishFirstSave()');
  const stored = (who: string) => run(page,
    `JSON.parse(notesDemo.memory.get(notesDemo.${who}+'/draft/'+notesDemo.original.id) ?? 'null')`);
  await expect.poll(() => stored('owner')).toBe(latest);
  expect(await stored('second')).toBe('A separate reply.');
  const saved = await run(page, '[...notesDemo.memory]');
  await page.unroute('https://notes.test/');
  await open(page, 'for (const [key, value] of ' + JSON.stringify(saved) + ') notesDemo.memory.set(key, value);');
  await expect(draft).toHaveValue(latest);
  await expect(page.locator('#content article').first()).toContainText('First light on the ridge.');
});

for (const recovery of ['hidden', 'visible']) {
  test(`a cancelled draft survives storage becoming available when ${recovery}`, async ({page}) => {
    await open(page, `
      window.storageAvailable = false;
      const save = napplet.storage.setItem;
      napplet.storage.setItem = async (key, value) => {
        if (key.includes('/draft/') && !storageAvailable) throw Error('Temporarily unavailable');
        return save(key, value);
      };`);
    await page.getByRole('button', {name: 'Reply to Lee Park'}).click();
    const text = 'I have the route.\nMeet at the north entrance.';
    await page.getByLabel('Replying to Lee Park').fill(text);
    await expect(page.locator('#notice')).toHaveText('Could not save on this device.');
    await run(page, 'notesDemo.decline()');
    await page.locator('form button').click();
    await expect(page.locator('form')).toContainText('Draft kept');
    await run(page, `
      window.visibility = state => {
        Object.defineProperty(document, 'visibilityState', {configurable: true, value: state});
        document.dispatchEvent(new Event('visibilitychange'));
      };
      storageAvailable = ${recovery === 'hidden'};
      visibility('hidden');
    `);
    if (recovery === 'visible') {
      await run(page, "storageAvailable = true; visibility('visible');");
    }
    await expect.poll(() => run(page,
      "JSON.parse(notesDemo.memory.get(notesDemo.owner+'/draft/'+notesDemo.original.id) ?? 'null')")).toBe(text);
    const saved = await run(page, '[...notesDemo.memory]');
    await page.unroute('https://notes.test/');
    await open(page, 'for (const [key, value] of ' + JSON.stringify(saved) + ') notesDemo.memory.set(key, value);');
    await expect(page.getByLabel('Replying to Lee Park')).toHaveValue(text);
    await expect(page.locator('form button')).toBeEnabled();
    expect(await run(page, 'notesDemo.events.filter(e => e.kind === 1 && e.pubkey === notesDemo.owner).length')).toBe(0);
  });
}

test('a lost acknowledgement never becomes a second submission', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Reply to Lee Park' }).click();
  await page.locator('textarea').fill('An uncertain reply');
  await run(page, 'notesDemo.loseAck()');
  await page.locator('form button').click();
  await expect(page.getByText('Delivery unconfirmed')).toBeVisible();
  await expect(page.locator('form button')).toBeDisabled();
  await run(page, "window.dispatchEvent(new Event('online'))");
  await expect(page.locator('form')).toContainText('Delivery unconfirmed');
  await expect(page.locator('form button')).toBeDisabled();
  expect(
    await run(
      page,
      "notesDemo.events.filter(e=>e.content==='An uncertain reply').length",
    ),
  ).toBe(1);
});
test('like, accessible emoji picker and standalone new note', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Like Lee Park’s note' }).click();
  expect(await run(page, 'notesDemo.reactions.map(r=>r[1])')).toEqual(['+']);
  await page
    .getByRole('button', { name: 'Like Lee Park’s note' })
    .press('ArrowDown');
  await page.getByRole('button', { name: '🔥', exact: true }).click();
  expect(await run(page, 'notesDemo.reactions.map(r=>r[1])')).toEqual([
    '+',
    '🔥',
  ]);
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Public note').fill('Walking on Sunday');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  expect(
    await run(
      page,
      "notesDemo.events.find(e=>e.content==='Walking on Sunday')?.tags",
    ),
  ).toEqual([]);
});

test('browsing keeps featured packs usable through failed and incomplete relay reads', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const query = napplet.outbox.query;
    let attempts = 0;
    napplet.outbox.query = async (filters, options) => {
      if (!filters.some(f => f.kinds?.includes(39089) && !f.authors)) return query(filters, options);
      if (++attempts === 1) return new Promise((_, reject) => { window.failBrowse = () => reject(Error('Offline')); });
      if (attempts === 2) return {events: [], incomplete: true};
      return query(filters, options);
    };`);
  await page.getByRole('button', {name:'Find people'}).click();
  const photo = page.getByRole('button', {name:/Photography/});
  await expect(photo).toBeVisible();
  await page.getByRole('button', {name:'Browse more packs'}).click();
  await expect(photo).toBeVisible();
  await run(page, 'failBrowse()');
  await expect(page.getByText('Some relay packs could not be loaded.')).toBeVisible();
  await expect(photo).toBeEnabled();
  await page.getByRole('button', {name:'Retry relay packs'}).click();
  await expect(page.getByRole('button', {name:'Retry relay packs'})).toBeEnabled();
  await expect(page.getByText('No more packs found on your relays.')).toHaveCount(0);
  await page.getByRole('button', {name:'Retry relay packs'}).click();
  await expect(page.getByRole('button',{name:/Coastal walkers/})).toBeVisible();
  await expect(photo).toHaveCount(1);
  await expect(page.getByRole('button', {name:'Retry relay packs'})).toHaveCount(0);
  await expect(page.getByRole('button', {name:/Coastal walkers/})).toBeFocused();
});

test('a featured pack found during relay browsing uses its newest known membership once', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const query = napplet.outbox.query;
    const old = notesDemo.events.find(e => e.kind === 39089 && e.tags.some(t=>t[1]==='Photography'));
    const latest = notesDemo.emit(old.pubkey, 39089, '', [
      old.tags.find(t => t[0]==='d'), ['title','Night photography'], ['p',notesDemo.lee]
    ], old.created_at + 1);
    napplet.outbox.query = async (filters, options) => {
      if (filters.some(f => f.kinds?.includes(39089) && f.authors?.includes(old.pubkey)))
        return {events:[{event:old}], incomplete:true};
      return query(filters, options);
    };`);
  await page.getByRole('button', {name:'Find people'}).click();
  await expect(page.getByRole('button',{name:/Photography/})).toBeVisible();
  await page.getByRole('button', {name:'Browse more packs'}).click();
  const revised=page.getByRole('button',{name:/Night photography · 1 person ·/});
  await expect(revised).toHaveCount(1);
  await expect(page.getByRole('button',{name:/^Photography/})).toHaveCount(0);
  const sequence=await page.locator('#content button').allTextContents();
  expect(sequence.indexOf(await revised.innerText())).toBeLessThan(sequence.indexOf('Browse more packs'));
  await revised.click();
  await page.getByRole('button',{name:'Follow all 1'}).click();
  await expect(page.locator('#notice')).toHaveText('Could not verify current pack members.');
  expect(await run(page, 'napplet.identity.getFollows()')).toEqual([]);
});

test('a complete relay search can be empty while the featured packs remain available', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const query = napplet.outbox.query;
    napplet.outbox.query = (filters, options) =>
      filters.some(f => f.kinds?.includes(39089) && !f.authors)
        ? Promise.resolve({events: []})
        : query(filters, options);`);
  await page.getByRole('button', {name: 'Find people'}).click();
  const browse = page.getByRole('button', {name: 'Browse more packs'});
  const empty = page.getByText('No more packs found on your relays.');
  await browse.click();
  await expect(empty).toBeVisible();
  await expect(browse).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', {name: 'Retry relay packs'})).toHaveCount(0);
  await browse.click();
  await expect(empty).toBeHidden();
  await expect(browse).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', {name: /Photography/}).click();
  await expect(page.getByRole('heading', {name: 'Photography'})).toBeVisible();
});

test('a stopped bulk follow shows confirmed progress and resumes only missing members', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const ids = Array.from({length:34}, (_, i) => (10000+i).toString(16).padStart(64, '0'));
    notesDemo.emit(notesDemo.robin, 39089, '', [['d','climbers'],['title','Climbers'],...ids.map(id=>['p',id]),['p',ids[0]]]);
    const follow = napplet.common.follow;
    window.groups = [];
    napplet.common.follow = async (...keys) => {
      groups.push(keys);
      if (groups.length === 2) return new Promise(resolve=>{window.stopBatch=()=>resolve({ok:false,error:'user-denied'});});
      return follow(...keys);
    };`);
  await page.getByRole('button',{name:'Find people'}).click();
  await page.getByRole('button',{name:'Browse more packs'}).click();
  await page.getByRole('button',{name:/Climbers · 34 people/}).click();
  await page.getByRole('button',{name:'Follow all 34'}).click();
  await expect.poll(() => run(page, 'typeof stopBatch')).toBe('function');
  await expect(page.locator('#content [role=status]')).toContainText('Following 16 of 34');
  await run(page,'stopBatch()');
  await expect(page.locator('#notice')).toHaveText('Follow request cancelled.');
  const resume=page.getByRole('button',{name:'Follow remaining 18'});
  await expect(resume).toBeEnabled();
  await expect(page.getByRole('button',{name:'Unfollow',exact:true})).toHaveCount(16);
  await resume.click();
  await expect(page.getByRole('button',{name:'Unfollow',exact:true})).toHaveCount(34);
  const groups: string[][]=await run(page,'groups');
  expect(groups.map(group=>group.length)).toEqual([16,16,16,2]);
  expect(groups[2]).toEqual(groups[1]);
  expect(new Set([...groups[0]!,...groups[2]!,...groups[3]!]).size).toBe(34);
});

test('a missing follow receipt preserves uncertainty and the membership the shell can read', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const follow = napplet.common.follow;
    window.requests = 0;
    napplet.common.follow = async (...keys) => {
      window.requests++;
      await follow(...keys);
      return {ok: false, error: 'publication-result-unknown'};
    };`);
  await page.getByRole('button', {name: 'Find people'}).click();
  await page.getByRole('button', {name: 'Browse more packs'}).click();
  await page.getByRole('button', {name: /Coastal walkers/}).click();
  const all = page.getByRole('button', {name: 'Follow all 2'});
  await all.click();
  await expect(page.locator('#notice')).toHaveText('The shell could not confirm the follow request.');
  await expect(page.getByRole('button', {name: 'Unfollow', exact: true})).toHaveCount(2);
  await expect(all).toBeDisabled();
  expect(await run(page, 'requests')).toBe(1);
});

test('a pack revision between approvals requires a fresh choice for the revised members', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const ids=Array.from({length:18},(_,i)=>(11000+i).toString(16).padStart(64,'0'));
    const create=(name,keys,time)=>notesDemo.emit(notesDemo.robin,39089,'',
      [['d','hikers'],['title',name],...keys.map(k=>['p',k])],time);
    const t=Math.floor(Date.now()/1000);
    create('Hikers',ids,t);
    const follow=napplet.common.follow;
    window.groupSizes=[];
    napplet.common.follow=async (...keys)=>{
      groupSizes.push(keys.length);
      const result=await follow(...keys);
      if(groupSizes.length===1) create('Hikers revised',[ids[0],notesDemo.lee],t+1);
      return result;
    };`);
  await page.getByRole('button',{name:'Find people'}).click();
  await page.getByRole('button',{name:'Browse more packs'}).click();
  await page.getByRole('button',{name:/^Hikers ·/}).click();
  await page.getByRole('button',{name:'Follow all 18'}).click();
  await expect(page.getByRole('heading',{name:'Hikers revised'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Unfollow',exact:true})).toHaveCount(1);
  expect(await run(page,'groupSizes')).toEqual([16]);
  await page.getByRole('button',{name:'Follow all 2'}).click();
  await expect(page.getByRole('button',{name:'Unfollow',exact:true})).toHaveCount(2);
  expect(await run(page,'groupSizes')).toEqual([16,1]);
  await page.locator('#back').click();
  await expect(page.locator('#view-title')).toHaveText('Find people');
});

test('packs from Studio precede relay discovery and follow all keeps earlier follows', async ({
  page,
}) => {
  await open(page, 'notesDemo.change(notesDemo.second)');
  await page.getByRole('button', { name: 'Find people' }).click();
  await expect(
    page.getByRole('heading', { name: 'Featured packs' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Browse more packs' }).click();
  await page.getByRole('button', { name: /Coastal walkers/ }).click();
  await page.getByRole('button', { name: 'Follow all 2' }).click();
  await expect(
    page.getByRole('button', { name: 'Unfollow', exact: true }),
  ).toHaveCount(2);
  const member = page.locator('.person').first();
  await member.locator('.person-name').click();
  await expect(page.locator('#view-title')).toHaveText('Profile');
  await page.locator('#back').click();
  await member.getByRole('button', {name: 'Unfollow'}).click();
  await expect(member.getByRole('button', {name: 'Follow', exact:true})).toBeVisible();
  await page.locator('#back').click();
  await page.locator('#back').click();
  await expect(page.locator('#stream article').first()).toBeVisible();
});
test('missing private list support leaves reading available and sends no public save', async ({
  page,
}) => {
  await open(page, 'delete window.napplet.lists');
  await page.getByRole('button', { name: 'Bookmark Lee Park’s note' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Private bookmarks unavailable in this shell',
  );
  await page.getByRole('button', { name: 'Open bookmarks' }).click();
  await expect(page.locator('#content')).toContainText(
    'Private bookmarks unavailable',
  );
});
for (const width of [200, 320, 900, 2400])
  test('usable at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: width === 200 ? 160 : 650 });
    await open(page);
    await expect(page.locator('#stream')).toContainText('First light');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.getByRole('button', { name: 'Reply to Lee Park' }).click();
    await expect(page.locator('textarea')).toBeAttached();
  });

test('returns to the same passage after closing with a page of arrivals', async ({
  page,
}) => {
  const seed =
    "notesDemo.emit(notesDemo.maya,1,Array.from({length:140},(_,i)=>'Sentence '+i+'.').join(' '),[],Math.floor(Date.now()/1000)-60);";
  await open(page, seed);
  const body = page
    .locator('#stream article .body')
    .filter({ hasText: 'Sentence 139.' });
  await expect(body).toBeVisible();
  const measure = () =>
    body.evaluate((e) => {
      const range = document.createRange(),
        start = e.textContent!.indexOf('Sentence 60.');
      range.setStart(e.firstChild!, start);
      range.setEnd(e.firstChild!, start + 8);
      return (
        range.getBoundingClientRect().top -
        document.querySelector('#stream')!.getBoundingClientRect().top
      );
    });
  const y = await measure();
  await page.locator('#stream').evaluate((e, n) => {
    e.scrollTop = n - 40;
  }, y);
  const at = await measure();
  await expect
    .poll(() =>
      run(
        page,
        "JSON.parse(notesDemo.memory.get(notesDemo.owner+'/reading')||'{}').anchor?.char??-1",
      ),
    )
    .toBeGreaterThan(0);
  const store = await run(page, '[...notesDemo.memory.entries()]');
  await page.unroute('https://notes.test/');
  await open(
    page,
    seed +
      'for(const [k,v] of ' +
      JSON.stringify(store) +
      ')notesDemo.memory.set(k,v);notesDemo.arrive(105);',
  );
  await expect(
    page.getByRole('button', { name: '↑ 105 new notes' }),
  ).toBeVisible();
  expect(Math.abs((await measure()) - at)).toBeLessThan(3);
  await page.getByRole('button', { name: '↑ 105 new notes' }).click();
  await expect(page.locator('#stream article:focus .body')).toHaveText(
    'Field note 1 from the coast path.',
  );
});
test('private saves are account scoped and the public bookmark projection is never read', async ({
  page,
}) => {
  await open(
    page,
    "napplet.identity.getList=()=>{throw Error('Public bookmark lookup');};",
  );
  await page.getByRole('button', { name: 'Bookmark Lee Park’s note' }).click();
  await expect(page.getByRole('status')).toHaveText('Bookmarked privately');
  expect(
    await run(
      page,
      'notesDemo.saved.get(notesDemo.owner).has(notesDemo.original.id)',
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Open bookmarks' }).click();
  await expect(page.locator('#content')).toContainText('saved on this device');
  await expect(page.locator('#content .body')).toContainText('First light');
  await run(page, 'notesDemo.change(notesDemo.second)');
  await page.getByRole('button', { name: 'Open bookmarks' }).click();
  await expect(page.locator('#content')).toContainText(
    'No bookmarks saved on this device yet.',
  );
});
test('signed-out trace and return to a selected account', async ({ page }) => {
  await open(
    page,
    'notesDemo.change(' + JSON.stringify(trace.signedOut.pubkey) + ');',
  );
  await expect(page.getByRole('heading', {name: 'Public notes'})).toBeVisible();
  const id = await run(page, 'notesDemo.original.id') as string;
  await page.getByLabel('Open a public note').fill(id);
  await page.getByRole('button', {name: 'Open note', exact: true}).click();
  await expect(page.locator('#content article').first()).toHaveAttribute('data-note',id);
  const reply = page.locator('#content article').first().getByRole('button', {name: 'Reply', exact: true});
  for (const scale of ['100%', '200%']) {
    const style = await page.addStyleTag({content: ':root { font-size: ' + scale + '; }'});
    const lines = await reply.evaluate(button => {
      const range = document.createRange();
      range.selectNodeContents(button);
      return range.getClientRects().length;
    });
    expect(lines).toBe(1);
    await style.evaluate(node => node.remove());
  }
  await reply.click();
  await expect(page.getByRole('status')).toContainText('Select a Nostr account');
  await expect(page.locator('textarea')).toHaveCount(0);
  await page.locator('#back').click();
  await expect(
    page.getByRole('button', { name: 'New note', exact: true }),
  ).toBeDisabled();
  await run(page, 'notesDemo.change(notesDemo.owner)');
  await expect(page.locator('#stream .body').first()).toContainText(
    'First light',
  );
});

test('opens the new conversation from the modeled successful Outbox response', async ({
  page,
}) => {
  // Replace abbreviated example identities with valid fixture keys at the SDK boundary.
  const response = JSON.stringify(trace.published);
  await open(
    page,
    'const r=' +
      response +
      ';napplet.outbox.publish=async t=>{const event=notesDemo.emit(notesDemo.owner,t.kind,t.content,t.tags,t.created_at);return {...r,eventId:event.id,event};};',
  );
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Public note').fill(trace.published.event.content);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.locator('#content .body').first()).toHaveText(
    trace.published.event.content,
  );
  await expect(page.getByLabel('Replying to You')).toBeVisible();
});

const captureReposts = `
  window.templates = [];
  napplet.outbox.publish = async template => { templates.push(template); return {ok: true}; };
  Date.now = () => 1800000000000;
`;

for (const protectedOriginal of [false, true]) {
  test(`repost submits the exact NIP-18 template for a ${protectedOriginal ? 'protected' : 'normal'} original`, async ({page}) => {
    await open(page, captureReposts + `
      ${protectedOriginal ? "notesDemo.original.tags.push(['-']);" : ''}
      napplet.outbox.getEvent = async () => { throw Error('Source must come from the original query row'); };
    `);
    await page.getByRole('button', {name: 'Repost Lee Park’s note'}).click();
    await expect(page.locator('#notice')).toHaveText('Reposted');
    const original = await run(page, 'notesDemo.original') as {id: string; pubkey: string};
    expect(await run(page, 'templates')).toEqual([{
      kind: 6, created_at: 1800000000,
      content: protectedOriginal ? '' : JSON.stringify(original),
      tags: [['e', original.id, 'wss://lee.example'], ['p', original.pubkey]],
    }]);
  });
}

// The feed still contains both reposts and their relay hints. Only Lee's row lacks an observation.
const hideOriginalSource = `
  const query = napplet.outbox.query;
  napplet.outbox.query = async (...args) => {
    const result = await query(...args);
    for (const row of result.events) if (row.event.id === notesDemo.original.id) delete row.sidecar;
    return result;
  };
  window.lookups = [];
`;
test('repost recovers the exact original and its usable relay from a fresh ID lookup', async ({page}) => {
  await open(page, captureReposts + hideOriginalSource + `
    napplet.outbox.getEvent = async (id, options) => {
      lookups.push({id, options});
      return {result: {event: notesDemo.original, sidecar: {relayHints: ['invalid', 'wss://relay.example/notes']}}};
    };`);
  await page.getByRole('button', {name: 'Repost Lee Park’s note'}).click();
  await expect(page.locator('#notice')).toHaveText('Reposted');
  const original = await run(page, 'notesDemo.original') as {id: string; pubkey: string};
  expect(await run(page, 'lookups')).toEqual([{id: original.id, options: {author: original.pubkey}}]);
  expect(await run(page, 'templates')).toEqual([{
    kind: 6, created_at: 1800000000, content: JSON.stringify(original),
    tags: [['e', original.id, 'wss://relay.example/notes'], ['p', original.pubkey]],
  }]);
});

for (const [reason, result] of [
  ['missing sidecar', '{event: notesDemo.original}'],
  ['unusable hints', "{event: notesDemo.original, sidecar: {relayHints: ['wss://', 'https://relay.example', 'wss://user:pass@relay.example', 'wss://relay.example/#fragment']}}"],
  ['wrong event', "{event: notesDemo.events.find(e => e.kind === 1 && e.id !== notesDemo.original.id), sidecar: {relayHints: ['wss://elsewhere.example']}}"],
]) {
  test(`repost stays unsent with ${reason} on the original lookup`, async ({page}) => {
    await open(page, captureReposts + hideOriginalSource + `
      napplet.outbox.getEvent = async id => { lookups.push(id); return {result: ${result}}; };`);
    await page.getByRole('button', {name: 'Repost Lee Park’s note'}).click();
    await expect(page.locator('#notice')).toHaveText('No source relay found for this note. Repost was not sent.');
    expect(await run(page, 'lookups')).toEqual([await run(page, 'notesDemo.original.id')]);
    expect(await run(page, 'templates')).toEqual([]);
  });
}

test('a live-only note carries its subscription source into a repost', async ({page}) => {
  await open(page, captureReposts + `
    napplet.outbox.getEvent = async () => { throw Error('No backfill available'); };`);
  await expect(page.getByRole('button', {name: 'Repost Lee Park’s note'})).toBeVisible();
  await run(page, "window.liveNote = notesDemo.emit(notesDemo.maya, 1, 'Arrived live', [], 1800000001)");
  await page.getByRole('button', {name: '↑ 1 new note', exact: true}).click();
  await page.locator('#stream article').filter({hasText: 'Arrived live'}).getByRole('button', {name: 'Repost Maya Wu’s note'}).click();
  await expect(page.locator('#notice')).toHaveText('Reposted');
  const original = await run(page, 'liveNote') as {id: string; pubkey: string};
  expect(await run(page, 'templates')).toEqual([{
    kind: 6, created_at: 1800000000, content: JSON.stringify(original),
    tags: [['e', original.id, 'wss://following.example'], ['p', original.pubkey]],
  }]);
});

test('an account change during source lookup keeps the prior account’s repost unsent', async ({page}) => {
  await open(page, captureReposts + hideOriginalSource + `
    napplet.outbox.getEvent = id => new Promise(resolve => {
      lookups.push(id);
      window.finishLookup = () => resolve({result: {event: notesDemo.original, sidecar: {relayHints: ['wss://lee.example']}}});
    });`);
  await page.getByRole('button', {name: 'Repost Lee Park’s note'}).click();
  expect(await run(page, 'lookups')).toEqual([await run(page, 'notesDemo.original.id')]);
  await run(page, 'notesDemo.change(notesDemo.second)');
  await expect(page.getByText('Posts from people you follow will appear here')).toBeVisible();
  await run(page, 'finishLookup()');
  expect(await run(page, 'templates')).toEqual([]);
});

test('a fresh device shows the local bookmark scope even if the account has remote saves', async ({page}) => {
  await open(page, `
    notesDemo.saved.set(notesDemo.owner, new Set([notesDemo.original.id]));
    window.listReads = 0;
    napplet.identity.getList = async () => { listReads++; return [notesDemo.original.id]; };`);
  await page.getByRole('button', {name: 'Open bookmarks'}).click();
  await expect(page.locator('#content')).toContainText('No bookmarks saved on this device yet.');
  expect(await run(page, 'listReads')).toBe(0);
});

test('unknown directed delivery keeps the draft under its account across reconnect and session restart',async({page})=>{
  await open(page, `
    window.sends = [];
    const publish = napplet.outbox.publish;
    napplet.outbox.publish = async (template, options) => {
      sends.push(options);
      await publish(template);
      throw Error('Lost response');
    };`);
  const draft = 'Did you take the coast path?\nI might go on Sunday.';
  await page.getByRole('button', {name: 'Reply to Lee Park'}).click();
  await page.locator('textarea').fill(draft);
  await page.locator('form button').click();
  await expect(page.locator('form')).toContainText('Delivery unconfirmed');
  await run(page, "window.dispatchEvent(new Event('online'))");
  await run(page, 'notesDemo.change(notesDemo.second)');
  await expect(page.locator('textarea')).toHaveValue('');
  await run(page, 'notesDemo.change(notesDemo.owner)');
  await expect(page.locator('textarea')).toHaveValue(draft);
  await expect(page.locator('form')).toContainText('Delivery unconfirmed');
  await expect(page.locator('form button')).toBeDisabled();
  expect(await run(page, 'sends')).toEqual([{toInboxes: [await run(page, 'notesDemo.lee')]}]);
});

test('an old pending record restores the draft without claiming a retry or sending', async ({page}) => {
  await open(page, `
    notesDemo.memory.set(notesDemo.owner + '/unconfirmed', JSON.stringify({new: {draft: 'My original note', retrying: true}}));
    window.sends = 0;
    napplet.outbox.publish = async () => { sends++; };`);
  await page.getByRole('button', {name: 'New note', exact: true}).click();
  await expect(page.getByLabel('Public note')).toHaveValue('My original note');
  await expect(page.locator('form [role=status]')).toHaveText('Delivery unconfirmed');
  await expect(page.locator('form button')).toBeDisabled();
  expect(await run(page, 'sends')).toBe(0);
});

test('return through a profile and thread root to the selected reply and triggering feed control', async ({page}) => {
  await open(page,`
    let parent=notesDemo.original; const root=parent.id;
    for (let level=1;level<=5;level++) {
      const tags=[['e',root,'','root']];
      if(level>1) tags.push(['e',parent.id,'','reply']);
      parent=notesDemo.emit(notesDemo.maya,1,'Reply level '+level,tags);
    }`);
  const origin = page.locator('#stream .body').filter({hasText:'First light'});
  await origin.click();
  for (let level=1;level<=5;level++) {
    await page.locator('#content button.body').filter({hasText:'Reply level '+level}).click();
  }
  const current = page.locator('#content article').first();
  await expect(current.locator('.body')).toHaveText('Reply level 5');
  await page.getByRole('button',{name:'View thread root'}).click();
  await expect(current.locator('.body')).toContainText('First light');
  await page.locator('#back').click();
  await expect(current.locator('.body')).toHaveText('Reply level 5');
  await current.locator('.byline').click();
  await expect(page.locator('#content h3')).toHaveText('Maya Wu');
  await page.locator('#back').click();
  await expect(current.locator('.byline')).toBeFocused();
  for(let n=5;n>=1;n--) {
    await expect(current.locator('.body')).toHaveText('Reply level '+n);
    await page.locator('#back').click();
  }
  await expect(current.locator('.body')).toContainText('First light');
  await page.locator('#back').click();
  await expect(origin).toBeFocused();
});

test('cached text opens before a delayed follow lookup resolves', async ({page})=>{
  await open(page);
  await expect.poll(()=>run(page,"JSON.parse(notesDemo.memory.get(notesDemo.owner+'/reading')||'{}').follows?.length")).toBe(2);
  const store = await run(page,'[...notesDemo.memory]');
  await page.unroute('https://notes.test/');
  await open(page, 'for(const [k,v] of '+JSON.stringify(store)+') notesDemo.memory.set(k,v);'+
    'napplet.identity.getFollows=()=>new Promise(resolve=>window.resumeFollows=()=>resolve([notesDemo.maya,notesDemo.jules]));');
  const origin = page.locator('#stream .body').filter({hasText:'First light'});
  await origin.click();
  await expect(page.locator('textarea')).toBeVisible();
  await page.locator('#back').click();
  await expect(origin).toBeFocused();
  await run(page,'resumeFollows()');
});


test('the header wraps within a phone screen at an enlarged root text size', async ({page}) => {
  await open(page);
  await expect(page.locator('#stream article').first()).toBeVisible();
  await page.addStyleTag({content: ':root { font-size: 53px !important; }'});
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', {name:'New note',exact:true}).click();
  await page.locator('textarea').fill('A note at large type');
  await expect(page.getByRole('button', {name:'Post',exact:true})).toBeEnabled();
  await page.locator('#back').click();
  await expect(page.getByRole('heading', {name:'Following'})).toBeVisible();
});

for (const layout of [{width: 390, height: 844, font: 32}, {width: 320, height: 568, font: 53}]) {
  test(`arrivals keep the same sentence on screen at ${layout.font}px type and ${layout.width}px width`, async ({page}) => {
    await page.setViewportSize({width: layout.width, height: layout.height});
    await open(page, `notesDemo.original.content = Array.from({length: 70}, (_, i) => 'Passage ' + i + ' on the coast.').join('\\n');`);
    await page.addStyleTag({content: `:root {font-size: ${layout.font}px !important}`});
    const body = page.getByRole('button', {name: /Passage 0 on the coast/});
    await expect(body).toBeVisible();
    const sentence = (center = false) => body.evaluate((el, center) => {
      const node = el.firstChild!;
      const start = node.textContent!.indexOf('Passage 32');
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + 7);
      const stream = document.querySelector<HTMLElement>('#stream')!;
      if (center) stream.scrollTop += range.getBoundingClientRect().top -
        (stream.getBoundingClientRect().top + stream.clientHeight / 2);
      return range.getBoundingClientRect().top;
    }, center);
    const before = await sentence(true);
    expect(before).toBeLessThan(layout.height);
    await run(page, 'notesDemo.arrive(1)');
    const cue = page.locator('#arrival button');
    await expect(cue).toHaveAccessibleName('↑ 1 new note');
    expect(Math.abs(await sentence() - before)).toBeLessThan(2);
    await run(page, 'notesDemo.arrive(19)');
    await expect(cue).toHaveAccessibleName('↑ 20 new notes');
    expect(Math.abs(await sentence() - before)).toBeLessThan(2);
    const bounds = await cue.boundingBox();
    expect(bounds!.width).toBeLessThanOrEqual(layout.width);
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
    await cue.click();
    await expect(page.locator('#stream article:focus .body')).toHaveText('Field note 1 from the coast path.');
  });
}

test('reopening a short viewport restores the sentence in the scrolling timeline', async ({page}) => {
  await page.setViewportSize({width: 390, height: 240});
  const seed = "notesDemo.original.content = Array.from({length: 70}, (_, i) => 'Passage ' + i + ' on the coast.').join('\\n');";
  await open(page, seed);
  const body = page.getByRole('button', {name: /Passage 0 on the coast/});
  await expect(body).toBeVisible();
  const sentenceTop = (position = false) => body.evaluate((el, position) => {
    const node = el.firstChild!;
    const at = node.textContent!.indexOf('Passage 32');
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 7);
    if (position) document.querySelector('#timeline')!.scrollTop += range.getBoundingClientRect().top - 36;
    return range.getBoundingClientRect().top;
  }, position);
  const before = await sentenceTop(true);
  await run(page, "window.dispatchEvent(new Event('pagehide'))");
  const store = await run(page, '[...notesDemo.memory.entries()]');
  await page.unroute('https://notes.test/');
  await open(page, seed + 'for (const [k,v] of '+JSON.stringify(store)+') notesDemo.memory.set(k,v);');
  await expect(body).toBeVisible();
  await expect.poll(async () => Math.abs(await sentenceTop() - before)).toBeLessThan(2);
});

test('the focused arrival cue remains operable as more notes arrive', async ({page}) => {
  await open(page);
  await expect(page.locator('#stream article')).toHaveCount(2);
  await run(page, 'notesDemo.arrive(1)');
  const cue = page.locator('#arrival button');
  await expect(cue).toHaveText('↑ 1 new note');
  await cue.focus();
  await run(page, "notesDemo.emit(notesDemo.maya,1,'A later arrival',[],Math.floor(Date.now()/1000)+120)");
  await expect(cue).toHaveText('↑ 2 new notes');
  await expect(cue).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#stream article:focus .body')).toHaveText('Field note 1 from the coast path.');
});

test('cached replies stay readable through a delayed, failed and retried thread query', async ({page}) => {
  await open(page, `
    notesDemo.emit(notesDemo.maya, 1, 'Meet at the harbour clock.', [['e', notesDemo.original.id, '', 'root']]);
    notesDemo.emit(notesDemo.robin, 1, 'I packed the tide chart.', [['e', notesDemo.original.id, '', 'root']]);
    const query = napplet.outbox.query;
    let reads = 0;
    napplet.outbox.query = async (filters, options) => {
      if (filters.some(f => f['#e']?.includes(notesDemo.original.id)) && ++reads === 1)
        return new Promise((_, reject) => { window.loseThreadRead = () => reject(Error('Relay unavailable')); });
      return query(filters, options);
    };`);
  await page.getByRole('button', {name: 'Reply to Lee Park'}).click();
  const cached = page.locator('#content button.body').filter({hasText: 'Meet at the harbour clock.'});
  await expect(cached).toBeVisible();
  const draft = page.getByLabel('Replying to Lee Park');
  await draft.fill('I will meet you there.\nSee you soon.');
  const originalBox = await draft.elementHandle();
  const originalReply = await cached.elementHandle();
  await run(page, 'loseThreadRead()');
  const failure = page.locator('#content .state').filter({hasText: 'Some replies could not be loaded.'});
  await expect(failure).toBeVisible();
  await expect(draft).toBeFocused();
  await expect(cached).toBeVisible();
  await failure.getByRole('button', {name: 'Retry'}).click();
  await expect(page.locator('#content button.body').filter({hasText: 'I packed the tide chart.'})).toBeVisible();
  await expect(failure).toHaveCount(0);
  expect(await draft.evaluate((e, original) => e === original, originalBox)).toBe(true);
  expect(await cached.evaluate((e, original) => e === original, originalReply)).toBe(true);
  await expect(draft).toHaveValue('I will meet you there.\nSee you soon.');
  await expect(cached).toHaveCount(1);
});

test('Back focuses the cached reply immediately and a late partial read keeps the reader’s new focus', async ({page}) => {
  await open(page, `
    notesDemo.emit(notesDemo.maya, 1, 'Meet at the harbour clock.', [['e', notesDemo.original.id, '', 'root']]);
    const query = napplet.outbox.query;
    let reads = 0;
    napplet.outbox.query = async (filters, options) => {
      if (filters.some(f => f['#e']?.includes(notesDemo.original.id)) && ++reads === 2)
        return new Promise(resolve => { window.finishThreadRead = () => resolve({events: [], incomplete: true}); });
      return query(filters, options);
    };`);
  await page.getByRole('button', {name: 'Reply to Lee Park'}).click();
  const branch = page.locator('#content button.body').filter({hasText: 'Meet at the harbour clock.'});
  await branch.focus();
  await branch.press('Enter');
  await expect(page.getByLabel('Replying to Maya Wu')).toBeVisible();
  await page.locator('#back').click();
  await expect(branch).toBeFocused();
  const draft = page.getByLabel('Replying to Lee Park');
  await draft.fill('Waiting by the clock.');
  await run(page, 'finishThreadRead()');
  await expect(page.getByText('Some replies could not be loaded.')).toBeVisible();
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue('Waiting by the clock.');
});

test('a live thread keeps the reply being read when an earlier sibling arrives', async ({page}) => {
  await open(page);
  await page.getByRole('button', {name:'Reply to Lee Park'}).click();
  const reply = page.locator('#content button.body').filter({hasText:'I could see the islands'});
  await expect(reply).toBeVisible();
  await reply.focus();
  const handle = await reply.elementHandle();
  await run(page, "notesDemo.emit(notesDemo.maya,1,'An earlier reply',[['e',notesDemo.original.id,'','root']],notesDemo.original.created_at-60)");
  await expect(page.locator('#content button.body').first()).toHaveText('An earlier reply');
  expect(await handle!.evaluate(el => el.isConnected)).toBe(true);
  await expect(reply).toBeFocused();
});

test('saving a reply marks only its own bookmark in the thread', async ({page}) => {
  await open(page);
  await page.getByRole('button', {name:'Reply to Lee Park'}).click();
  const thread = page.locator('#content');
  const reply = thread.locator('article').filter({hasText:'I could see the islands'});
  await reply.getByRole('button',{name:'Bookmark Robin’s note'}).click();
  await expect(page.locator('#notice')).toHaveText('Bookmarked privately');
  await expect(thread.locator('article').first().getByRole('button',{name:'Bookmark Lee Park’s note'})).toHaveAttribute('aria-pressed','false');
  const marked = reply.getByRole('button',{name:'Remove bookmark from Robin’s note'});
  await expect(marked).toHaveAttribute('aria-pressed','true');
  await expect(marked).toBeFocused();
  await marked.click();
  await expect(reply.getByRole('button',{name:'Bookmark Robin’s note'})).toHaveAttribute('aria-pressed','false');
});

async function openColdReply(page: Page, fault: 'none' | 'offline' | 'wrong-kind') {
  await open(page, `
    notesDemo.change('');
    const root = notesDemo.original;
    const wrongKind = ${JSON.stringify(fault)} === 'wrong-kind';
    const parent = wrongKind
      ? notesDemo.emit(notesDemo.robin, 30023, 'Long-form article', [['d', 'story']])
      : notesDemo.emit(notesDemo.robin, 1, 'Meet at the new gate.', [['e', root.id, '', 'root']]);
    const reply = notesDemo.emit(notesDemo.maya, 1, 'I have arrived.', [['e', root.id, '', 'root'], ['e', parent.id, '', 'reply']]);
    window.coldReplyId = reply.id;
    window.parentFault = ${JSON.stringify(fault)};
    const lookup = napplet.outbox.getEvent;
    napplet.outbox.getEvent = async id => {
      if (id === parent.id && window.parentFault === 'offline') throw Error('Offline');
      return lookup(id);
    };
    const query = napplet.outbox.query;
    napplet.outbox.query = filters => filters.every(f => f.kinds?.includes(1) && !f['#e'] && !f.ids)
      ? Promise.resolve({events: []}) : query(filters);
  `);
  await expect(page.getByText('No public notes found on your relays.')).toBeVisible();
  await page.getByLabel('Open a public note').fill(await run(page, 'coldReplyId'));
  await page.getByRole('button', {name: 'Open note', exact: true}).click();
  await expect(page.locator('#content p.body')).toHaveText('I have arrived.');
}

test('a cold public reply names the author it answered', async ({page}) => {
  await openColdReply(page, 'none');
  await expect(page.locator('#content article strong').first()).toHaveText('Maya Wu');
  await expect(page.getByRole('button', {name: 'Replying to Robin · Meet at the new gate.'})).toBeVisible();
});

test('an unavailable direct parent can be retried without losing the root or focus', async ({page}) => {
  await openColdReply(page, 'offline');
  const root = page.getByRole('button', {name: 'View thread root'});
  const retry = page.getByRole('button', {name: 'Load earlier note'});
  await expect(root).toBeVisible();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(retry).toBeFocused();
  await run(page, "parentFault = 'none'");
  await retry.click();
  const parent = page.getByRole('button', {name: 'Replying to Robin · Meet at the new gate.'});
  await expect(parent).toBeFocused();
  await expect(page.locator('#content p.body')).toHaveText('I have arrived.');
  await parent.click();
  await expect(page.locator('#content p.body')).toHaveText('Meet at the new gate.');
  await page.locator('#back').click();
  await expect(root).toBeVisible();
  await expect(page.locator('#content p.body')).toHaveText('I have arrived.');
});

test('a referenced event of a different kind is not displayed as a parent note', async ({page}) => {
  await openColdReply(page, 'wrong-kind');
  await expect(page.getByText('Earlier note unavailable')).toBeVisible();
  await expect(page.locator('#content')).not.toContainText('Long-form article');
  await expect(page.getByRole('button', {name: 'View thread root'})).toBeVisible();
});

test('Following attributes a reply to its direct parent and preserves grouped repost credit', async ({page}) => {
  await open(page, `
    const d = notesDemo;
    const parent = d.emit(d.jules, 1, 'Please meet at the new gate.', [['e', d.original.id, '', 'root']]);
    const reply = d.emit(d.maya, 1, 'I am on my way.', [['e', d.original.id, '', 'root'], ['e', parent.id, '', 'reply']]);
    d.emit(d.jules, 6, '', [['e', reply.id], ['p', d.maya]]);
    d.emit(d.maya, 6, '', [['e', reply.id], ['p', d.maya]]);
  `);
  const reply = page.locator('#stream article').filter({hasText:'I am on my way.'});
  await expect(reply).toHaveCount(1);
  await expect(reply.locator('strong')).toHaveText('Maya Wu');
  await expect(reply).toContainText(/Jules Chan and Maya Wu reposted/);
  await expect(reply.getByText('Replying to Jules Chan', {exact:true})).toBeVisible();
  await expect(reply).not.toContainText('Replying to Lee Park');
  const root = page.locator('#stream article').filter({hasText:'First light on the ridge.'});
  await expect(root).not.toContainText('Replying to');
});

test('a reply referencing a repost does not enter Following or count as a new note', async ({page}) => {
  await open(page);
  await expect(page.locator('#stream article')).toHaveCount(2);
  await run(page, `
    const d = notesDemo;
    const repost = d.events.find(e => e.kind === 6 && e.pubkey === d.maya);
    const eligibleParent = d.events.find(e => e.kind === 1 && e.pubkey === d.jules);
    const now = Math.floor(Date.now()/1000) + 2;
    d.emit(d.jules, 1, 'Reference to a repost', [['e', repost.id, '', 'root']], now);
    d.emit(d.maya, 1, 'Reference to a note', [['e', eligibleParent.id, '', 'root']], now);
  `);
  await expect(page.locator('#arrival button')).toHaveText('↑ 1 new note');
  await page.locator('#arrival button').click();
  await expect(page.locator('#stream article:focus')).toContainText('Reference to a note');
  await expect(page.locator('#stream')).not.toContainText('Reference to a repost');
});

test('a reposted reply labels an unresolved parent without attributing it to a tagged person', async ({page}) => {
  await open(page, `
    const d = notesDemo;
    const withheldId = 'a'.repeat(64);
    const reply = d.emit(d.lee, 1, 'See you at ten.', [['e', withheldId, '', 'root'], ['p', d.jules]]);
    d.emit(d.maya, 6, '', [['e', reply.id], ['p', d.lee]]);
  `);
  const row = page.locator('#stream article').filter({hasText:'See you at ten.'});
  await expect(row).toContainText('Maya Wu reposted');
  await expect(row.locator('strong')).toHaveText('Lee Park');
  await expect(row.getByText('Reply', {exact:true})).toBeVisible();
  await expect(row).not.toContainText('Jules Chan');
});

test('a saved thread appears before follows and profiles, and Back survives their late completion', async ({page}) => {
  await open(page);
  await page.locator('#stream .body').filter({hasText:'First light'}).click();
  await expect(page.locator('#content textarea')).toBeVisible();
  await expect.poll(()=>run(page,"JSON.parse(notesDemo.memory.get(notesDemo.owner+'/reading')||'{}').route?.page")).toBe('thread');
  const store = await run(page,'[...notesDemo.memory]');
  await page.unroute('https://notes.test/');
  await open(page, 'for (const [k,v] of '+JSON.stringify(store)+') notesDemo.memory.set(k,v);'+
    'napplet.identity.getFollows=()=>new Promise(resolve=>window.resumeFollows=()=>resolve([notesDemo.maya,notesDemo.jules]));'+
    'const read=napplet.outbox.query; napplet.outbox.query=(filters,...args)=>filters[0].kinds?.includes(0)?'+
    'new Promise(resolve=>window.resumeName=()=>{napplet.outbox.query=read;resolve(read(filters,...args))}):read(filters,...args);');
  await expect(page.locator('#content .body').first()).toContainText('First light');
  await page.locator('#back').click();
  await expect(page.getByText(/Saved notes · checked/)).toBeVisible();
  await expect.poll(()=>run(page,"JSON.parse(notesDemo.memory.get(notesDemo.owner+'/reading')).route")).toBeUndefined();
  await run(page,'resumeName();resumeFollows()');
  await expect(page.getByText(/Saved notes · checked/)).toHaveCount(0);
  await expect(page.locator('#detail')).toBeHidden();
});

test('offscreen photos wait for the reader and downloaded rows reuse one Resource read', async ({page}) => {
  await open(page, `window.pictures = [];
    napplet.resource.bytes = async url => { pictures.push(url); return new Blob(['fixture'],{type:'image/jpeg'}); };
    for (let i=0;i<18;i++) notesDemo.emit(notesDemo.maya,1,'Picture '+i+' https://sample.invalid/'+i+'.jpg',[],Math.floor(Date.now()/1000)-i);
  `);
  const last = page.locator('#stream article').filter({hasText:'Picture 17'});
  await expect(last).toHaveCount(1);
  await expect.poll(()=>run(page,'pictures.length')).toBeGreaterThan(0);
  expect(await run(page,'pictures.includes("https://sample.invalid/17.jpg")')).toBe(false);
  await last.scrollIntoViewIfNeeded();
  await expect.poll(()=>run(page,'pictures.filter(url=>url.endsWith("/17.jpg")).length')).toBe(1);
  await last.locator('button.image-link').click();
  await expect(page.locator('#content .full-image')).toHaveCount(1);
  expect(await run(page,'pictures.filter(url=>url.endsWith("/17.jpg")).length')).toBe(1);
});

test('24 follows use batched author routes and show notes before profiles finish', async ({page}) => {
  await open(page, `
    const keys = Array.from({length:24}, (_, i) => (500+i).toString(16).padStart(64,'0'));
    napplet.identity.getFollows = async () => keys;
    notesDemo.emit(keys[0],1,'Visible immediately');
    notesDemo.emit(keys[0],0,JSON.stringify({name:'Harper'}));
    const query = napplet.outbox.query;
    napplet.outbox.query = async (filters, options) => {
      if (filters.length <= 4 && options.authors.length > 4) return {events:[],error:'policy denied'};
      if (filters[0].kinds.includes(0)) await new Promise(resolve => window.finishProfiles=resolve);
      else window.feedFilters=filters.map(f=>f.limit);
      return query(filters, options);
    };
    napplet.outbox.subscribe=()=>{throw Error('subscription unavailable')};
  `);
  await expect(page.getByText('Visible immediately')).toBeVisible();
  expect(await run(page,'window.feedFilters')).toEqual([32,32,32,32,32]);
  await run(page,'finishProfiles()');
  await expect(page.getByRole('button',{name:'View profile of Harper'})).toBeVisible();
});

test('Retry after a failed first read still requests existing posts', async ({page}) => {
  await open(page, `
    const query=napplet.outbox.query;
    let first=true;
    napplet.outbox.query=async (f,o)=>{
      if(first){first=false;return {events:[],error:'relay timeout'}}
      return query(f,o)
    };
  `);
  await page.getByRole('button',{name:'Retry'}).click();
  await expect(page.getByText(/First light on the ridge/)).toBeVisible();
});

test('pack members and actions appear before metadata, then show names and avatars in place', async ({page}) => {
  await open(page, `
    notesDemo.change(notesDemo.second);
    const query=napplet.outbox.query;
    napplet.outbox.query=async (filters, options)=>{
      if(filters.some(f=>f.kinds.includes(0)&&f.authors.includes(notesDemo.lee)))
        await new Promise(resolve=>window.showNames=resolve);
      return query(filters,options);
    };
    napplet.resource.bytes=async () => new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],{type:'image/png'});
  `);
  await page.getByRole('button',{name:'Find people'}).click();
  await page.getByRole('button',{name:/Photography/}).click();
  await expect(page.locator('.person')).toHaveCount(2);
  const follow = page.locator('.person').last().getByRole('button',{name:'Follow',exact:true});
  await follow.focus();
  await run(page,'showNames()');
  const lee=page.locator('.person-name').filter({hasText:'Lee Park'});
  await expect(lee.locator('img')).toBeVisible();
  await expect(follow).toBeFocused();
});

test('a busy follow group cannot skip posts in a quieter group or across Load older', async ({page}) => {
  await open(page, `
    const authors=Array.from({length:6},(_,i)=>(700+i).toString(16).padStart(64,'0'));
    napplet.identity.getFollows=async()=>authors;
    for(let i=0;i<40;i++)notesDemo.emit(authors[0],1,'Busy post '+i,[],1700000000-i);
    notesDemo.emit(authors[1],1,'Older quiet author',[],1699999900);
  `);
  await expect(page.getByText('Busy post 31',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Load older notes'}).click();
  await expect(page.getByText('Busy post 32',{exact:true})).toBeVisible();
  await expect(page.getByText('Older quiet author')).toBeVisible();
});

test('a rejected author plan can still read posts and profiles from connected relays', async ({page}) => {
  await open(page, `
    const query=napplet.outbox.query;
    napplet.relay={query:async filters=>(await query(filters)).events};
    napplet.outbox.query=(filters,opts)=>filters[0].authors
      ? Promise.resolve({error:'policy denied', events:[]}) : query(filters,opts);
  `);
  await expect(page.getByRole('button',{name:'View profile of Lee Park'})).toBeVisible();
  await expect(page.getByText('Some relays did not return all notes.')).toBeVisible();
});

for (const colorScheme of ['dark','light'] as const) {
  for (const width of [390,1280]) test('one family action per pane group at ' + width + ' in ' + colorScheme, async ({page}) => {
    await page.setViewportSize({ width, height:844 });
    await page.emulateMedia({ colorScheme });
    await open(page);
    await expect(page.locator('#stream article').first()).toBeVisible();
    await expect(page.locator('h1')).not.toHaveCSS('font-family', /Georgia/);
    expect(await page.evaluate(accentFills)).toEqual(['New note']);
    await page.locator('#compose').click();
    await expect(page.locator('textarea')).toBeVisible();
    expect(await page.evaluate(accentFills)).toEqual(['Post']);
    const {background,border} = await page.locator('textarea').evaluate(field => ({
      background:getComputedStyle(field).backgroundColor, border:getComputedStyle(field).borderTopColor,
    }));
    expect(contrastOf(border,background)).toBeGreaterThanOrEqual(3);
    await page.locator('#back').click();
    await page.getByRole('button',{name:'Reply to Lee Park'}).first().click();
    await expect(page.locator('textarea')).toBeVisible();
    expect(await page.evaluate(accentFills)).toEqual(['Reply']);
    await page.locator('#back').click();
    await page.locator('#bookmarks').click();
    await expect(page.locator('#content')).toContainText(/bookmarks/i);
    expect((await page.evaluate(accentFills)).length).toBeLessThanOrEqual(1);
  });
}

test('a theme change takes precedence over the initial read, including background alone', async ({page}) => {
  await page.emulateMedia({colorScheme:'light'});
  await open(page, `
    napplet.theme = {
      get:async()=>({colors:{background:"#ffffff",text:"#000000",primary:"#aa4708"}}),
      onChanged:fn=>{fn({colors:{background:"#101010"}});return {close(){}}}
    };`);
  await expect(page.locator('html')).toHaveCSS('background-color','rgb(16, 16, 16)');
  await expect(page.locator('#app')).toHaveCSS('color','rgb(247, 239, 230)');
});
