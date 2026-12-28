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

// Faults found in ten open-access articles from different publishers. Each test is a small page with the same shape.
const L1 = 'words that fill one of the two columns up to its', col2 = (y, x, n = 8, end = '.') => Array.from({ length: n }, (_, i) => [y + i * 12, x, i === n - 1 ? L1.slice(0, -1) + end : L1]);
const two = (y, n) => [...col2(y, 50, n), ...col2(y, 310, n)], bodyOf = c => c.blocks.filter(b => b.type === 'para').map(b => b.text).join('\n'), kinds = c => c.blocks.filter(b => b.crop).map(b => b.type);
const B = { bold: true }, plain = sheet(two(100, 30));
test('"Table 1 Title" with a bold label and no full stop is a caption', () => {
  const c = convert([sheet([...col2(100, 50, 8), ...col2(100, 310, 30), [230, 50, [['Table 1', 0, B], ' The people who took part'], 9], [245, 50, 'Group', 8], [245, 180, 'Age', 8], [257, 50, 'Nurses', 8], [257, 180, '24', 8], ...col2(300, 50, 13)])]);
  assert.deepEqual(kinds(c), ['table']); assert.match(c.blocks.find(b => b.type === 'table').inside, /Nurses/); assert.doesNotMatch(bodyOf(c), /Nurses/);
});
test('a sentence that starts a line with "Fig. 1." or "Table 2" is not a caption', () => {
  const c = convert([sheet([[100, 50, L1], [112, 50, 'Fig. 1. On one hand we have a set of methods and'], [124, 50, L1], [136, 50, 'Table 2 shows the same thing for the other group.'], ...col2(160, 50, 20), ...col2(100, 310, 26)])]);
  assert.deepEqual(kinds(c), []); assert.match(bodyOf(c), /Fig\. 1\. On one hand/);
});
test('a wide figure is not cut to one column when the first line of its caption is short', () => {
  const cap = 'words of a caption in small print that runs on across both of the columns of the page and has a lot to say in all';
  const c = convert([{ ...sheet([[340, 50, 'Figure 1. The trial'], [352, 50, cap, 9], [364, 50, 'and the end of it.', 9], ...two(400, 25)].map(r => r[0] === 340 ? [...r, 9] : r)), art: [{ x: 60, x2: 540, y: 60, y2: 320, image: true }] }, plain]);
  const f = c.blocks.find(b => b.type === 'figure'); assert.ok(f.crop.x <= 60 && f.crop.x2 >= 540); assert.match(f.text, /across both.*the end of it\.$/); assert.doesNotMatch(bodyOf(c), /of a caption/);
});
test('a wide table under a short title is not cut to one column', () => {
  const rows = n => Array.from({ length: n }, (_, i) => [[90 + i * 10, 50, 'Name ' + i, 7], [90 + i * 10, 400, 'Value ' + i, 7]]).flat();
  const c = convert([{ ...sheet([[70, 50, 'Table 1. Names.', 9], ...rows(6), ...two(200, 30)]), art: [{ x: 50, x2: 550, y: 76, y2: 76 }] }, plain]), t = c.blocks.find(b => b.type === 'table');
  assert.match(t.inside, /Value 5/); assert.ok(t.crop.x2 > 430); assert.doesNotMatch(bodyOf(c), /Value/);
  const split = convert([{ ...sheet([[70, 50, 'Table 1. Names.', 9], ...rows(6), ...two(200, 30)]), art: [{ x: 50, x2: 290, y: 76, y2: 76 }, { x: 290, x2: 550, y: 76, y2: 76 }] }, plain]);
  assert.match(split.blocks.find(b => b.type === 'table').inside, /Value 5/); // its lines are drawn in pieces
});
test('two tables side by side stay two tables', () => {
  const rows = x => Array.from({ length: 5 }, (_, i) => [90 + i * 10, x, 'Cell ' + x + i, 7]);
  const c = convert([sheet([[70, 50, 'Table 1. Left.', 9], [70, 310, 'Table 2. Right.', 9], ...rows(50), ...rows(310), ...two(200, 30)]), plain]), t = c.blocks.filter(b => b.type === 'table');
  assert.equal(t.length, 2); assert.doesNotMatch(t[0].inside, /Cell 310/); assert.doesNotMatch(t[1].inside, /Cell 50/);
});
test('a wide table does not hide the two columns under it', () => {
  const wide = 'small print of a table that goes on over the whole width of the page from one side right to the other and fills it';
  const c = convert([plain, plain, { ...sheet([[70, 50, 'Table 1. Notation.', 8], ...Array.from({ length: 30 }, (_, i) => [84 + i * 9, 50, wide, 8.5]), ...col2(400, 50, 10), ...col2(400, 310, 10).map(r => [r[0], r[1], r[2].replace('words', 'terms')])]), art: [{ x: 50, x2: 550, y: 73, y2: 73 }] }]);
  const t = c.blocks.find(b => b.text.includes('terms')).text; assert.ok(t.lastIndexOf('words') < t.indexOf('terms')); assert.equal(c.stats.twoColumn, 3); assert.equal(c.blocks.find(b => b.type === 'table').text, 'Table 1. Notation.');
});
test('"Table 2" at the top of several pages is not taken for a running header', () => {
  const p = n => sheet([[60, 72, [['Table ' + n, 0, B]], 8], [70, 72, 'What the table shows', 8], [84, 72, 'Cell ' + n, 7], [84, 300, 'Cell', 7], [94, 72, 'More', 7], [94, 300, 'Cell', 7], ...Array.from({ length: 20 }, (_, i) => [150 + i * 13, 72, long])]);
  const c = convert([p(1), p(2), p(3)]); assert.deepEqual(kinds(c), ['table', 'table', 'table']); assert.deepEqual(c.blocks.filter(b => b.type === 'table').map(b => b.text.slice(0, 7)), ['Table 1', 'Table 2', 'Table 3']);
});
test('a caption printed under its small label is read as one', () => {
  const c = convert([{ ...sheet([[230, 72, 'FIGURE 1', 5.5], [239, 72, 'How norms change over the course of the game.', 7], ...Array.from({ length: 20 }, (_, i) => [280 + i * 13, 72, long])]), art: [{ x: 80, x2: 500, y: 60, y2: 215, image: true }] }]);
  assert.match(c.blocks.find(b => b.type === 'figure').text, /^FIGURE 1 How norms/); assert.doesNotMatch(bodyOf(c), /How norms/);
});
test('a figure alone on a page is joined with its caption on the next page', () => {
  const text = Array.from({ length: 40 }, (_, i) => [80 + i * 13, 72, long]);
  const c = convert([sheet(text), { ...sheet([[780, 380, '(caption on next page)', 8]]), art: [{ x: 100, x2: 480, y: 60, y2: 700, image: true }] }, sheet([...text, [640, 72, 'FIGURE 2. The gas each diet gives off.', 8]])]), f = c.blocks.find(b => b.type === 'figure');
  assert.equal(f.crop.page, 2); assert.match(f.text, /each diet/); assert.doesNotMatch(bodyOf(c), /caption on next/);
});
test('a table straight above a figure does not swallow it', () => {
  const c = convert([{ ...sheet([[80, 72, 'TABLE 1 The model.', 7], [100, 72, 'Norm', 7], [100, 300, '0.35', 7], [112, 72, 'Rule', 7], [112, 300, '0.12', 7], [420, 72, 'FIGURE 5', 7], [429, 72, 'What came after.', 7], ...Array.from({ length: 20 }, (_, i) => [480 + i * 13, 72, long])]), art: [{ x: 80, x2: 500, y: 150, y2: 400, image: true }] }]);
  const [t, f] = ['table', 'figure'].map(k => c.blocks.find(b => b.type === k)); assert.ok(t.crop.y2 < 150); assert.ok(f.crop.y > t.crop.y2 - 10 && f.crop.y <= 150 && f.crop.y2 >= 400);
});
test('the last short line of a paragraph is not taken into the figure under it', () => {
  const c = convert([{ ...sheet([[100, 72, long], [113, 72, long], [126, 72, 'see the figure.'], [420, 72, 'Fig. 1. The chart.', 8], [450, 72, long], [463, 72, long + '.']]), art: [{ x: 80, x2: 500, y: 140, y2: 400, image: true }] }]);
  assert.match(bodyOf(c), /prose ok see the figure\./); assert.ok(c.blocks.find(b => b.type === 'figure').crop.y > 126);
});
test('the reference list is found when it follows the authors\' addresses in small print', () => {
  const c = convert([sheet([...Array.from({ length: 30 }, (_, i) => [80 + i * 12, 72, i === 4 ? 'as was shown before [1, 2] ' + long.slice(27) : long]), [500, 72, [['1', 1], 'Clinic of Rehabilitation, Trondheim'], 7.5], [512, 72, 'Received: 2 July 2024', 7.5], [540, 72, [['References', 0, B]], 7.5], [552, 72, '1. Author A. A title. 2020.', 7.5], [562, 72, '2. Author B. A title. 2021.', 7.5]])]);
  assert.equal(c.refs.length, 2); assert.equal(c.blocks.find(b => b.cites).cites[0].ids.length, 2);
});

