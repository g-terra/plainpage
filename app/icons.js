// Simple line icons, drawn for this app. Each is one path on a 24 by 24 grid.
const gear = (() => {
  const p = (r, deg) => [12 + r * Math.cos(deg * Math.PI / 180), 12 + r * Math.sin(deg * Math.PI / 180)].map(n => n.toFixed(1)).join(' ');
  let d = ''; for (let i = 0; i < 8; i++) { const a = i * 45; d += `${i ? 'L' : 'M'}${p(7.2, a - 14)}L${p(10, a - 9)}L${p(10, a + 9)}L${p(7.2, a + 14)}`; }
  return d + 'zM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0';
})();
const PATHS = {
  add: 'M12 4v16M4 12h16', folder: 'M3 6h6l2 3h10v10H3zM12 11.5v5M9.5 14h5', settings: gear, close: 'M5 5l14 14M19 5L5 19', menu: 'M4 6h16M4 12h16M4 18h16',
  library: 'M4 4h4v16H4zM8 4h4v16H8zM13.5 5l3.7-1 4 15.3-3.8 1z', full: 'M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6', unfull: 'M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6',
  prev: 'M15 4l-8 8 8 8', next: 'M9 4l8 8-8 8', search: 'M17 10.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0M15.5 15.5L21 21', contents: 'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11',
  marks: 'M4 20h16M7 15l-1-3 9-9 5 5-9 9zM12 6l5 5', notebook: 'M6 3h13v18H6zM3.500 7.500H8M3.500 12H8M3.500 16.500H8M12 8h4M12 12h4', text: 'M2.500 19L8 5l5.500 14M4.500 14.500h7M21 19v-7M21 15.500a2.800 3.500 0 1 1-5.600 0a2.800 3.500 0 1 1 5.600 0',
  star: 'M12 3l2.700 5.800 6.300.8-4.600 4.400 1.200 6.300-5.600-3.100-5.600 3.100 1.200-6.300L3 9.600l6.300-.8z', flame: 'M12 21c-4 0-6.500-2.600-6.500-6.200C5.500 10.500 10 8.500 10.500 3c4.500 2.500 8 6.800 8 11.500 0 4-2.500 6.500-6.500 6.500zM12 21c-1.700 0-2.700-1.300-2.700-2.900 0-1.900 1.600-2.700 2.200-4.600 2 1.200 3.200 2.800 3.200 4.600 0 1.700-1 2.900-2.700 2.900z',
  paragraph: 'M4 4h16M4 20h16M4 9.500h16M4 14.500h10', page: 'M5 3h9l5 5v13H5zM14 3v5h5M8.500 12.500h7M8.500 16.500h7', both: 'M3 4h18v16H3zM12 4v16M6 9h3M6 13h3M15 9h3M15 13h3',
  refs: 'M7 4H4v16h3M17 4h3v16h-3M10 9l2.500-1.500V17', note: 'M4 5h16M4 9h16M4 13h6M4 19h.1M8 19h9', bar: 'M3 9h18v6H3zM6 12h6', pen: 'M4 20l1.200-5L16 4.200 19.800 8 9 18.800zM13.500 6.700l3.800 3.800', eraser: 'M9 20H20M4 14l9-10 7 6-9 10H8zM8.500 9l7 6',
  undo: 'M9 5L4 10l5 5M4 10h10a5.500 5.500 0 0 1 0 11h-3', move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10.500v6.500M14 10.500v6.500',
  reset: 'M4 4v6h6M4.500 10A8 8 0 1 1 4 14', save: 'M12 3v12M7 10.500l5 5 5-5M4 20h16', bring: 'M12 16V4M7 8.500l5-5 5 5M4 20h16', backup: 'M4 8h16v12H4zM3 4h18v4H3zM12 11v6M9.500 14.500L12 17l2.500-2.500', update: 'M20 4v6h-6M4 20v-6h6M19.500 10A8 8 0 0 0 5 8M4.500 14A8 8 0 0 0 19 16',
  zoomin: 'M17 10.5a6.500 6.500 0 1 1-13 0a6.500 6.500 0 1 1 13 0M15.500 15.500L21 21M10.500 7.700v5.600M7.700 10.500h5.600', zoomout: 'M17 10.5a6.500 6.500 0 1 1-13 0a6.500 6.500 0 1 1 13 0M15.500 15.500L21 21M7.700 10.500h5.600',
  chart: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4z', user: 'M16 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7',
  info: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11v6M12 7.500h.1', sort: 'M4 6h10M4 12h7M4 18h4M18 5v14M14.500 15.500L18 19l3.500-3.500',
};
export function icon(name) {
  const t = document.createElement('template'); t.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`; return t.content.firstChild;
}
