import { identity, themeGet, themeOnChanged } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { Session } from './session.js';
import { message, button, box } from './ui.js';
import { isKey } from './model.js';
import { applyTheme } from '@napplets/family-kit/theme';
import '@napplets/family-kit/family.css';
import './styles.css';
const space = document.querySelector<HTMLElement>('#space')!;
let session: Session | undefined,
  revision = 0;
const subscriptions: { close(): void }[] = [];
function switchTo(key: string) {
  revision++;
  session?.close();
  message('');
  space.replaceChildren('Opening your address book…');
  session = new Session(isKey(key) ? key : '', space);
  void session.start();
}
async function init() {
  const id = revision;
  try {
    const key = await identity.getPublicKey();
    if (id === revision) switchTo(key);
  } catch {
    if (id === revision)
      space.replaceChildren(box('pad', 'Could not check your account.', button('Retry', init)));
  }
}
if (runtimeHasDomain('theme')) {
  let changed = false;
  const sub = themeOnChanged(theme => {
    changed = true;
    applyTheme(theme);
  });
  if (sub) subscriptions.push(sub);
  void themeGet()
    .then(theme => { if (!changed) applyTheme(theme); })
    .catch(() => {});
}
if (runtimeHasDomain('identity')) {
  const sub = identity.onChanged(switchTo);
  if (sub) subscriptions.push(sub);
  void init();
} else if (runtimeHasDomain('outbox')) switchTo('');
else space.replaceChildren(box('pad', 'Open this file in a compatible Nostr shell.'));
window.addEventListener(
  'pagehide',
  () => {
    revision++;
    session?.close();
    for (const sub of subscriptions) sub.close();
  },
  { once: true },
);
