import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [guest, version, run] = process.argv.slice(2);
assert(/^[a-z][a-z0-9-]+$/.test(guest ?? '') && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version ?? '') && /^\d+$/.test(run ?? ''),
  'Usage: node studio/scripts/prepare-release.mjs shortwave 0.1.0-alpha.1 RUN_ID');
const policy = JSON.parse(await readFile(`studio/releases/${guest}.json`));
const starters = guest === 'podcast' ? await import('./podcast-starters.mjs') : null;
const bundle = await starters?.checkPodcastRelease();
const gh = (...args) => execFileSync('gh', [...args, '--repo', 'macro88/napplets'], { encoding: 'utf8' });
const source = JSON.parse(gh('run', 'view', run, '--json', 'workflowName,headSha,headBranch,event,conclusion,url'));
assert(source.workflowName === 'Playable gallery' && source.headBranch === 'main' &&
  source.event === 'push' && source.conclusion === 'success', 'Expected a successful main push build');
const root = '.local-release';
await mkdir(root, { recursive: true });
const dir = await mkdtemp(path.join(root, '.prepare-'));
const target = path.join(root, guest + '-' + version);
try {
  const dist = path.join(dir, 'dist');
  gh('run', 'download', run, '--name', policy.artifact, '--dir', dist);
  const manifest = JSON.parse(await readFile(path.join(dist, '.nip5a-manifest.json')));
  const bytes = await readFile(path.join(dist, 'index.html'));
  if (starters) starters.checkCandidate(bytes, bundle);
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.equal(manifest.artifactHash, hash);
  for (const [key, value] of [['d', policy.app], ['x', hash]]) {
    assert.deepEqual(manifest.tags.filter(tag => tag[0] === key), [[key, value]]);
  }
  assert.equal(manifest.kind, 35129);
  await mkdir(path.join(dir, '.napplet'));
  const config = await readFile(`apps/${policy.directory ?? policy.app}/.napplet/config.yaml`, 'utf8');
  await writeFile(path.join(dir, '.napplet/config.yaml'), config);
  await writeFile(path.join(dir, 'candidate.json'), JSON.stringify({guest, version, source, ...policy, hash, size: bytes.length}, null, 2));
  await rename(dir, target);
  console.log(`${target} (${bytes.length} bytes)\nSHA-256 ${hash}\n${source.url}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
