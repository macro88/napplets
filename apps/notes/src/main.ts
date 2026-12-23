import { identity, intent, themeGet, themeOnChanged, type Theme } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { Session } from './session.js';
import { hexKey } from './model.js';
import { btn, glyph, scrollOwner, state } from './view.js';
import './styles.css';
let current: Session | undefined,
  activeKey: string | undefined,
  epoch = 0;
let pendingNote: string | undefined;
const stream = document.querySelector<HTMLElement>('#stream')!;
function apply(t: Theme) {
  const css = document.documentElement.style;
  for (const [token, value] of Object.entries({
    '--bg': t.colors.background,
    '--ink': t.colors.text,
    '--accent': t.colors.primary,
  }))
    if (value && CSS.supports('color', value)) css.setProperty(token, value);
  const hex = t.colors.primary?.match(/^#([a-f0-9]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    css.setProperty(
      '--on-accent',
      (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 145
        ? '#211f1d'
        : '#fff',
    );
  }
}
async function change(key: string, force = false) {
  if (key === activeKey && !force) return;
  const thread = current?.selectedThread();
  activeKey = key;
  const rev = ++epoch;
  current?.stop();
  current = undefined;
  document.querySelector('#app')!.classList.remove('detail-open');
  document.querySelector<HTMLElement>('#detail')!.hidden = true;
  for (const selector of ['#content', '#notice', '#arrival'])
    document.querySelector(selector)!.replaceChildren();
  scrollOwner(stream).scrollTop = 0;
  stream.replaceChildren(
    state(
      key
        ? 'Loading following…'
        : 'Select a Nostr account in your shell to see Following.',
    ),
  );
  for (const id of ['#compose', '#bookmarks'])
    document.querySelector<HTMLButtonElement>(id)!.disabled = !key;
  document.querySelector('#timeline h1')!.textContent = key ? 'Following' : 'Public notes';
  document.querySelector('#timeline')!.setAttribute('aria-label', key ? 'Following' : 'Public notes');
  const session = new Session(key);
  current = session;
  try {
    const startup = session.start(thread);
    if (pendingNote) {
      void session.open({page: 'thread', id: pendingNote});
      pendingNote = undefined;
    }
    await startup;
  } catch {
    if (rev === epoch)
      stream.replaceChildren(
        state(
          'Your reading session could not be loaded.',
          btn('Retry', () => void change(key, true)),
        ),
      );
  }
}
document.querySelector('#bookmarks')!.append(glyph('bookmark'));
document
  .querySelector('#bookmarks')!
  .addEventListener('click', () => void current?.open({ page: 'bookmarks' }));
document
  .querySelector('#compose')!
  .addEventListener('click', () => void current?.open({ page: 'compose' }));
document
  .querySelector('#back')!
  .addEventListener('click', () => current?.closeDetail());
if (runtimeHasDomain('theme')) {
  void themeGet()
    .then(apply)
    .catch(() => {});
  themeOnChanged(apply);
}
async function boot() {
  try {
    let changed = false;
    identity.onChanged((key) => {
      changed = true;
      if (key !== activeKey) pendingNote = undefined;
      void change(key);
    });
    const key = await identity.getPublicKey();
    if (!changed) await change(key);
  } catch {
    if (!activeKey && runtimeHasDomain('outbox')) { await change('', true); return; }
    stream.replaceChildren(
      state(
        'Open Notes in a shell with identity, storage and Outbox access.',
        btn('Retry', () => void boot()),
      ),
    );
  }
}
if (runtimeHasDomain('intent')) {
  try {
    intent.onDelivery(({ convention, payload }) => {
      if (convention !== 'napplet:note/open' || !payload || typeof payload !== 'object' || !('target' in payload)) return;
      const { target } = payload;
      if (!target || typeof target !== 'object' || !('type' in target) || target.type !== 'event') return;
      if (!('id' in target) || typeof target.id !== 'string' || !hexKey(target.id)) return;
      if (!current) pendingNote = target.id;
      else if (current.selectedThread()?.id !== target.id) void current.open({page: 'thread', id: target.id});
    });
  } catch {
    // A runtime without modern delivery can still open Notes normally.
  }
}
void boot();
