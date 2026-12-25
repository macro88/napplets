import sheet from '../design/armies.png?inline';
const artwork = document.createElement('style');
artwork.textContent =
  '.figure{background-image:url("' + sheet + '");background-size:600% 200%;background-repeat:no-repeat}';
document.head.append(artwork);
export { default as cover } from '../design/duel.png?inline';
export const icon = (name: string, size = 22) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  (
    {
      wifi: 'M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M12 10a2 2 0 1 0 .1 0',
      people:
        'M6 20v-1a5 5 0 0 1 10 0v1H6zM7.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M18 5q4 3 0 6M19 14q3 1 3 6h-3',
      cpu: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3M9 19v3m6-3v3',
      cup: 'M6 3h12v4q0 8-6 8T6 7zM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v5M8 21h8',
      clock: 'M12 2a10 10 0 1 0 .01 0M12 6v6l4 2',
      right: 'M9 6l6 6-6 6',
      left: 'M15 6l-6 6 6 6',
      down: 'M6 9l6 6 6-6',
      dots: 'M5 11a1 1 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0M19 11a1 1 0 1 0 .01 0',
      pause: 'M8 5v14m8-14v14',
      chat: 'M4 4h16q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 1-2zM8 10h9m-9 4h6',
      check: 'M4 12l5 5L20 6',
      cross: 'M6 6l12 12M18 6L6 18',
      swap: 'M3 8h18l-4-4M21 16H3l4 4',
      flip: 'M3 10a9 9 0 0 1 15-5l3 3m0-5v5h-5M21 14a9 9 0 0 1-15 5l-3-3m0 5v-5h5',
      phone: 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2M11 19h2',
      lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M8 10V6a4 4 0 0 1 8 0v4M12 14v3',
      flag: 'M5 22V3q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
      play: 'M6 3l14 9-14 9z',
      send: 'M5 12l7-7 7 7m-7-7v15',
      list: 'M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1',
      board: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18m6-18v18',
      star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
      dial: 'M4 7h4m4 0h8M4 17h8m4 0h4M8 5h4v4H8zM12 15h4v4h-4z',
    } as Record<string, string>
  )[name] +
  '"/></svg>';
const pieces: Record<string, string> = {
  P: 'M16 40V37Q21 33 21 24C13 19 16 8 24 8S35 19 27 24Q27 33 32 37V40Z M19 25h10',
  N: 'M9 41Q10 33 18 27L24 21L13 26L7 22L16 10L19 4L23 8C37 10 40 24 38 41Z M20 15l-2 1M26 12Q35 20 32 32',
  R: 'M11 40l4-7V18l-5-4V6h7v5h4V6h6v5h4V6h7v8l-5 4v15l4 7Z M15 19h18M14 33h20',
  B: 'M12 40q4-6 6-12Q6 21 22 8Q20 3 24 3Q28 3 26 8Q42 21 30 28Q32 34 36 40ZM29 12l-6 9M16 28H32M17 32h14',
  K: 'M24 3v11M19 7h10M14 40l2-12C0 11 16 10 24 16C32 10 48 11 32 28L34 40ZM24 16v10M15 28q9-3 18 0M15 32q9-3 18 0',
  Q: 'M14 40L15 30L6 13L17 22L15 9L23 22L24 6L27 22L34 9L32 22L42 13L33 30L34 40ZM14 29q10-3 20 0M15 33q9-3 18 0',
};
export function man(s: string, battle = false, w = 42) {
  let white = s === s.toUpperCase(),
    u = s.toUpperCase(),
    i = 'KQRBNP'.indexOf(u),
    big = u === 'P' ? 0.81 : 0.99;
  if (battle)
    return (
      '<div class="figure" style="width:' +
      (w === 0 ? big * 100 + '%' : w * big + 'px') +
      ';height:' +
      (w === 0 ? big * 100 + '%' : w * big + 'px') +
      ';background-position:' +
      i * 20 +
      '% ' +
      (white ? 0 : 100) +
      '%;filter:drop-shadow(0 1px 1px #0006)"></div>'
    );
  let fill = white ? '#fff7e3' : '#27292a',
    edge = white ? '#292522' : '#101416',
    accent = white ? edge : '#c3b39a',
    d = pieces[u]!.split('M');
  return (
    '<svg style="filter:drop-shadow(0px 1px 0px #fff5)" width="' +
    (w || '92%') +
    '" height="' +
    (w || '92%') +
    '" viewBox="0 0 48 48" fill="' +
    fill +
    '" stroke="' +
    edge +
    '" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="' +
    pieces[u]! +
    '"/><path stroke="' +
    accent +
    '" fill="none" stroke-width="1.7" d="' +
    (u === 'K'
      ? 'M24 16v10M15 28q9-3 18 0M15 32q9-3 18 0'
      : u === 'Q'
        ? 'M14 29q10-3 20 0M15 33q9-3 18 0'
        : 'M' + d.slice(2).join('M')) +
    '"/><path d="' +
    (u === 'P' ? 'M15 37h18l2 5H13Z' : 'M11 37H37L40 42H8Z') +
    '"/>' +
    (u === 'Q'
      ? [
          [6, 13],
          [15, 9],
          [24, 6],
          [34, 9],
          [42, 13],
        ]
          .map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="2.2"/>')
          .join('')
      : '') +
    '</svg>'
  );
}

export function portrait(piece: string, w = 46) {
  return (
    '<div class="face" style="width:' + w + 'px;height:' + w + 'px">' + man(piece, true, w - 2) + '</div>'
  );
}
const palette = {
  'light-square': '#eed9b9',
  'dark-square': '#a27a58',
  'light-edge': '#fff7e8',
  'dark-edge': '#54341e',
  amber: '#eeb15b',
  check: '#a32e20',
};
for (const [k, v] of Object.entries(palette)) document.documentElement.style.setProperty('--' + k, v);
