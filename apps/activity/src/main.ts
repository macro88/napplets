import { identity, themeGet, themeOnChanged, type Theme } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { Inbox } from './inbox.js';
import { button } from './view.js';
import './styles.css';

const stream = document.querySelector<HTMLElement>('#stream')!;
let current: Inbox | undefined,
  generation = 0;
function change(key: string) {
  generation++;
  current?.close();
  current = undefined;
  stream.replaceChildren(
    key ? 'Loading replies…' : 'Connect an account in your shell. ',
    button('Retry', () => void boot()),
  );
  if (!key) return;
  const inbox = new Inbox(key);
  current = inbox;
  void inbox.start().catch(() => {
    if (current === inbox)
      stream.replaceChildren(
        'Couldn’t load activity. ',
        button('Retry', () => void boot()),
      );
  });
}
async function boot() {
  const id = ++generation;
  try {
    const key = await identity.getPublicKey();
    if (id === generation) change(key);
  } catch {
    if (id === generation) change('');
  }
}
function apply(theme: Theme) {
  const css = document.documentElement.style;
  const { background, text, primary } = theme.colors;
  for (const [key, color] of Object.entries({
    '--bg': background,
    '--ink': text,
    '--accent': primary,
  })) {
    if (color && CSS.supports('color', color)) css.setProperty(key, color);
  }
  if (/^#[0-9a-f]{6}$/i.test(primary)) {
    const c = parseInt(primary.slice(1), 16);
    css.setProperty(
      '--on',
      0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255) > 145
        ? '#211f1d'
        : 'white',
    );
  }
}
if (runtimeHasDomain('theme')) {
  void themeGet()
    .then(apply)
    .catch(() => {});
  themeOnChanged(apply);
}
if (runtimeHasDomain('identity')) identity.onChanged((key) => change(key));
window.addEventListener('pagehide', () => {
  generation++;
  current?.close();
  current = undefined;
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) void boot();
});
void boot();
