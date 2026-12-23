import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const base = new URL('.', import.meta.url);
const [template, family, css, notices, regular, semibold, morning, night, bundle] = await Promise.all([
  readFile(new URL('index.template.html', base), 'utf8'),
  readFile(new URL(import.meta.resolve('@napplets/family-kit/family.css')), 'utf8'),
  readFile(new URL('src/style.css', base), 'utf8'),
  readFile(new URL('THIRD_PARTY_NOTICES.txt', base), 'utf8'),
  readFile(new URL('fonts/Barlow-Regular.woff2', base)),
  readFile(new URL('fonts/Barlow-SemiBold.woff2', base)),
  readFile(new URL('artwork/launch-morning.jpg', base)),
  readFile(new URL('artwork/launch-night.jpg', base)),
  build({
    absWorkingDir: fileURLToPath(base),
    entryPoints: ['src/main.ts'],
    bundle: true,
    format: 'iife',
    minifyWhitespace: true,
    minifySyntax: true,
    minifyIdentifiers: false,
    target: ['es2022', 'safari16', 'chrome108'],
    write: false,
    legalComments: 'inline',
  }),
]);

if (notices.includes('-->')) throw new Error('Third-party notices contain an HTML comment terminator.');
const face = (weight, font) => `@font-face { font-family: Barlow; font-weight: ${weight}; font-display: swap; src: url(data:font/woff2;base64,${font.toString('base64')}) format("woff2"); }`;
const icon = await readFile(new URL('artwork/discover.webp', base));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = template.replace('ICON_DATA', 'data:image/webp;base64,' + icon.toString('base64')).replace('/* CSS */', () => [face(400, regular), face(600, semibold), family, css].join('\n'))
  .replace('LAUNCH_MORNING', () => 'data:image/jpeg;base64,' + morning.toString('base64'))
  .replace('LAUNCH_NIGHT', () => 'data:image/jpeg;base64,' + night.toString('base64'))
  .replace('<!-- THIRD_PARTY_NOTICES -->', () => `<!--
${notices.trimEnd()}
-->`)
  .replace('/* JS */', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
const bytes = Buffer.from(artifact);
if (bytes.length > 2 * 1024 * 1024) throw new Error('Catalog exceeds the 2 MiB artifact limit.');
await mkdir(new URL('dist/', base), { recursive: true });
// The deploy CLI inventories the directory. Drop obsolete content-addressed previews on rebuild.
for (const name of await readdir(new URL('dist/', base))) {
  if (/^[0-9a-f]{64}\.png$/.test(name)) await unlink(new URL('dist/' + name, base));
}
await writeFile(new URL('dist/index.html', base), bytes);
const artifactHash = createHash('sha256').update(bytes).digest('hex');
const screenshots = [];
for (const [file, alt] of [
  ['directory.png', 'Discover showing search, categories and a recommendation for Profile'],
  ['details.png', 'Pocket Almanac listing with its launch photograph, access requirements and publication details'],
]) {
  const bytes = await readFile(new URL('artwork/' + file, base));
  const hash = digest(bytes);
  await writeFile(new URL('dist/' + hash + '.png', base), bytes);
  screenshots.push(['screenshot', 'x ' + hash, 'm image/png',
    'dim ' + bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), 'size ' + bytes.length, 'alt ' + alt]);
}
const manifest = {
  artifactHash,
  kind: 35129,
  created_at: Math.floor(Date.now() / 1000),
  content: 'Find napplets, see what access they need, and open them in your workspace.',
  tags: [
    ['d', 'napplet-discovery'], ['title', 'Discover'], ['x', artifactHash], ['source', 'https://github.com/macro88/napplets'],
    ['icon', digest(icon), 'image/webp'], ...screenshots, ['R', 'relay'],
    ...['link', 'lists', 'outbox', 'resource', 'theme'].map(domain => ['O', domain]),
  ],
};
await writeFile(new URL('dist/.nip5a-manifest.json', base), JSON.stringify(manifest, null, 2) + '\n');
process.stdout.write(`dist/index.html  ${bytes.length} bytes  SHA256 ${artifactHash}\n`);
