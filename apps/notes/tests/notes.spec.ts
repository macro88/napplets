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
  expect(html).not.toMatch(/<script[^>]*\ssrc=|<link[^>]*rel="stylesheet"/);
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
  await page.locator('#content article').first().getByRole('button',{name: 'Reply', exact:true}).click();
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

test('a fresh device reads private bookmarks through the advertised owner-approved selector',async({page})=>{
  await open(page,`
    const available = napplet.lists.supported;
    napplet.lists.supported=async()=> (await available()).map(list=>({...list,privateReadSelector:'bookmarks.private.v1'}));
    napplet.identity.getList=async selector=>{if(selector!=='bookmarks.private.v1') throw Error('Wrong list'); return [notesDemo.original.id];};`);
  await page.getByRole('button',{name:'Open bookmarks'}).click();
  await expect(page.locator('#content .body')).toContainText('First light');
  await expect(page.locator('#content')).not.toContainText('saved on this device');
});
test('directed reply after a lost acknowledgement uses one persisted delivery ID, then clears the matching draft on confirmation',async({page})=>{
  await open(page,`
    let sent=0, key, eventId, delivered=false;
    const publish=napplet.outbox.publish;
    napplet.outbox.publish=async(template,options)=>{
      sent++; key=options?.deliveryId;
      await publish(template,options);
      eventId=notesDemo.events.find(e=>e.content===template.content)?.id;
      return {ok:false,error:'publication result unknown',eventId};
    };
    window.hypergolicOutboxDelivery={version:1,status:async(id)=>id===key&&eventId?{profile:'hypergolic.outbox-delivery/1',deliveryId:key,eventId,state:delivered?'delivered':'pending'}:null};
    window.confirmDelivery=()=>{delivered=true;window.dispatchEvent(new Event('online'));};
    window.replySend=()=>({sent,key});`);
  await page.getByRole('button',{name:'Reply to Lee Park'}).click();
  await page.locator('textarea').fill('Durable test reply');
  await page.locator('form button').click();
  await expect(page.locator('form')).toContainText('Saved for redelivery');
  await expect(page.locator('form button')).toBeDisabled();
  expect(await run(page,'replySend()')).toEqual({sent:1,key:expect.stringMatching(/^[0-9a-f]{32}$/)});
  await run(page,'confirmDelivery()');
  await expect(page.locator('textarea')).toHaveValue('');
  expect(await run(page,'replySend().sent')).toBe(1);
});

test('a cancelled delivery keeps the draft available without resubmitting it', async ({page}) => {
  await open(page, `
    let sends = 0, deliveryId, eventId, state = 'pending';
    const publish = napplet.outbox.publish;
    napplet.outbox.publish = async (template, options) => {
      sends++;
      deliveryId = options?.deliveryId;
      await publish(template, options);
      eventId = notesDemo.events.find(e => e.content === template.content)?.id;
      return {ok: false, error: 'publication result unknown', eventId};
    };
    window.hypergolicOutboxDelivery = {
      version: 1,
      status: async id => id === deliveryId && eventId
        ? {profile: 'hypergolic.outbox-delivery/1', deliveryId, eventId, state}
        : null,
    };
    window.cancelDelivery = () => {
      state = 'cancelled';
      window.dispatchEvent(new Event('online'));
    };
    window.countSends = () => sends;`);
  await page.getByRole('button', {name: 'Reply to Lee Park'}).click();
  const draft = 'Keep this draft when redelivery stops.';
  await page.locator('textarea').fill(draft);
  await page.locator('form button').click();
  await expect(page.locator('form')).toContainText('Saved for redelivery');
  await expect(page.locator('form button')).toBeDisabled();

  await run(page, 'cancelDelivery()');
  await expect(page.locator('#notice')).toHaveText('Redelivery stopped. Draft kept.');
  await expect(page.locator('textarea')).toHaveValue(draft);
  await expect(page.locator('form button')).toBeEnabled();
  expect(await run(page, "JSON.parse(notesDemo.memory.get(notesDemo.owner + '/unconfirmed'))")).toEqual({});
  expect(await run(page, 'countSends()')).toBe(1);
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
