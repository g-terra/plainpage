import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync } from 'node:fs';
import { convert } from '../app/convert.js'; import { pagesOf } from '../tools/dump.mjs';

const bare = s => s.replace(/[\s\u00ad‐-]/g, '');
const tally = s => { const m = new Map(); for (const c of bare(s)) m.set(c, (m.get(c) || 0) + 1); return m; };
// Every character in the PDF must end up in the text, inside a picture, or on the removed list.
function lost(pages, d) {
  const a = tally(pages.flatMap(p => p.items.map(i => i.str)).join(''));
  const b = tally(d.blocks.filter(b => !b.made).map(b => b.text + (b.inside || '')).join('') + d.stats.removed.map(r => r.text).join(''));
  const out = {}; for (const [c, n] of a) if ((b.get(c) || 0) !== n) out[c] = (b.get(c) || 0) - n; return out;
}
const sample = await pagesOf('app/sample.pdf'), d = convert(sample);
const find = t => d.blocks.find(b => b.text.includes(t));

test('sample: nothing is lost or duplicated', () => assert.deepEqual(lost(sample, d), {}));
test('sample: title, sections and order', () => {
  assert.match(d.title, /^Reading Long Articles .* It Does Not$/);
  assert.deepEqual(d.sections.map(s => s.title), ['Start', '1 Introduction', '2 What the Page Demands', '3 Rebuilding the Page', '4 Working with the Text', '5 Limits', '6 Conclusion', 'References']);
});
test('sample: author line stays under the title', () => assert.equal(d.blocks[1].text, 'Sample article written to test the Plainpage converter'));
test('sample: hyphens mended, real hyphens kept', () => {
  assert.ok(find('Two narrow columns, small type')); assert.ok(find('backlit display')); assert.ok(find('Extra-large letter spacing improved'));
  assert.ok(!d.blocks.some(b => /\p{L}- \p{Ll}/u.test(b.text)));
});
test('sample: figure, table and equation become pictures', () => {
  assert.deepEqual(d.blocks.filter(b => b.crop).map(b => b.type), ['math', 'figure', 'table']);
  assert.match(d.blocks.find(b => b.type === 'table').inside, /Citations Folded/);
  assert.equal(find('Equations Picture'), undefined);
});
test('sample: page header removed, footnote collected', () => {
  assert.ok(d.stats.removed.some(r => /PLAINPAGE/.test(r.text))); assert.match(d.blocks.find(b => b.type === 'note').text, /will use them\.$/);
});
test('sample: citations point to the right reference', () => {
  const b = find('Folding a citation'); assert.match(d.refs.find(r => r.id === b.cites[0].ids[1]).text, /Marinus/); assert.equal(d.refs.length, 5);
});
test('sample: the footnote sits right after the paragraph that points to it', () => { const i = d.blocks.findIndex(b => b.type === 'note'); assert.match(d.blocks[i - 1].text, /remember them\.1$/); });
// Small hand-built page: raised citations, a power, a footnote with the same style, a wrapped caption and a late figure.
const page = () => { const items = []; let y = 90; const row = (parts, size = 10, gap = 13) => { let x = 72; for (const p of parts) { const [str, sup, o] = [].concat(p), z = sup ? 6 : size, w = str.length * z * 0.5; items.push({ str, x, y: y - (sup ? 4 : 0), w, size: z, ...o }); x += w; } y += gap; }; const full = 'words that fill this line of the page up to the right hand edge so it is prose ok';
  row(['Study of tutors'], 18, 40); row(['Learning improved with practice', ['1', 1], ' and with feedback', ['2,3', 1], ' in every group we saw.']); row([full]); row([full + '.'], 10, 26);
  row(['The room was 10', ['2', 1], ' metres wide', ['4', 1], ' as Fig. 1 shows in', ['1–3', 1], ' the usual way of it.']); row([full]); row([full + '.'], 10, 26);
  row(['Another paragraph stands between the mention and the figure, which is moved up.']); row([full + '.'], 10, 160);
  row(['Fig. 1. A caption that is long enough to need more than one line of text here'], 8, 13.6); row(['and so it continues.'], 8, 30);
  row([['4', 1], 'The width was measured twice.'], 8, 40); row([['References', 0, { bold: true }]], 12, 20); for (const n of [1, 2, 3, 4]) row([n + '. Author ' + n + '. A title of a study. Journal, 2020.'], 9); return { width: 595, height: 842, items: items.map(i => ({ bold: false, italic: false, mono: false, math: false, ...i })) }; };
