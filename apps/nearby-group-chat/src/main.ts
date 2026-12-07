import './styles.css';
import { runtimeHasDomain } from './domain-availability.js';
import { Chat } from './chat.ts';
import { injected, keyPattern, type Host } from './host.ts';
import { View } from './view.ts';
import type { Theme } from '@napplet/sdk';

const app = document.querySelector<HTMLElement>('#app')!;
const services = injected();
let chat: Chat | undefined,
  view: View | undefined,
  generation = 0;
const close: Array<() => void> = [];
function state(text: string, retry?: () => void) {
  app.classList.remove('inside');
  const box = document.createElement('section');
  box.className = 'system-state';
  const msg = document.createElement('p');
  msg.textContent = text;
  box.append(msg);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action';
    button.textContent = 'Try again';
    button.onclick = retry;
    box.append(button);
  }
  app.replaceChildren(box);
}
function paint(theme: Theme) {
  const color = theme?.colors?.background;
  if (!color || !/^#[a-f0-9]{6}$/i.test(color)) return;
  const parts = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  document.documentElement.dataset.theme =
    parts[0]! * 0.2126 + parts[1]! * 0.7152 + parts[2]! * 0.0722 > 140 ? 'light' : 'dark';
}
async function load(key: string) {
  const id = ++generation;
  chat?.close();
  view?.close();
  chat = undefined;
  view = undefined;
  if (!keyPattern.test(key)) {
    state('Choose an identity in your shell to open your rooms.');
    return;
  }
  const model = new Chat(services as Host, key, () => view?.render());
  chat = model;
  view = new View(app, model);
  view.render();
  try {
    await model.start();
  } catch {
    if (id === generation) {
      model.close();
      view?.close();
      state(
        'Could not open your saved chat. Check storage and Nearby access.',
        () => void current(),
      );
    }
  }
}
async function current() {
  const version = generation;
  try {
    const key = await services!.identity!.getPublicKey();
    if (version === generation) await load(key);
  } catch {
    if (version === generation) state('Could not read your active identity.', () => void current());
  }
}
function start() {
  if (!services?.neighbor || !services?.outbox || !services?.identity || !services?.storage) {
    state('Open Room Chat in a shell with Nearby, Outbox, Identity and Storage access.');
    return;
  }
  if (runtimeHasDomain('theme') && services.theme) {
    let revision = 0;
    const sub = services.theme.onChanged?.((theme) => {
      revision++;
      paint(theme);
    });
    if (sub) close.push(() => sub.close());
    void services.theme
      .get()
      .then((theme) => {
        if (!revision) paint(theme);
      })
      .catch(() => {});
  }
  const account = services.identity.onChanged?.((key) => void load(key));
  if (account) close.push(() => account.close());
  void current();
}
function resumed() {
  if (document.visibilityState === 'visible') void chat?.refresh();
}
document.addEventListener('visibilitychange', resumed);
window.addEventListener(
  'pagehide',
  () => {
    generation++;
    chat?.close();
    view?.close();
    for (const stop of close) stop();
    document.removeEventListener('visibilitychange', resumed);
  },
  { once: true },
);
start();
