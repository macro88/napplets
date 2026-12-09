import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { generateSecretKey, getPublicKey, nip19, SimplePool, verifyEvent } from 'nostr-tools';
import { BunkerSigner, createNostrConnectURI } from 'nostr-tools/nip46';
import { renderSVG } from 'uqr';

const [mode, directory] = process.argv.slice(2);
assert(['plan', 'publish', 'publish-available', 'verify', 'verify-available'].includes(mode) && directory, 'Expected plan, publish, verify, publish-available or verify-available and a candidate directory');
const dir = path.resolve(directory);
const json = async name => JSON.parse(await readFile(path.join(dir, name), 'utf8'));
const c = await json('candidate.json');
assert(/^[a-z][a-z0-9-]+$/.test(c.guest));
const policy = JSON.parse(await readFile(`studio/releases/${c.guest}.json`));
for (const [key, value] of Object.entries(policy)) assert.deepEqual(c[key], value);
const data = await readFile(path.join(dir, 'dist/index.html'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
assert.equal(digest(data), c.hash);
const sidecar = await json('dist/.nip5a-manifest.json');
assert.equal(sidecar.artifactHash, c.hash);
const localMacCli = path.resolve('.local-release/cli/napplet-darwin-aarch64');
const defaultCli = process.platform === 'darwin' && process.arch === 'arm64' && existsSync(localMacCli)
  ? localMacCli : 'napplet';
const cli = process.env.NAPPLET_CLI ? path.resolve(process.env.NAPPLET_CLI) : defaultCli;
assert.equal(execFileSync(cli, ['--version'], {encoding:'utf8'}).trim(), 'napplet 0.17.1');
const preview = JSON.parse(execFileSync(cli, ['deploy', '-i', '--dry-run', '--json', '--format', 'current',
  '--name', c.app, '--no-zapstore', '--no-screenshot', '--description', sidecar.content + ' Version ' + c.version + '.',
  ...c.relays.flatMap(r => ['--relay', r]), ...c.servers.flatMap(s => ['--server', s])],
  {cwd:dir, encoding:'utf8'}));
assert.equal(preview.manifests.length, 1);
const { template, files } = preview.manifests[0];
const blobs = [{ hash: c.hash, type: 'text/html', data }];
const mediaTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
for (const key of ['icon','screenshot']) {
  const declarations = sidecar.tags.filter(tag => tag[0] === key);
  assert.deepEqual(template.tags.filter(tag => tag[0] === key), declarations);
  for (const tag of declarations) {
    const hash = key === 'icon' ? tag[1] : tag.find(field => field.startsWith('x '))?.slice(2);
    const type = key === 'icon' ? tag[2] : tag.find(field => field.startsWith('m '))?.slice(2);
    assert(/^[a-f0-9]{64}$/.test(hash) && mediaTypes.has(type), 'Invalid presentation media');
    let bytes;
    if (key === 'icon') {
      const icon = data.toString('utf8').match(/<link rel="icon" href="data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)"/);
      assert(icon && icon[1] === type, 'Missing embedded icon');
      bytes = Buffer.from(icon[2], 'base64');
    } else {
      const file = files.find(file => file.sha256 === hash);
      assert(file && new RegExp('^/'+hash+'\\.(webp|png|jpg|jpeg)$').test(file.path), 'Missing screenshot');
      bytes = await readFile(path.join(dir,'dist',file.path.slice(1)));
    }
    assert.equal(digest(bytes), hash);
    if (!blobs.some(blob => blob.hash === hash)) blobs.push({hash,type,data:bytes});
  }
}
assert.deepEqual(new Set(files.map(file => file.sha256)),new Set(blobs.map(blob => blob.hash)));
assert.equal(template.kind, 35129);
const tags = (event, key) => event.tags.filter(t => t[0] === key).map(t => t[1]);
for (const key of ['x','d','R','O','title']) assert.deepEqual(tags(template,key), tags(sidecar,key));
assert.deepEqual(tags(template,'server'), c.servers);
console.log(c.version, c.hash, '\n', template);
if (mode === 'plan') process.exit(0);

const pool = new SimplePool();
const address = {kind:35129, identifier:c.app, pubkey:c.publisher, relays:c.relays};
const filter = {kinds:[35129], authors:[c.publisher], '#d':[c.app], limit:1};
const pairingFile = path.join(dir,'amber-pairing.svg');
const lock = path.join(dir,'.publishing');
let signer;
async function sign(request) {
  if (!signer) {
    const secret = generateSecretKey();
    const uri = createNostrConnectURI({clientPubkey:getPublicKey(secret), relays:c.relays,
      secret:randomBytes(24).toString('hex'), name:'ExoSquare Napplet Publisher',
      perms:['get_public_key','sign_event:35129','sign_event:24242']});
    const connection = BunkerSigner.fromURI(secret, uri, {pool, skipSwitchRelays:true}, AbortSignal.timeout(15*60_000));
    await writeFile(pairingFile, renderSVG(uri,{border:4}), {mode:0o600});
    console.log('Scan the local pairing QR in Amber:', pairingFile);
    signer = await connection;
    assert.equal(await signer.getPublicKey(), c.publisher, 'Select the official ExoSquare account in Amber');
    await rm(pairingFile, {force:true});
  }
  console.log('Awaiting Amber signature', request.kind, request.content);
  const event = await signer.signEvent(request);
  assert(verifyEvent(event));
  assert.equal(event.pubkey,c.publisher);
  for (const key of ['kind','created_at','tags','content']) assert.deepEqual(event[key],request[key]);
  return event;
}
async function storedEvent() {
  let event;
  try { event = await json('signed-event.json'); }
  catch (e) {
    if (e.code !== 'ENOENT' || mode !== 'publish') throw e;
    event = await sign(template);
    await writeFile(path.join(dir,'signed-event.tmp'), JSON.stringify(event,null,2));
    await rename(path.join(dir,'signed-event.tmp'),path.join(dir,'signed-event.json'));
  }
  assert(verifyEvent(event) && event.pubkey === c.publisher);
  for (const key of ['kind','tags','content']) assert.deepEqual(event[key],template[key]);
  return event;
}
async function readBlob(server, blob) {
  const res = await fetch(server+'/'+blob.hash, {signal:AbortSignal.timeout(20000)});
  if (res.status === 404) return false;
  assert(res.ok, server+' read HTTP '+res.status);
  assert.equal(digest(Buffer.from(await res.arrayBuffer())),blob.hash);
  return true;
}
async function authorizeUpload(server) {
  const created = now();
  return sign({kind:24242, created_at:created, content:'Upload '+c.guest+' '+c.version,
    tags:[['t','upload'],...blobs.map(blob => ['x',blob.hash]),['server',new URL(server).hostname],['expiration',String(created+600)]]});
}
async function uploadBlob(server, blob, auth) {
  const res = await fetch(server+'/upload',{method:'PUT',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Nostr '+Buffer.from(JSON.stringify(auth)).toString('base64url'),
      'Content-Type':blob.type, 'X-SHA-256':blob.hash},body:blob.data});
  assert(res.ok,server+' upload HTTP '+res.status+' '+(res.headers.get('x-reason') || ''));
  assert(await readBlob(server, blob),'Uploaded blob unavailable at '+server);
}
async function resolveHead(relay) {
  // A fresh connection checks what a new tester can resolve after publication.
  const socket = new WebSocket(relay);
  let head;
  try {
    return await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(new Error('Relay query timed out: '+relay)),12000);
      socket.onopen = () => socket.send(JSON.stringify(['REQ','release',filter]));
      socket.onclose = socket.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Relay query closed: '+relay));
      };
      socket.onmessage = ({data}) => {
        try {
          const [type,id,event] = JSON.parse(data);
          if (id !== 'release') return;
          if (type === 'EOSE') { clearTimeout(timer); resolve(head); }
          if (type === 'CLOSED') throw new Error('Relay refused query: '+relay);
          if (type !== 'EVENT' || event.pubkey !== c.publisher || event.kind !== 35129 ||
              !tags(event,'d').includes(c.app) || !verifyEvent(event)) return;
          if (!head || event.created_at > head.created_at ||
              (event.created_at === head.created_at && event.id < head.id)) head = event;
        } catch (cause) { clearTimeout(timer); reject(cause); }
      };
    });
  } finally {
    socket.close();
  }
}
await mkdir(lock);
try {
  const event = await storedEvent();
  const verifiedMirrors = [];
  for (const server of c.servers) {
    let complete = true;
    let authorization;
    for (const blob of blobs) {
      if (await readBlob(server, blob)) continue;
      if (mode.endsWith('-available')) {
        console.warn('Missing mirror copy',server,blob.hash);
        complete = false;
        break;
      }
      assert.equal(mode,'publish','Missing blob on '+server);
      authorization ??= await authorizeUpload(server);
      await uploadBlob(server,blob,authorization);
    }
    if (!complete) continue;
    verifiedMirrors.push(server);
    console.log('Verified release files',server);
  }
  assert(verifiedMirrors.length > 0,'No verified artifact mirror');
  for (const relay of c.relays) {
    let head = await resolveHead(relay);
    if (head?.id !== event.id && ['publish','publish-available'].includes(mode)) {
      assert(!head || head.created_at < event.created_at,'A newer or concurrent release exists on '+relay);
      await Promise.all(pool.publish([relay],event,{maxWait:12000}));
      head = await resolveHead(relay);
    }
    assert(head && verifyEvent(head) && head.id === event.id,'Release readback failed on '+relay);
    console.log('Verified manifest',relay);
  }
  const naddr = nip19.naddrEncode(address);
  await writeFile(path.join(dir,'tester.svg'),renderSVG('nostr:'+naddr,{border:4}));
  await writeFile(path.join(dir,'receipt.json'),JSON.stringify({...c,verifiedMirrors,eventId:event.id,naddr,verifiedAt:new Date().toISOString()},null,2));
  console.log('Verified tester address:',naddr);
} finally {
  try { await signer?.close(); } finally {
    pool.destroy();
    await rm(pairingFile,{force:true});
    await rm(lock,{recursive:true});
  }
}
