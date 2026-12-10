import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { bech32 } from '@scure/base';
import { SimplePool } from 'nostr-tools';
import { BunkerSigner } from 'nostr-tools/nip46';

export const exosquare = '1e870530b08fe0ed2fba269105d531eb4af8c14f3a1d6dbaa283e706bf01cd09';
const reference = 'exosquare-shortwave-alpha2';

function loadSession() {
  assert.equal(process.platform, 'darwin', 'Use the Studio Mac with the registered Amber session');
  let encoded;
  try {
    encoded = execFileSync('/usr/bin/security', ['find-generic-password', '-s', 'napplet', '-a', reference, '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    throw new Error('Cannot access the saved Amber registration in macOS Keychain: ' + reference);
  }
  // Napplet CLI 0.17.1 stores a checksummed nbunksec TLV. Decoder errors can echo inputs.
  try {
    if (!encoded.startsWith('nbunksec1')) throw new Error();
    const bytes = bech32.decodeToBytes(encoded).bytes;
    const relays = [];
    let pubkey, localKey;
    for (let i = 0; i < bytes.length;) {
      const type = bytes[i++], size = bytes[i++];
      if (size === undefined || i + size > bytes.length) throw new Error();
      const field = Buffer.from(bytes.subarray(i, i + size));
      if (type === 0) pubkey = field.toString('hex');
      if (type === 1) localKey = field;
      if (type === 2) relays.push(field.toString());
      i += size;
    }
    if (pubkey?.length !== 64 || localKey?.length !== 32 || !relays.length ||
        !relays.every(relay => new URL(relay).protocol === 'wss:')) throw new Error();
    return { localKey, pointer: { pubkey, relays, secret: null } };
  } catch {
    throw new Error('The saved registration is not a supported Amber remote session');
  }
}

export async function openAmber(expectedPublisher) {
  assert.equal(expectedPublisher, exosquare, 'This registration belongs to ExoSquare');
  const { localKey, pointer } = loadSession();
  const pool = new SimplePool();
  const signer = BunkerSigner.fromBunker(localKey, pointer, { pool, skipSwitchRelays: true });
  const close = async () => { await signer.close(); pool.destroy(); };
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Amber did not answer within 45 seconds. Open Amber and retry the saved connection.')), 45000);
    });
    const pubkey = await Promise.race([signer.getPublicKey(), timeout]);
    assert.equal(pubkey, expectedPublisher, 'Amber returned a different publisher');
    return { pubkey, signEvent: request => signer.signEvent(request), close };
  } catch (error) {
    await close();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
