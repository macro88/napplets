import { resource } from '@napplet/sdk';
import { isKey, profile, winners } from './model.js';
import type { Source } from './source.js';

const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export function identifier(input: string) {
  const value = input.trim();
  if (!/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(value) || /nsec1|ncryptsec1/i.test(value)) return;
  const [name, domain] = value.toLowerCase().split('@');
  if (!name || !domain || domain.length > 253 || !domain.includes('.')) return;
  if (!domain.split('.').every(label => domainLabel.test(label)) ||
      /\.(?:[0-9]+|0x[0-9a-f]+|local|localhost|internal|lan|invalid|arpa|test|example|onion)$/.test(domain)) return;
  return { name, domain, address: name + '@' + domain };
}

// Use the Resource grant only after an explicit request naming the domain.
// Ignore relay hints and require the latest public profile to claim this address.
export async function addressMatch(api: Source, target: NonNullable<ReturnType<typeof identifier>>) {
  api.check();
  const bytes = await resource.bytes('https://' + target.domain + '/.well-known/nostr.json?name=' + target.name);
  api.check();
  if (bytes.size > 64 * 1024) return;
  const document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await bytes.arrayBuffer()));
  api.check();
  const names = document?.names;
  if (!names || typeof names !== 'object' || Array.isArray(names) || !Object.hasOwn(names, target.name)) return;
  const key = names[target.name];
  if (!isKey(key)) return;
  const rows = await api.read([{ kinds: [0], authors: [key], limit: 1 }], [key]);
  const latest = winners(rows.filter(event => event.kind === 0)).get(key);
  if (!latest || profile(latest)?.id.toLowerCase() !== target.address) return;
  api.ingest([latest]);
  if (api.authors.get(key)?.id === latest.id) return key;
}

export function searchRelay(text: string) {
  if (!/^wss:\/\//i.test(text) || /[\\\s?#@]/.test(text)) return;
  try {
    const url = new URL(text);
    if (url.protocol === 'wss:' && url.hostname.includes('.') && !url.username && !url.password) return text;
  } catch {
    // Unsupported relay addresses still allow local results.
  }
}