// Real, very small PDF files, to test how the drawing commands are read.
const pdfOf = (content, { page = '', form } = {}) => {
  const obj = [`<</Type/Catalog/Pages 2 0 R>>`, `<</Type/Pages/Kids[3 0 R]/Count 1>>`, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]${page}/Contents 4 0 R/Resources<</Font<</F 5 0 R>>${form ? '/XObject<</X 6 0 R>>' : ''}>>>>`, `<</Length ${content.length}>>\nstream\n${content}\nendstream`, `<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>`];
  if (form) obj.push(`<</Type/XObject/Subtype/Form/BBox[${form.box}]/Resources<</Font<</F 5 0 R>>>>/Length ${form.content.length}>>\nstream\n${form.content}\nendstream`);
  let out = '%PDF-1.4\n'; const at = obj.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; }), xref = out.length;
  return new TextEncoder().encode(out + `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
};
const words = p => p.items.map(i => i.str).join('|');
test('text that the author cropped out of a figure is not read', async () => {
  const say = (x, y, t) => `BT /F 10 Tf ${x} ${y} Td (${t}) Tj ET\n`;
  const [form] = await pagesOf(pdfOf(say(50, 700, 'Real text') + 'q /X Do Q', { form: { box: '50 300 300 500', content: say(60, 400, 'Inside') + say(60, 600, 'Old draft') + 'BT /F 10 Tf 320 400 Td (Beside) Tj ( it) Tj ET' } }));
  assert.equal(words(form), 'Real text|Inside');
  const [path] = await pagesOf(pdfOf('q 50 300 250 200 re W n ' + say(60, 400, 'Inside') + say(60, 600, 'Old draft') + 'Q ' + say(60, 620, 'After')));
  assert.equal(words(path), 'Inside|After');
});
test('a page stored on its side and turned by the PDF keeps its text', async () => {
  const [p] = await pagesOf(pdfOf('BT /F 10 Tf 0 1 -1 0 100 200 Tm (Wide table) Tj ET', { page: '/Rotate 90' }));
  assert.equal(words(p), 'Wide table'); assert.equal(p.width, 800); assert.equal(p.turn, undefined);
});
test('a table printed sideways on an upright page becomes a picture, turned to be read', async () => {
  const up = (x, y, t) => `BT /F 10 Tf 0 1 -1 0 ${x} ${y} Tm (${t}) Tj ET\n`, rows = Array.from({ length: 12 }, (_, i) => up(130 + i * 14, 80, 'Row number ' + i) + up(130 + i * 14, 500, 'Value ' + i)).join('').replaceAll('/F 10', '/F 8');
  const [p] = await pagesOf(pdfOf('BT /F 9 Tf 50 780 Td (Page 5) Tj ET ' + up(100, 80, 'Table 1. Rows and values.') + rows));
  assert.equal(p.turn, 90); assert.equal(p.width, 800);
  const t = convert([p, sheet(Array.from({ length: 40 }, (_, i) => [80 + i * 13, 72, long]))]).blocks.find(b => b.type === 'table');
  assert.match(t.inside, /Value 11/); assert.equal(t.crop.turn, 90); assert.ok(t.crop.as.x2 - t.crop.as.x > t.crop.as.y2 - t.crop.as.y); // wide when turned
  assert.ok(t.crop.x < 130 && t.crop.x2 > 284 && t.crop.y2 - t.crop.y > 400); // and tall where it is printed
});
test('references whose first line is set in are kept whole, and their citations fold', () => {
  const who = ['Adams', 'Baker', 'Clark', 'Dixon'], list = who.flatMap((n, i) => [[500 + i * 24, 78, `${n}, A., and Other, B. (201${i}). A title that runs on over the end of the line`, 8], [509 + i * 24, 72, 'and goes on here. J. Name 12, 1–20.', 8]]);
  const c = convert([sheet([...Array.from({ length: 28 }, (_, i) => [80 + i * 13, 72, i === 5 ? 'norms change over time (Adams and Other, 2010; Dixon and Other, 2013) ' + long.slice(0, 12) : long]), [480, 72, 'References', 12, B], ...list])]);
  assert.equal(c.refs.length, 4); assert.ok(c.refs.every((r, i) => r.text.startsWith(who[i]) && /1–20\.$/.test(r.text))); assert.equal(c.blocks.find(b => b.cites).cites[0].ids.length, 2);
});
test('a reference list goes on after a publisher\'s note in the middle of it', () => {
  const ref = (y, n) => [y, 72, `${n}, A. (2010). A title of a study. Journal 12, 1–20.`, 8];
  const c = convert([sheet([...Array.from({ length: 28 }, (_, i) => [80 + i * 13, 72, i === 5 ? 'norms change over time (Adams, 2010; Dixon, 2010) ' + long.slice(0, 30) : long]), [480, 72, 'References', 12, B], ref(500, 'Adams'), ref(512, 'Baker'), [540, 72, 'Publisher\'s note', 12, B], [560, 72, long], [573, 72, 'and nothing more.'], ref(610, 'Clark'), ref(622, 'Dixon')])]);
  assert.deepEqual(c.refs.map(r => r.text.slice(0, 5)), ['Adams', 'Baker', 'Clark', 'Dixon']); assert.equal(c.blocks.find(b => b.cites).cites[0].ids.length, 2); assert.match(c.blocks.at(-1).text, /nothing more/);
});

