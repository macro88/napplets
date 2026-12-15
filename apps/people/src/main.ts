import { identity, themeGet, themeOnChanged, type Theme } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { Session } from './session.js';
import { message, button, box } from './ui.js';
import { isKey } from './model.js';
import './styles.css';
const space = document.querySelector<HTMLElement>('#space')!;
let session: Session | undefined,
  revision = 0;
const subscriptions: { close(): void }[] = [];
function apply(t: Theme) {
  const css = document.documentElement.style;
  for (const [token, value] of Object.entries({
    '--bg': t.colors.background,
    '--ink': t.colors.text,
    '--accent': t.colors.primary,
  })) {
    if (value && CSS.supports('color', value)) css.setProperty(token, value);
  }
  const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    const n = parseInt(color.slice(1), 16);
    css.setProperty(
      '--on',
      (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 145 ? '#211f1d' : 'white',
    );
  }
}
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
  const sub = themeOnChanged(apply);
  if (sub) subscriptions.push(sub);
  void themeGet()
    .then(apply)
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
