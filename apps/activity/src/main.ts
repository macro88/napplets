import { identity, themeGet, themeOnChanged } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { Inbox } from './inbox.js';
import { button } from './view.js';
import { applyTheme } from '@napplets/family-kit/theme';
import '@napplets/family-kit/family.css';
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
if (runtimeHasDomain('theme')) {
  let changed = false;
  void Promise.resolve()
    .then(themeGet)
    .then(theme => {
      if (!changed) applyTheme(theme);
    })
    .catch(() => {});
  try {
    themeOnChanged(theme => {
      changed = true;
      applyTheme(theme);
    });
  } catch {
    // A shell can still provide its initial appearance without live updates.
  }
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