// Faults found in ten more articles.
const refsOf = (style, n = 8, y = 480) => [[y, 72, 'References', 12, B], ...Array.from({ length: n }, (_, i) => [y + 20 + i * 12, 72, style(i + 1) + 'Author ' + 'ABCDEFGHIJKLMN'[i] + '. A title of a study. Journal, 2020.', 8])];
const folds = c => c.blocks.filter(b => b.cites && b.type === 'para').flatMap(b => b.cites.map(x => b.text.slice(x.s, x.e)));
const prose = (at, n = 26) => Array.from({ length: n }, (_, i) => [80 + i * 13, 72, at[i] || long]);
test('raised numbers fold when the list numbers its entries without a full stop', () => {
  const c = convert([sheet([...prose({ 3: [long.slice(0, 40), ['1', 1], ' and more words'], 5: [long.slice(0, 40), ['2–4', 1], ' and more words'], 7: [long.slice(0, 40), ['6 7', 1], ' and more words'] }), ...refsOf(n => n + ' ')])]);
  assert.equal(c.refs.length, 8); assert.deepEqual(folds(c), ['1', '2–4', '6 7']); assert.equal(c.blocks.find(b => b.cites).cites[2].ids.length, 2);
});
test('a list of references that no heading announces is found', () => {
  const c = convert([sheet([...prose({ 3: 'as was shown before [1,2] ' + long.slice(26) }), ...refsOf(n => `[${n}] `, 9).slice(1)])]);
  assert.equal(c.refs.length, 9); assert.deepEqual(folds(c), ['[1,2]']); assert.ok(c.sections.some(s => s.title === 'References'));
});
test('a short numbered list in brackets is not taken for references', () => {
  const c = convert([sheet([...prose({}), ...Array.from({ length: 9 }, (_, i) => [500 + i * 13, 72, `[${i + 1}] put the thing in its place`])])]); assert.equal(c.refs.length, 0);
});
test('numbers in round brackets fold only when they are the way the article cites', () => {
  const cite = { 2: 'it was shown (1, 2) ' + long.slice(20), 4: 'and again (3–5) ' + long.slice(16), 6: 'and then (6) ' + long.slice(13), 8: 'and last (7, 8) ' + long.slice(16) };
  assert.deepEqual(folds(convert([sheet([...prose(cite), ...refsOf(n => n + '. ')])])), ['(1, 2)', '(3–5)', '(6)', '(7, 8)']);
  assert.deepEqual(folds(convert([sheet([...prose({ 2: 'we asked (1) who and (2) why ' + long.slice(29) }), ...refsOf(n => n + '. ')])])), []);
});
test('"Amyloid [1-40]" is a name, not forty citations', () => {
  const say = [1, 2, 3, 4].map(n => [2 + n * 2, `as shown [${n}] ` + long.slice(13)]), later = [...Array(9)].map((_, i) => [12 + i, `as shown [${i + 5}] ` + long.slice(13)]);
  const c = convert([sheet([...prose({ ...Object.fromEntries(say), 11: 'the peptide amyloid [1-12] was ' + long.slice(31), ...Object.fromEntries(later) }), ...refsOf(n => `[${n}] `, 13)])]);
  assert.equal(folds(c).length, 13); assert.ok(!folds(c).includes('[1-12]')); assert.match(bodyOf(c), /amyloid \[1-12\] was/);
});
test('"[0, 1]" is a range, not two citations', () => {
  const c = convert([sheet([...prose({ ...Object.fromEntries([1, 2, 3, 4].map(n => [2 + n * 2, `as shown [${n}] ` + long.slice(13)])), 11: 'a number in [0, 1] was ' + long.slice(23) }), ...refsOf(n => `[${n}] `, 8)])]);
  assert.equal(folds(c).length, 4); assert.match(bodyOf(c), /in \[0, 1\] was/);
});
test('the numbers after the authors\' names are not citations', () => {
  const c = convert([sheet([[60, 72, 'A study of tutors', 18], [90, 72, ['Ann Lee', ['1', 1], ', Bo Ray', ['2', 1], ' and Cy Fox', ['3', 1]]], ...prose({ 3: [long.slice(0, 40), ['1', 1], ' and more words'], 5: [long.slice(0, 40), ['4', 1], ' and more words'], 7: [long.slice(0, 40), ['5', 1], ' and more words'] }).map(r => [r[0] + 40, ...r.slice(1)]), ...refsOf(n => n + '. ', 8, 520)])]);
  assert.equal(c.blocks.find(b => /Ann Lee/.test(b.text)).cites, undefined); assert.deepEqual(folds(c), ['1', '4', '5']);
});
test('"(BIC; Raftery, 1996)" keeps its first word', () => {
  const c = convert([sheet([...prose({ 3: 'we used this one (BIC; Raftery, 1996) ' + long.slice(38) }), [480, 72, 'References', 12, B], [500, 72, 'Raftery, A. (1996). A title. Journal 1, 1–2.', 8], [512, 72, 'Smith, B. (2001). A title. Journal 1, 1–2.', 8]])]);
  assert.deepEqual(folds(c), ['Raftery, 1996']);
});
const named = [['Adams', 1996], ['Baker', 2001], ['Clark', 2004], ['Dixon', 2008], ['Evans', 2012], ['Frost', 2019]];
test('an appendix after a list without numbers is text, not references', () => {
  const list = named.map(([n, y], i) => [500 + i * 12, 72, `${n}, A. (${y}). A title. Journal 1, 1–2.`, 8]), page = head => sheet([[80, 72, head, 12, B], [104, 72, 'B.1 First of them', 11, B], ...prose({}, 40).map(r => [r[0] + 45, ...r.slice(1)])]);
  const c = convert([sheet([...prose({}), [480, 72, 'References', 12, B], ...list]), page('Appendix A'), page('B Missing Proofs')]);
  assert.equal(c.refs.length, 6); assert.match(c.refs[5].text, /1–2\.$/); assert.ok(bodyOf(c).split(long).length > 80); assert.equal(c.blocks.filter(b => b.type === 'heading' && b.text === 'B.1 First of them').length, 2);
});
test('entries named by letters, "[AFW95]", are kept apart and their citations fold', () => {
  const list = named.flatMap(([n, y], i) => [[500 + i * 24, 72, `[${n.slice(0, 2)}W${String(y).slice(2)}] Noga ${n} and Dominic Welsh. A title that is long`, 8], [512 + i * 24, 110, `and goes on here. Journal 1, 1–2, ${y}.`, 8]]);
  const c = convert([sheet([...prose({ 3: 'as was shown before [AdW96, BaW01] ' + long.slice(36), 5: 'as was shown [ClW04, Theorem 1.3] ' + long.slice(36) }), [480, 72, 'References', 12, B], ...list])]);
  assert.deepEqual(c.refs.map(r => r.key), ['AdW96', 'BaW01', 'ClW04', 'DiW08', 'EvW12', 'FrW19']); assert.deepEqual(folds(c), ['[AdW96, BaW01]', '[ClW04, Theorem 1.3]']);
});
test('"Figure 4.7(c) shows" and "Fig. 4.3.7 and" start a sentence, "Figure 4.7 Title" a caption', () => {
  const c = convert([sheet(prose({ 4: 'Figure 4.7(c) shows how the first of them fell', 12: 'Fig. 4.3.7 and Fig. 4.3.8 represent the two cases' })), sheet([...prose({}, 20), [560, 72, 'Figure 4.7. The first of them fell', 8]])]);
  assert.match(bodyOf(c), /Figure 4\.7\(c\) shows/); assert.match(bodyOf(c), /Fig\. 4\.3\.7 and Fig\./); assert.doesNotMatch(bodyOf(c), /Figure 4\.7\. The first/);
});
test('a list with small raised numbers and no heading is found', () => {
  const c = convert([sheet([...prose({}), ...Array.from({ length: 9 }, (_, i) => [500 + i * 12, 72, [[String(i + 1), 1], `A. ${'ABCDEFGHI'[i]}lm and B. Other, Phys. Rev. B 62, 4927 (2000).`], 8])])]);
  assert.equal(c.refs.length, 9); assert.doesNotMatch(bodyOf(c), /Phys\. Rev/);
});
test('a printed list of figures goes, with entries of many lines, and the text after it stays', () => {
  const dots = (t, n, w) => [t + ' ' + '. '.repeat(Math.round((w - t.length - 4) / 2)) + n, 72], row = (y, [t, x]) => [y, x, [[t, 0, { w: 400 }]], 10];
  const list = [[80, 72, 'List of Figures', 14, B], row(110, dots('1.1 The width of the band', 12, 80)), [130, 72, '1.2 The height of the band, shown for each of the', 10], [143, 90, 'four panels: (a) before the change and (b) after it, with', 10], row(156, dots('the scale on the left', 14, 80)), row(176, dots('2.1 The last of them', 20, 80))];
  const c = convert([plain, sheet(list), sheet([...prose({ 0: 'Here the first chapter starts with a sentence of its own' })])]), text = c.blocks.map(b => b.text).join(' ');
  assert.doesNotMatch(text, /List of Figures|of the band|four panels|the scale/); assert.match(text, /Here the first chapter/); assert.equal(c.stats.removed.filter(r => r.toc).length, 6);
});
test('a line of dots between two parts of a page is no printed list', () => {
  const rule = y => [y, 72, '. '.repeat(40), 9], c = convert([plain, sheet([...prose({}, 10), rule(215), [235, 72, 'Received in March and accepted in May', 9], rule(250), ...prose({}, 20).map(r => [r[0] + 200, ...r.slice(1)]), rule(560)])]);
  assert.match(c.blocks.map(b => b.text).join(' '), /Received in March/);
});
test('a running title "BIBLIOGRAPHY" does not cut the list on each page', () => {
  const page = (n, head, size, y) => sheet([[y, 72, head, size, B], ...Array.from({ length: 20 }, (_, i) => [y + 40 + i * 13, 72, `[${n + i}] Author A. A title of a study. Journal, 2020.`, 10])]);
  const c = convert([plain, page(1, 'Bibliography', 17, 200), page(21, 'BIBLIOGRAPHY', 10, 100), page(41, 'BIBLIOGRAPHY', 10, 100), page(61, 'BIBLIOGRAPHY', 10, 100)]);
  assert.equal(c.refs.length, 80); assert.equal(c.blocks.filter(b => /bibliography/i.test(b.text)).length, 1);
});
test('a list with more than 999 references is read to its end', () => {
  const page = k => sheet([...(k ? [] : [[90, 72, 'References', 12, B]]), ...Array.from({ length: 50 }, (_, i) => [110 + i * 13, 72, `[${k * 50 + i + 1}] Author A. A title of a study. Journal, 2020.`, 10])]);
  assert.equal(convert([plain, ...Array.from({ length: 21 }, (_, k) => page(k))]).refs.length, 1050);
});
test('a footnote that goes on over the next page is no running text', () => {
  const c = convert([sheet([...prose({}, 40), [640, 72, [['1', 1], 'The note begins here and says that the rest of it is on'], 8]]), sheet([...prose({}, 40), [640, 72, 'the page after this one, where it goes on for a while in lines that are as wide as the text, and comes to its end', 8], [650, 72, 'with one more line of small print.', 8]])]);
  assert.doesNotMatch(bodyOf(c), /comes to its end|small print/); assert.match(c.blocks.filter(b => b.type === 'note').map(b => b.text).join(' '), /with one more line/);
});
test('two columns of references whose numbers hang in the margin stay apart', () => {
  const ref = (n, x, y) => [[y, x, `[${n}]`, 8], [y, x + 30, 'Some A, Other B. A title that runs on here', 8], [y + 10, x + 30, 'and ends. Journal, 2020.', 8]], list = x => n0 => Array.from({ length: 20 }, (_, i) => ref(n0 + i, x, 100 + i * 24)).flat();
  const c = convert([plain, plain, sheet([[80, 50, 'References', 12, B], ...list(50)(1), ...list(306)(21)])]);
  assert.equal(c.refs.length, 40); assert.ok(c.refs.every((r, i) => r.key === String(i + 1) && !/\[\d+\].*\[/.test(r.text)));
});
test('notes in the left margin of the first page do not cut into the sentences beside them', () => {
  const side = ['Citation: Lee, A. A title', 'of a study. Journal 2024.', 'Received: 1 May 2024', 'Accepted: 2 June 2024', 'Copyright: the authors.', 'Licensee: a publisher.'].map((t, i) => [101 + i * 13, 20, t, 7]);
  const text = 'words that fill this line from its start to the right hand edge', c = convert([sheet([...Array.from({ length: 40 }, (_, i) => [100 + i * 13, 170, text]), ...side])]);
  assert.doesNotMatch(bodyOf(c), /Citation|Received/); assert.match(c.blocks.filter(b => b.type === 'note').map(b => b.text).join(' '), /Citation: Lee, A\. A title of a study.*Accepted/);
});
test('the name of the journal is not the title', () => {
  assert.equal(convert([sheet([[60, 72, 'HELIYON', 24], [110, 72, 'What tutors do all day long', 16], ...prose({}).map(r => [r[0] + 80, ...r.slice(1)])])]).title, 'What tutors do all day long');
});
test('a caption set in two columns is read to its end', () => {
  const c = convert([{ ...sheet([[340, 50, 'Fig. 1 The trial as it went. AB first thing,', 8], [350, 50, 'CD second thing, EF', 8], [340, 310, 'third thing, GH fourth thing', 8], [350, 310, 'and the last of them', 8], ...two(400, 25)]), art: [{ x: 60, x2: 540, y: 60, y2: 320, image: true }] }, plain]);
  assert.match(c.blocks.find(b => b.type === 'figure').text, /EF third thing, GH fourth thing and the last of them$/); assert.doesNotMatch(bodyOf(c), /third thing/);
});

// The layout pass: marks that say where things are. They may help, never lose text, and may be wrong.
const cells = (y, n, x = [72, 220, 400]) => Array.from({ length: n }, (_, i) => x.map((at, k) => [y + i * 12, at, `cell ${i}${'abc'[k]}`, 8])).flat(), rules = [{ x: 70, x2: 480, y: 88, y2: 88 }, { x: 70, x2: 480, y: 226, y2: 226 }];
const table = { kind: 'table', score: 0.8, x: 70, y: 86, x2: 480, y2: 228 }, below = Array.from({ length: 30 }, (_, i) => [260 + i * 13, 72, long]);
test('a table that goes on without a caption becomes a picture, and nothing is lost', () => {
  const page = { ...sheet([...cells(100, 10), ...below]), art: rules }, marked = [{ ...page, parts: [table] }], c = convert(marked);
  assert.deepEqual(kinds(convert([page])), []); assert.deepEqual(kinds(c), ['table']); assert.doesNotMatch(bodyOf(c), /cell/); assert.deepEqual(lost(marked, c), {});
});
test('a wrong mark over prose, or over a list with no drawn lines, changes nothing', () => {
  const text = [sheet([...cells(100, 10), ...below])], drawn = [{ ...sheet(below), art: rules }];
  assert.deepEqual(convert([{ ...text[0], parts: [table] }]).blocks, convert(text).blocks);
  assert.deepEqual(convert([{ ...drawn[0], parts: [{ ...table, y: 240, y2: 660 }] }]).blocks, convert(drawn).blocks);
});
test('the pieces of a fraction become one picture with its number', () => {
  const eq = [[300, 200, 'a + b', 10], [310, 150, 'x =', 10], [310, 440, '(1)', 10], [320, 205, 'c d', 10]], page = sheet([...prose({}, 15), ...eq, ...prose({}, 20).map(r => [r[0] + 270, ...r.slice(1)])]);
  const marked = [{ ...page, parts: [{ kind: 'formula', score: 0.8, x: 145, y: 290, x2: 245, y2: 324 }] }], c = convert(marked), m = c.blocks.filter(b => b.type === 'math');
  assert.equal(m.length, 1); assert.match(m[0].text, /\(1\)/); assert.ok(m[0].crop.y <= 290 && m[0].crop.y2 >= 323); assert.deepEqual(lost(marked, c), {});
});
test('a very narrow space of its own stands after "Table" and "Fig.", but not in a name', () => {
  const it = (str, x, w, o = {}) => ({ str, x, y: 80, w, size: 10, ...o }), row = (a, b, gap) => ({ width: 595, height: 842, items: [it(a, 72, 100), it(b, 172 + gap, 200, { spaced: true }), ...sheet(prose({}, 20).slice(1)).items] });
  const says = (a, b, gap = 0.8) => convert([row(a, b, gap)]).blocks.map(b => b.text).join('\n');
  assert.match(says('three challenges (Supplementary Table', '1). First, it was trained'), /Table 1\)/); assert.match(says('in the data (Extended Data Fig.', '4). We saw the same'), /Fig\. 4\)/);
  assert.match(says('the kinetics of the gene CD', '8 in all of the cells'), /CD8/);
});
test('the letters of the parts stay whole at the top of a figure', () => {
  const art = [{ x: 72, x2: 480, y: 112, y2: 300, image: true }], page = { ...sheet([[108, 74, 'A', 14, B], [108, 280, 'B', 14, B], [320, 72, 'Figure 1. Two parts of one drawing.', 8], ...prose({}, 20).map(r => [r[0] + 270, ...r.slice(1)])]), art };
  const f = convert([page]).blocks.find(b => b.type === 'figure'); assert.ok(f.crop.y <= 108 - 14 * 0.72);
});
test('a footnote under the first page opens from its place in the text, also beside the addresses', () => {
  const L = { link: true }, half = long.slice(0, 40);
  const body = [[260, 72, [half, ['1', 1, L], ' and then more words follow on']], [273, 72, [half, ['2', 1, L], [',', 1], ['1', 1], ' and then more words follow']], [286, 72, [half + '.', ['2', 1], ' And then more words follow']], [299, 72, [half, ['1', 1, L], ' and then more words follow on']], ...Array.from({ length: 20 }, (_, i) => [312 + i * 13, 72, long]), [572, 72, long + '.']];
  const foot = [[690, 72, [['1', 1], 'Load is the effort that is used in the memory.'], 8.5], [701, 72, [['2', 1], 'Growth is the belief that a skill can be learned.'], 8.5], [730, 72, [['1', 1], 'Department of Physics, Harvard University, Cambridge, USA. email: ann@example.org'], 8]];
  const c = convert([sheet([[90, 72, 'A title that names what this study found', 20, { bold: true }], [130, 72, ['Ann Lee', ['1', 1], ' & Bob Ray', ['1', 1]], 11], ...body, ...foot]), sheet([[90, 72, 'References', 12, { bold: true }], [110, 72, '1. Author A. A title. 2020.', 9], [123, 72, '2. Author B. A title. 2021.', 9]])]);
  const b = c.blocks.find(x => x.notes); assert.deepEqual(b?.notes.map(n => [n.key, c.blocks[n.id].text.slice(0, 7)]), [['1', '1Load i'], ['2', '2Growth']]);
  assert.deepEqual(b.cites.map(x => b.text.slice(x.s, x.e)), ['1', '2', '1']); assert.ok(!c.blocks.some(x => x.made));
});