test('raised numbers become citations, powers and footnotes do not', () => { const c = convert([page()]); const [a, b] = c.blocks.filter(x => x.cites); assert.deepEqual(a.cites.map(x => a.text.slice(x.s, x.e)), ['1', '2,3']); assert.deepEqual(b.cites.map(x => b.text.slice(x.s, x.e)), ['1–3']); assert.equal(b.cites[0].ids.length, 3); const n = c.blocks.find(x => x.type === 'note'); assert.match(n.text, /^4/); assert.equal(n.cites, undefined); });
test('a figure moves to its first mention and keeps its whole caption', () => { const c = convert([page()]), i = c.blocks.findIndex(b => b.type === 'figure'); assert.match(c.blocks[i].text, /continues\.$/); assert.ok(c.blocks.slice(0, i).some(b => /as Fig\. 1/.test(b.text))); assert.ok(c.blocks.slice(i).some(b => /Another paragraph/.test(b.text))); });
test('a page with no text is reported as scanned', () => assert.equal(convert([{ width: 600, height: 800, items: [] }]).scanned, true));
for (const [n, min] of [['rose94', 20], ['article', 10], ['bashref', 60]]) {
  const f = `/usr/share/doc/bash/${n}.pdf`;
  test(`${n}: real document keeps all its text`, { skip: !existsSync(f) }, async () => {
    const p = await pagesOf(f), c = convert(p); assert.deepEqual(lost(p, c), {}); assert.ok(c.blocks.filter(b => b.type === 'heading').length >= min);
  });
}

// Faults found in a real Scientific Reports article.
const sheet = rows => ({ width: 595, height: 842, items: rows.flatMap(([y, x, parts, size = 10, o = {}]) => { let at = x; return [].concat(parts).map(p => { const [str, sup, q] = [].concat(p), z = sup ? 6 : size, w = q?.w ?? str.length * z * 0.5; const i = { str, x: at, y: y - (sup ? 4 : 0), w, size: z, bold: false, italic: false, mono: false, math: false, ...o, ...q }; at += w; return i; }); }) });
const long = 'words that fill this line of the page up to the right hand edge so it is prose ok';
test('a web address stored letter by letter, with false spaces, is put back together', () => {
  const spell = t => [...t].map((c, i) => [i % 3 ? c : i ? ' ' + c : c, 0, { w: 5 }]);
  const c = convert([sheet([[100, 72, long], [113, 72, ['see the page at length here and there at ', ...spell('https://a.org/lo')]], [126, 72, [...spell('ng/x.html'), [' and more.', 0]]], [139, 72, long + '.']])]);
  assert.match(c.blocks.map(b => b.text).join(' '), /there at https:\/\/a\.org\/long\/x\.html and more\./);
});
test('"al." or "(ii)" opening a line in mid-sentence does not start a list', () => {
  const c = convert([sheet([[100, 72, long], [113, 72, long.slice(0, -5) + ' et al'.slice(0, 5)], [126, 72, 'al. (2023) saw this in the study and'.padEnd(82, ' x')], [139, 72, '(ii) managing it all well.']])]);
  assert.equal(c.blocks.filter(b => b.type === 'item').length, 0);
});
test('linked raised numbers are citations, unlinked ones are footnotes', () => {
  const L = { link: true }, body = [[100, 72, [long.slice(0, 40), ['1', 1, L], ' and then more words follow on']], [113, 72, [long.slice(0, 40), ['2', 1, L], [',', 1], ['1', 1], ' and then more words follow']], [126, 72, [long.slice(0, 40), ['1', 1, L], [',', 1], ['2', 1, L], ' to the end of it.']]];
  const c = convert([sheet([...body, [139, 72, long], [152, 72, long + '.'], [700, 72, [['1', 1], 'The footnote itself.'], 8]]), sheet([[90, 72, 'References', 12, { bold: true }], [110, 72, '1. Author A. A title. 2020.', 9], [123, 72, '2. Author B. A title. 2021.', 9]])]);
  const b = c.blocks.find(x => x.cites); assert.deepEqual(b.cites.map(x => b.text.slice(x.s, x.e)), ['1', '2', '1,2']); assert.equal(c.blocks[c.blocks.indexOf(b) + 1].type, 'note');
});
test('a picture wider than the text is not cut off', () => {
  const rows = [[100, 172, long], [113, 172, long + ' as Fig. 1 shows.'], [420, 172, 'Fig. 1. The chart.', 8], [450, 172, long], [463, 172, long + '.']];
  const fig = convert([{ ...sheet(rows), art: [{ x: 40, x2: 590, y: 140, y2: 400, image: true }] }]).blocks.find(b => b.type === 'figure');
  assert.ok(fig.crop.x <= 40 && fig.crop.x2 >= 590);
});
test('a picture at the very top of a page keeps its top edge', () => {
  const fig = convert([{ ...sheet([[420, 72, 'Fig. 1. The chart.', 8], [450, 72, long], [463, 72, long + '.']]), art: [{ x: 80, x2: 500, y: 40, y2: 400, image: true }] }]).blocks.find(b => b.type === 'figure');
  assert.ok(fig.crop.y <= 40);
});
test('a paragraph knows where each footnote belongs', () => { const i = d.blocks.findIndex(b => b.type === 'note'), b = d.blocks[i - 1]; assert.deepEqual(b.notes.map(n => [b.text.slice(n.s, n.e), n.key, n.id]), [['1', '1', i]]); assert.equal(b.notes[0].e, b.text.length); });
