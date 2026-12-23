import type { Session } from './session.js';
import type { NostrEvent } from '@napplet/sdk';
import { button, el, box, h, hint, message, row, problem } from './ui.js';
import { difference, short, tag, unique } from './model.js';
export function confirmChanges(
  s: Session,
  initial: string[],
  remove = false,
  source?: NostrEvent,
  verb = remove ? 'unfollow' : 'follow',
) {
  let keys = unique(initial);
  let uncertain:
    | { prior?: NostrEvent; batch: string[]; expected: string[]; receipt?: string }
    | undefined;
  const original = keys.length;
  const done: string[] = [];
  let batchSize = 16;

  function preserved(before: NostrEvent | undefined, group: string[]) {
    if (!before) return true;
    const changed = new Set(group);
    const retained = (e: NostrEvent) =>
      e.tags.filter(([t, k]) => t !== 'p' || !k || !changed.has(k));
    if (
      s.basis &&
      before.content === s.basis.content &&
      JSON.stringify(retained(before)) === JSON.stringify(retained(s.basis))
    )
      return true;
    s.back();
    message('Other follow-list details changed. Check your list before continuing.');
    return false;
  }
  const finish = () => {
    s.back();
    message('Following updated.');
  };
  async function current() {
    if (!s.canEdit) throw problem('Follow changes unavailable.');
    if (source) {
      const fresh = await s.api.current(source.kind, source.pubkey, tag(source, 'd'));
      if (fresh.id !== source.id) {
        s.updatedPack(fresh);
        message('Pack updated. Review the new members.');
        return false;
      }
    }
    const before = await s.api.basis();
    if (before?.id !== s.basis?.id) {
      await s.refresh();
      s.api.check();
      s.back();
      message('Following changed. Review your choices again.');
      return false;
    }

    return true;
  }
  async function reconcile() {
    if (uncertain) {
      await s.refresh();
      if (!s.ready) throw problem('Still waiting for a complete follow list.');
      s.api.check();
      if (
        uncertain.batch.some((k) => s.followed.has(k) === remove) ||
        (uncertain.receipt && uncertain.receipt !== s.basis?.id)
      )
        throw problem('Delivery is still uncertain. Check later before retrying.');
      if (
        uncertain.expected.length !== s.followed.size ||
        uncertain.expected.some((k) => !s.followed.has(k))
      ) {
        s.back();
        message('Other changes detected. Review Following again.');
        return;
      }
      if (!preserved(uncertain.prior, uncertain.batch)) return;
      done.push(...uncertain.batch);
      keys = keys.slice(uncertain.batch.length);
      uncertain = undefined;
      if (keys.length) {
        s.paint();
        message('Batch confirmed. Review the remaining changes.');
        return;
      }
      finish();
      return;
    }
  }
  async function submit() {
    if (uncertain) return reconcile();
    while (keys.length) {
      if (!(await current())) return;
      const group = keys.slice(0, batchSize);
      if (group.some((k) => s.followed.has(k) !== remove))
        throw problem('Your list changed. Review it again.');
      message('Checking ' + group.length + ' of ' + keys.length + ' remaining…');
      const result = await s.api.change(group, remove);
      if (!s.active) return;
      if (!result.ok && result.error === 'invalid-pubkey' && group.length > 16) {
        batchSize = 16;
        s.paint();
        message('Request refused. Try batches of 16.');
        return;
      }
      if (
        !result.ok &&
        [
          'user-denied',
          'follow-list-too-large',
          'unsupported',
          'not-signed-in',
          'follow-list-changed',
        ].includes(result.error || '')
      ) {
        s.paint();
        message(
          result.error === 'user-denied'
            ? 'Request cancelled. Your remaining choices are here.'
            : result.error === 'follow-list-too-large'
              ? 'This shell cannot publish a list this large.'
              : 'Could not make that change. Check your account and try again.',
        );
        return;
      }
      const before = s.basis;
      const prior = s.all;
      const expected = remove ? difference(prior, group) : [...prior, ...group];
      await s.refresh();
      if (!s.active) return;
      if (
        !s.ready ||
        ('eventId' in result && result.eventId && s.basis?.id !== result.eventId) ||
        group.some((k) => s.followed.has(k) === remove)
      ) {
        uncertain = {
          prior: before,
          batch: group,
          expected,
          receipt: 'eventId' in result ? result.eventId : undefined,
        };
        s.paint();
        message('Delivery uncertain. Check before requesting another change.');
        return;
      }

      if (!preserved(before, group)) return;
      done.push(...group);
      keys = keys.slice(group.length);
      if (expected.length !== s.followed.size || expected.some((k) => !s.followed.has(k))) {
        s.back();
        message('Other changes detected. Review Following again.');
        return;
      }
    }
    finish();
  }
  const render = async (v: HTMLElement) => {
    await s.api.profiles([s.me, ...keys.slice(0, 32)]);
    if (!v.isConnected) return;
    v.append(
      h(
        verb[0]!.toUpperCase() +
          verb.slice(1) +
          ' ' +
          keys.length +
          (keys.length === 1
            ? verb === 'restore'
              ? ' follow'
              : ' person'
            : verb === 'restore'
              ? ' follows'
              : ' people') +
          '?',
      ),
      hint('As ' + s.api.name(s.me) + ' · ' + short(s.me)),
      s.list(keys, (k) => el('small', 'key', short(k))),
      el(
        'p',
        '',
        remove
          ? 'This publicly removes only the selected follows.'
          : verb === 'restore'
            ? 'These follows will be public. People restores keys only. Old relay hints and petnames are not saved.'
            : 'These follows will be public. Everyone else stays on your list.',
      ),
    );
    if (done.length)
      v.append(
        row(done.length + ' of ' + original + ' changes observed', () =>
          s.go('Completed', (w) => w.append(h('Completed'), s.list(done))),
        ),
      );
    if (keys.length > 16 && !uncertain) {
      const all = el('input');
      all.type = 'checkbox';
      all.checked = batchSize > 16;
      all.onchange = () => {
        batchSize = all.checked ? keys.length : 16;
      };
      const label = el('label', '', 'Ask for one approval instead of batches of 16');
      label.prepend(all);
      v.append(label);
    }
    const act = button(
      uncertain ? 'Check again' : 'Continue to approval',
      () =>
        s.lock(async () => {
          await submit();
        }),
      'primary',
    );

    v.append(
      box(
        'sticky',
        act,
        button('Cancel', () => s.back(), 'wide'),
      ),
    );
  };
  s.go('Review', render);
}
