import { cover } from './art.ts';
// Views escape dynamic text where it enters a template. Enforce the much
// smaller set of elements we actually render before attaching a detached tree.
const allowed = new Set(
  'header div span button img p strong b small h1 h2 em br form label input select option details summary canvas svg path circle'.split(
    ' ',
  ),
);
export function mountView(root: HTMLElement, markup: string) {
  const body = new DOMParser().parseFromString(markup, 'text/html').body;
  for (const el of body.querySelectorAll('*')) {
    if (!allowed.has(el.localName)) throw Error('Unexpected view element');
    for (const attr of el.getAttributeNames()) {
      if (/^on|href|action$|srcdoc|srcset/i.test(attr)) throw Error('Unexpected view attribute');
      if (attr === 'src' && !el.getAttribute(attr)?.startsWith('data:image/png;base64,'))
        throw Error('Expected bundled artwork');
    }
  }
  const banner = body.querySelector<HTMLImageElement>('img[data-cover]');
  if (banner) banner.src = cover;
  root.replaceChildren(...body.childNodes);
}
