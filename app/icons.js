// Simple line icons. Each is one path on a 24 by 24 grid.
const ring = (x, y, r) => `M${x + r} ${y}a${r} ${r} 0 1 1-${2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0`;
const PATHS = {
  add: 'M12 4v16M4 12h16', folder: 'M2 5h7l2 3h11v12H2zM3 11h18', settings: 'M3 6h5M14 6h7M3 17h10M19 17h2' + ring(11, 6, 3) + ring(16, 17, 3), close: 'M5 5l14 14M19 5L5 19', menu: 'M4 6h16M4 12h16M4 18h16',
  library: 'M4 4v16M9 4v16M13 5l4-1 4 15-4 1z', full: 'M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6', unfull: 'M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6',
  prev: 'M15 4l-8 8 8 8', next: 'M9 4l8 8-8 8', search: ring(10, 10, 7) + 'M15 15l6 6', contents: 'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11',
  marks: 'M4 20h16M7 15l-1-3 9-9 5 5-9 9zM12 6l5 5', notebook: 'M6 3h13v18H6zM3.500 7.500H8M3.500 12H8M3.500 16.500H8M12 8h4M12 12h4', text: 'M2.500 19L8 5l5.500 14M4.500 14.500h7M21 19v-7M21 15.500a2.800 3.500 0 1 1-5.600 0a2.800 3.500 0 1 1 5.600 0',
  paragraph: 'M4 4h16M4 20h16M4 9.500h16M4 14.500h10', page: 'M5 3h9l5 5v13H5zM14 3v5h5M8.500 12.500h7M8.500 16.500h7', both: 'M3 4h18v16H3zM12 4v16M6 9h3M6 13h3M15 9h3M15 13h3',
  refs: 'M7 4H4v16h3M17 4h3v16h-3M10 9l2.500-1.500V17', note: 'M4 5h16M4 9h16M4 13h6M4 19h.1M8 19h9', bar: 'M3 9h18v6H3zM6 12h6', pen: 'M4 20l1.200-5L16 4.200 19.800 8 9 18.800zM13.500 6.700l3.800 3.800', eraser: 'M9 20H20M4 14l9-10 7 6-9 10H8zM8.500 9l7 6',
  copy: 'M9 9h11v12H9zM5 15H4V3h11v2', undo: 'M9 5L4 10l5 5M4 10h10a5.500 5.500 0 0 1 0 11h-3', move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  reset: 'M4 4v6h6M4 10C6-1 21 2 21 12S7 24 4 15', save: 'M12 3v12M6 10l6 6 6-6M3 17v4h18v-4',
  zoomin: 'M17 10.5a6.500 6.500 0 1 1-13 0a6.500 6.500 0 1 1 13 0M15.500 15.500L21 21M10.500 7.700v5.600M7.700 10.500h5.600', zoomout: 'M17 10.5a6.500 6.500 0 1 1-13 0a6.500 6.500 0 1 1 13 0M15.500 15.500L21 21M7.700 10.500h5.600',
  chart: 'M4 4v16h17M9 15v-5M14 15V5M19 15V8', user: ring(12, 7, 4) + 'M4 21C4 11 20 11 20 21',
  info: ring(12, 12, 9) + 'M12 12v4M12 8h.1', sort: 'M6 4v16M2 16l4 4 4-4M12 5h10M12 10h7M12 15h4',
  bookmark: 'M6 3h12v18l-6-5-6 5z',
  go: 'M3 12h17M13 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  colours: ring(12, 12, 9) + 'M12 3v18M15 6v12M18 8v8',
  type: 'M3 4h18M3 4v4M21 4v4M12 4v16M8 20h8',
  goal: ring(12, 12, 9) + ring(12, 12, 5) + ring(12, 12, 1),
  clock: ring(12, 12, 9) + 'M12 7v5l4 2',
  lock: 'M5 10h14v11H5zM8 10V7c0-6 8-6 8 0v3M12 14v3',
  check: 'M4 12l6 6L20 6',
  book: 'M2 4c4-1 8 1 10 3 2-2 6-4 10-3v15c-4-1-8 0-10 2-2-2-6-3-10-2zM12 7v14',
  pencil: 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
};
export function icon(name) {
  const t = document.createElement('template'); t.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`; return t.content.firstChild;
}
// The bookmark designs that stamps unlock.
const stars = [[11, 16], [39, 57], [29, 10], [13, 62], [43, 10]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#ffe8b4"/>`).join('');
const MARKS = {
  alpine: ['#1c493f', '#bbdacd', '<circle cx="34" cy="20" r="8" fill="#ffdf80"/><path d="M2 52l16-26 8 14 6-7 18 21v27L26 68 2 81z" fill="#1c493f"/><path d="M13 38l5-9 5 10-5-3z" fill="#fff" stroke="#fff"/><path d="M2 57l11-6 11 5 15-8 11 6M8 64l16-4 10 2 10-4" fill="none" stroke="#fff"/>'],
  coast: ['#215676', '#b9deee', '<circle cx="20" cy="27" r="11" fill="#f9cd70"/><path d="M2 40c16 5 32-8 48-2v43L26 68 2 81z" fill="#215676"/><path d="M6 48c16 5 28-8 40-2M6 56c16 6 28-8 40-2M6 64c16 6 28-8 40-2" fill="none" stroke="#fff" stroke-width="2"/>'],
  dusk: ['#713f5c', '#fad0bc', '<circle cx="27" cy="30" r="16" fill="#ffedb0"/><path d="M2 43c16-6 24 9 48-5v43L26 68 2 81z" fill="#713f5c"/><path d="M2 57c22-13 29 8 48-9M2 66c18-11 28 2 48-9" fill="none" stroke="#fff"/><path d="M9 17l5 3 5-4M27 9l5 3 5-4" fill="none"/>'],
  orbit: ['#272a49', '#414363', `<circle cx="26" cy="37" r="14" fill="#ffe8b4"/><path d="M19 30C4 37-9 63 26 43 62 22 51 18 37 23" fill="none" stroke="#fff" stroke-width="2"/>${stars}`],
};
export function design(name) {
  const [line, sky, art] = MARKS[name], t = document.createElement('template');
  t.innerHTML = `<svg class="design" viewBox="0 0 52 84" aria-hidden="true" stroke="${line}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M1 1h50v82L26 70 1 83z" fill="${sky}"/>${art}</svg>`; return t.content.firstChild;
}
