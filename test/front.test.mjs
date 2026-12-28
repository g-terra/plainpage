import test from 'node:test'; import assert from 'node:assert/strict';
import { convert } from '../app/convert.js'; import { detailsIn } from '../app/chips.js';
import { mendLigatures } from '../app/extract.js';

// [y, x, text or [[text, raised, options], ...], size, options]
const sheet = (rows, more = {}) => ({ width: 595, height: 842, ...more, items: rows.flatMap(([y, x, parts, size = 10, o = {}]) => { let at = x; return [].concat(parts).map(p => {
  const [str, sup, q] = [].concat(p), z = sup ? 6 : size, i = { str, x: at, y: y - (sup ? 4 : 0), w: str.length * z * 0.5, size: z, bold: false, italic: false, mono: false, math: false, ...o, ...q }; at += i.w; return i; }); }) });
const L = 'words that fill this line of the page up to the right hand edge so it is prose ok', S = 'words that fill one of the two columns up to its', B = { bold: true };
const run = (y, n, x = 72, t = L) => Array.from({ length: n }, (_, i) => [y + i * 13, x, t + (i === n - 1 ? '.' : '')]);
const two = (y, n) => [...run(y, n, 50, S), ...run(y, n, 310, S)], kinds = (c, t) => c.blocks.filter(b => b.type === t).map(b => b.text), paras = c => kinds(c, 'para');

test('title, names and each address stand apart, dates go to the notes', () => {
  const c = convert([sheet([[60, 72, 'How tutors teach in small groups:', 18], [82, 72, 'a cohort study', 18], [110, 72, ['Ann Baker', ['1', 1], ', Carl Dean', ['2', 1], ' and Eva Fox', ['1', 1]], 11],
    [130, 72, [['1', 1], 'Department of Letters, University of Rome, Italy'], 8], [141, 72, [['2', 1], 'School of Arts, University of Paris, France'], 8], [156, 72, 'Received: 1 May 2024 Accepted: 2 June 2024', 8], [180, 72, 'Abstract', 11, B], ...run(196, 30)])]);
  assert.equal(c.title, 'How tutors teach in small groups: a cohort study');
  const names = c.blocks.find(b => b.about); assert.equal(names.text, 'Ann Baker1, Carl Dean2 and Eva Fox1'); assert.equal(paras(c)[1].slice(0, 5), 'words');
  assert.deepEqual(names.about.map(i => c.blocks[i].text), ['1Department of Letters, University of Rome, Italy', '2School of Arts, University of Paris, France']); assert.ok(names.about.every(i => c.blocks[i].who));
  assert.ok(kinds(c, 'note').some(t => /^Received/.test(t))); assert.ok(!paras(c).some(t => /Received/.test(t)));
});
test('a footnote that hangs on an address is told with the addresses', () => {
  const c = convert([sheet([[60, 72, 'How tutors teach in small groups', 18], [110, 72, ['Ann Baker', ['1', 1], ', Carl Dean', ['2', 1]], 11], [130, 72, [['1', 1], 'Department of Letters, University of Rome, Italy'], 8], [141, 72, [['2', 1], 'School of Arts, University of Paris, France'], 8],
    [180, 72, 'Abstract', 11, B], ...run(196, 30), [740, 72, [['1', 1], 'Deceased.'], 7]]), sheet(run(60, 50))]);
  const names = c.blocks.find(b => b.about), told = names.about.flatMap(i => detailsIn(c.blocks, i));
  assert.ok(names.about.some(i => c.blocks[i].notes?.length)); assert.deepEqual(told.filter(d => d.key === '1').map(d => d.text), ['Department of Letters, University of Rome, Italy', 'Deceased.']);
});
test('names in the narrow column beside the abstract come before it', () => {
  const c = convert([sheet([[60, 50, 'What tutors do all day long in winter', 16], ...run(110, 12, 50, 'words of the abstract that run on over this line up').map(r => [...r, 9]), [112, 440, 'Ann Baker,', 11], [126, 440, 'Carl Dean,', 11], [140, 440, 'Eva Fox', 11], ...two(330, 30)]), sheet(two(60, 50))]);
  assert.equal(paras(c)[0], 'Ann Baker, Carl Dean, Eva Fox');
});
test('a heading in two lines is one heading', () => {
  const c = convert([sheet(two(60, 50)), sheet([...run(60, 10, 50, S), [210, 50, 'How the groups were made and what', 12, B], [224, 50, 'the tutors were told', 12, B], ...run(248, 30, 50, S), ...run(60, 45, 310, S)])]);
  assert.ok(kinds(c, 'heading').includes('How the groups were made and what the tutors were told'));
});
test('white space between two headings at one height does not cut the columns', () => {
  const left = [...run(60, 20, 50, S), [345, 50, 'Left head', 11, B], ...run(370, 25, 50, S).map(r => [r[0], r[1], 'left ' + r[2].slice(6)])], right = [...run(60, 20, 310, S).map(r => [r[0], r[1], 'right ' + r[2].slice(6)]), [345, 310, 'Right head', 11, B], ...run(370, 25, 310, S)];
  const c = convert([sheet(two(60, 50)), sheet([...left, ...right])]), t = c.blocks.map(b => b.text).join('\n');
  assert.ok(t.indexOf('Left head') < t.indexOf('left that fill')); assert.ok(t.indexOf('left that fill') < t.indexOf('right that fill'));
});
test('a list of references in the foot of both columns waits for the text over it', () => {
  const ref = n => `${n}. Author ${n}. A title of a study. Journal. 2020`, c = convert([sheet(two(60, 50)), sheet([...run(60, 30, 50, S), [470, 50, 'References', 10, B], ...[1, 2, 3, 4].map(n => [470 + n * 13, 50, ref(n), 8]), ...run(60, 28, 310, S).map(r => [r[0], r[1], 'late ' + r[2].slice(5)]), ...[5, 6, 7, 8].map(n => [418 + n * 13, 310, ref(n), 8])])]);
  assert.equal(c.refs.length, 8); assert.ok(c.blocks.findIndex(b => /late that fill/.test(b.text)) < c.blocks.findIndex(b => b.type === 'ref'));
});
test('numbers of the lines in the margin of a manuscript are taken out', () => {
  let n = 0; const page = () => sheet(run(60, 40).flatMap(r => [r, [r[0], 40, String(++n), 8]])), c = convert([page(), page(), page()]);
  assert.ok(!c.blocks.some(b => b.type !== 'note' && /\d/.test(b.text))); assert.ok(c.stats.removed.some(r => /^1 2 3/.test(r.text)));
});
test('a big first letter goes back to its word', () => {
  const c = convert([sheet([[80, 72, 'T', 34], [66, 95, 'he ' + L.slice(6)], [79, 95, L.slice(6)], ...run(92, 40)])]); assert.match(paras(c)[0], /^The /);
});
test('a table over its caption is found when only a grey bar lies below', () => {
  const rows = Array.from({ length: 5 }, (_, i) => [[300 + i * 14, 72, 'Group ' + i, 8], [300 + i * 14, 220, '1' + i, 8], [300 + i * 14, 400, '2' + i, 8]]).flat();
  const c = convert([sheet([...run(60, 16), ...rows, [380, 72, 'TABLE 1: The people who took part', 10, B], ...run(430, 25)], { art: [{ x: 70, x2: 520, y: 392, y2: 400 }] })]), t = c.blocks.find(b => b.type === 'table');
  assert.match(t.inside, /Group 0[\s\S]*Group 4/); assert.ok(t.crop.y < 300);
});
test('a chart of very many dots does not stop the conversion', () => {
  const dots = Array.from({ length: 200000 }, (_, i) => ({ x: 80 + i % 400, x2: 81 + i % 400, y: 100 + (i * 7) % 200, y2: 101 + (i * 7) % 200 }));
  const c = convert([sheet([[330, 72, 'Fig. 1. All of the dots.', 8], ...run(360, 30)], { art: dots })]); assert.equal(kinds(c, 'figure').length, 1);
});
test('an abstract in a box wider than its column does not mix with the column beside it', () => {
  const box = Array.from({ length: 16 }, (_, i) => [120 + i * 13, 50, 'box words that go over the middle of the page and end now' + (i < 15 ? ' it' : '.'), 10, B]);
  const side = Array.from({ length: 20 }, (_, i) => [120 + i * 11, 385, 'side words that fill this narrow', 10]);
  const left = Array.from({ length: 24 }, (_, i) => [360 + i * 12, 50, 'lower ' + S.slice(6)]), right = Array.from({ length: 24 }, (_, i) => [352 + i * 12, 310, 'after ' + S.slice(6)]);
  const c = convert([sheet([[60, 50, 'How tutors teach in small groups in winter', 16], [84, 50, 'Ann Baker and Carl Dean', 11], ...box, ...side, ...left, ...right]), sheet(two(60, 50)), sheet(two(60, 50))]), t = c.blocks.map(b => b.text).join('\n');
  assert.ok(t.lastIndexOf('box words') < t.indexOf('lower that')); assert.ok(t.lastIndexOf('lower that') < t.indexOf('side words')); assert.ok(t.lastIndexOf('side words') < t.indexOf('after that'));
});
test('the licence under the abstract and a note of the publisher go to the notes', () => {
  const c = convert([sheet([[60, 72, 'How tutors teach in small groups', 16], [84, 72, 'Ann Baker and Carl Dean', 11], [110, 72, 'Abstract', 11, B], ...run(126, 30), ...Array.from({ length: 12 }, (_, i) => [600 + i * 9, 72, (i ? '' : '© The Author(s) 2025. Open Access ') + 'This article is licensed under terms that let you share it as you like and so on', 7])]), sheet(run(60, 40))]);
  assert.ok(!paras(c).some(t => /licensed/.test(t))); assert.ok(kinds(c, 'note').some(t => /licensed/.test(t)));
});
test('a framed table over its caption is taken whole, with the part on the page before', () => {
  const rows = (y, n, from) => Array.from({ length: n }, (_, i) => [[y + i * 16, 80, 'Group ' + (from + i), 8], [y + i * 16, 300, '1' + i, 8]]).flat();
  const c = convert([sheet(run(60, 40)), sheet([...run(60, 30), ...rows(500, 14, 0)], { art: [{ x: 70, x2: 530, y: 485, y2: 760 }] }), sheet([...rows(70, 9, 14), [250, 80, 'TABLE 1: The people who took part', 10, B], ...run(300, 25)], { art: [{ x: 70, x2: 530, y: 58, y2: 230 }] })]), t = c.blocks.filter(b => b.type === 'table');
  assert.equal(t.length, 2); assert.match(t[0].inside, /Group 0[\s\S]*Group 13/); assert.match(t[1].inside, /Group 14[\s\S]*Group 22/);
});
test('a small fraction inside a sentence stays in the sentence', () => {
  const c = convert([sheet([...run(60, 20), [350, 72, 'the ratio of these two is given by'], [346, 258, 'B', 6], [354, 256, 'B+R', 6], [350, 272, 'where both of them are counted'], ...run(363, 20)], { art: [{ x: 255, x2: 266, y: 347.6, y2: 347.8 }] })]);
  assert.ok(paras(c).some(t => /given by B⁄B\+R ?where both/.test(t)), paras(c).join('\n'));
});
test('a picture on the page before belongs to a caption that opens the next page', () => {
  const c = convert([sheet(run(60, 40)), sheet(run(520, 18), { art: [{ x: 72, x2: 520, y: 60, y2: 490, image: true }] }), sheet([[60, 72, 'Fig. 1. What the tutors did in the first of the three weeks.', 8], ...run(110, 40)])]), f = c.blocks.filter(b => b.type === 'figure');
  assert.equal(f.length, 1); assert.equal(f[0].crop.page, 2); assert.match(f[0].text, /^Fig\. 1/);
});
test('large words of the journal left of the title stay out of it', () => {
  const c = convert([sheet([[80, 20, 'OPEN', 16], [90, 150, 'How tutors teach in small', 24], [118, 150, 'groups in the first winter', 24], [118, 20, 'DATA DESCRIPTOR', 11.5], [150, 150, 'Ann Baker, Carl Dean and Eva Frost', 10, B], [180, 72, 'Abstract', 11, B], ...run(196, 40)]), sheet(run(60, 50))]);
  assert.equal(c.title, 'How tutors teach in small groups in the first winter'); assert.ok(!paras(c).some(t => /DESCRIPTOR|OPEN/.test(t)));
});
test('a running title with the page number on its line goes too', () => {
  const page = (n, head) => sheet([...head, ...run(70, 45)]), c = convert([page(1, []), page(2, [[45, 400, 'Tutor Informatics', 10]]), page(3, [[45, 72, '3 Tutor Informatics', 10]]), page(4, [[45, 400, 'Tutor Informatics', 10]])]);
  assert.ok(!c.blocks.some(b => /Informatics/.test(b.text)));
});
test('a box with the main points inside a sentence waits for the next heading', () => {
  const page = sheet([...run(60, 10), [205, 72, 'Key points', 10, B], [220, 72, 'Tutors ask before they tell.', 9], [233, 72, 'Groups of six work best here.', 9], ...run(270, 12), [440, 72, 'Results', 12, B], ...run(458, 15)], { art: [{ x: 60, x2: 540, y: 190, y2: 245 }] }), c = convert([sheet(run(60, 50)), page]), t = c.blocks.map(b => b.text);
  assert.ok(t.findIndex(x => /ask before/.test(x)) >= 0, t.join('\n')); assert.ok(!t.some(x => /ask before/.test(x) && x.length > 90));
});
test('narrow text beside the abstract that opens in mid-sentence follows the left column under it', () => {
  const abstract = Array.from({ length: 16 }, (_, i) => [120 + i * 13, 60, 'summary words that run over most of the page, up to here now.', 10, B]);
  const side = Array.from({ length: 20 }, (_, i) => [120 + i * 11, 385, (i ? '' : 'needed ') + 'side words of the narrow', 10]);
  const left = Array.from({ length: 24 }, (_, i) => [360 + i * 12, 50, 'lower ' + S.slice(6)]), right = Array.from({ length: 24 }, (_, i) => [352 + i * 12, 310, 'after ' + S.slice(6)]);
  const c = convert([sheet([[60, 50, 'How tutors teach in small groups in winter', 16], [84, 50, 'Ann Baker and Carl Dean', 11], ...abstract, ...side, ...left, ...right]), sheet(two(60, 50)), sheet(two(60, 50))]), t = c.blocks.map(b => b.text).join('\n');
  assert.ok(t.lastIndexOf('lower that') < t.indexOf('needed side')); assert.ok(t.lastIndexOf('side words') < t.indexOf('after that'));
});
test('a cover before the article does not hide its first page', () => {
  const name = 'How tutors teach in small groups in the first winter of a course', c = convert([sheet([[60, 72, name, 18], [120, 72, 'Highlights of this work for all', 11], [140, 72, 'Tutors who ask before they tell have better groups.']]), sheet([[60, 72, name, 16], [90, 72, 'Ann Baker and Carl Dean', 11], [120, 72, 'Abstract', 11, B], ...run(136, 40)]), sheet(run(60, 50)), sheet(run(60, 50))]);
  assert.equal(c.title, name); assert.ok(c.blocks.some(b => /better groups/.test(b.text))); assert.equal(c.blocks.filter(b => b.text === name).length, 1); assert.equal(c.stats.pages, 4);
  c.blocks.forEach((b, i) => assert.equal(b.id, i));
});
test('three columns are read one after the other', () => {
  const T = 'text in one of three nar', col = (x, w, y = 60, n = 50) => Array.from({ length: n }, (_, i) => [y + i * 13, x, w + ' ' + T + (i === n - 1 ? '.' : '')]), page = m => sheet([...col(40, 'first ' + m), ...col(222, 'second ' + m), ...col(404, 'third ' + m)]), c = convert([page('ab'), page('cd'), page('ef')]);
  const t = c.blocks.map(b => b.text).join('\n'); assert.ok(t.indexOf('first cd') > 0); assert.ok(t.lastIndexOf('first cd') < t.indexOf('second cd')); assert.ok(t.lastIndexOf('second cd') < t.indexOf('third cd'));
});
test('a table printed sideways beside the text becomes a turned picture and does not cut the sentence', () => {
  const aside = { x: 320, x2: 560, y: 50, y2: 780, turn: 90, as: { width: 842, height: 595 }, lines: [{ y: 20, size: 9, text: 'Table 1. The people who took part' }, { y: 60, size: 8, text: 'Group one 14 15' }] };
  const c = convert([sheet(two(60, 50)), sheet(run(60, 50, 50, S).map((r, i) => i === 49 ? [r[0], r[1], S] : r), { aside }), sheet(two(60, 50))]), t = c.blocks.filter(b => b.type === 'table');
  assert.equal(t.length, 1); assert.equal(t[0].crop.turn, 90); assert.match(t[0].text, /^Table 1\. The people/); assert.match(t[0].inside, /Group one/);
});
test('an equation with its number at the right edge is taken as a picture', () => {
  const c = convert([sheet([...run(60, 15), [280, 200, 'R = H + S'], [280, 500, '(3)'], ...run(310, 20)]), sheet(run(60, 50))]), m = c.blocks.filter(b => b.type === 'math');
  assert.equal(m.length, 1); assert.match(m[0].text + (m[0].inside || ''), /R = H \+ S/);
});
test('the picture of a caption that says "see next page" is the one on the next page', () => {
  const c = convert([sheet(run(60, 50)), sheet([...run(60, 45), [700, 72, 'Fig. 1. What the tutors did in the first of the three weeks.', 8]]), sheet([], { art: [{ x: 72, x2: 520, y: 60, y2: 760, image: true }] }), sheet(run(60, 50))]), f = c.blocks.filter(b => b.type === 'figure');
  assert.equal(f.length, 1); assert.match(f[0].text, /^Fig\. 1/); assert.equal(f[0].crop.page, 3);
});
test('a sentence that goes on with "Figure 2." at the top of a page is no caption', () => {
  const c = convert([sheet([...run(60, 49), [697, 72, 'and all of the steps that the tutors took in the first winter can be seen in']]), sheet([[60, 72, 'Figure 2. ' + L], ...run(73, 45)])]);
  assert.ok(paras(c).some(t => /can be seen in Figure 2\./.test(t))); assert.equal(kinds(c, 'figure').length, 0);
});
test('letters that the PDF draws as one come back from the name of the glyph', () => {
  const g = (u, want = null) => ({ u, want }), items = [{ str: 'Tis fnding' }], glyphs = [g('T', 'Th'), g('i'), g('s'), g('f', 'fi'), ...'nding'].map(x => typeof x === 'string' ? g(x) : x);
  mendLigatures(items, glyphs); assert.equal(items[0].str, 'This finding');
  const whole = [{ str: 'This finding' }]; mendLigatures(whole, glyphs); assert.equal(whole[0].str, 'This finding');
});
const fill = (n, y = 60) => run(y, n);
const pic = (x, y, x2, y2, o = {}) => ({ x, y, x2, y2, image: true, ...o }), seen = (kind, x, y, x2, y2, score = 0.8) => ({ kind, x, y, x2, y2, score });
test('small print in long tables does not pass for the size of the text', () => {
  const rows = Array.from({ length: 80 }, (_, i) => [60 + i * 9, 72, L + ' ' + L, 6]), parts = [seen('table', 60, 40, 590, 800)];
  const c = convert([sheet(fill(50)), sheet(rows, { parts }), sheet(rows, { parts }), sheet([...fill(20), [345, 72, 'What was found', 12, B], ...fill(20, 362)])]);
  assert.ok(kinds(c, 'heading').includes('What was found')); assert.ok(paras(c).some(t => /^words that fill/.test(t)));
});
test('a table whose head stands on a coloured bar is not cut through the head', () => {
  const rows = Array.from({ length: 12 }, (_, i) => [[330 + i * 14, 72, 'Group ' + i, 8], [330 + i * 14, 300, '1' + i, 8], [330 + i * 14, 450, '2' + i, 8]]).flat(), line = y => ({ x: 68, x2: 540, y, y2: y + 0.5 });
  const c = convert([sheet(fill(50)), sheet([...fill(16), [290, 72, 'TABLE 1 The people who took part', 8, B], [312, 300, 'Before', 8], [312, 450, 'After', 8], ...rows, ...fill(15, 530)], { art: [line(309), line(320), line(500)] })]), t = c.blocks.find(b => b.type === 'table');
  assert.ok(t.crop.y < 304 && t.crop.y > 290, String(t.crop.y)); assert.match(t.inside, /Before/);
});
test('a picture with two panels is taken whole when the layout pass saw only one', () => {
  const c = convert([sheet(fill(50)), sheet([[320, 72, 'Fig. 1. Both of the panels of this picture are needed to read it.', 8], ...fill(30, 350)], { art: [pic(72, 60, 290, 300), pic(300, 60, 520, 300)], parts: [seen('picture', 72, 60, 290, 300, 0.7)] })]), f = c.blocks.filter(b => b.type === 'figure');
  assert.equal(f.length, 1); assert.ok(f[0].crop.x < 73 && f[0].crop.x2 > 519);
});
test('two captions side by side each get the picture under them', () => {
  const c = convert([sheet(two(60, 50)), sheet([[70, 50, 'Figure 1. The first of the two', 8], [70, 310, 'Figure 2. The other of the two', 8], [80, 310, 'pictures, with a longer title.', 8], ...two(320, 35)], { art: [pic(50, 90, 285, 290), pic(310, 90, 545, 290)] })]), f = c.blocks.filter(b => b.type === 'figure');
  assert.equal(f.length, 2); assert.ok(f.find(b => /^Figure 1/.test(b.text)).crop.x2 < 300); assert.ok(f.find(b => /^Figure 2/.test(b.text)).crop.x > 295);
});
test('a figure that is only named at the start of a line takes no text away', () => {
  const c = convert([sheet(fill(50)), sheet([...fill(10).slice(0, 9), [177, 72, 'and all of these can be found in the first part of our own thesis (see'], [190, 72, 'Figure 1.3) that was made for the course, and in the tables of that thesis too'], ...fill(30, 203)])]);
  assert.equal(kinds(c, 'figure').length, 0); assert.ok(paras(c).some(t => /thesis \(see Figure 1\.3\) that was made/.test(t)));
});
test('a picture without a caption is shown and does not cut the sentence', () => {
  const c = convert([sheet(fill(50)), sheet([...fill(20).slice(0, 19), [307, 72, L], ...fill(20, 540)], { art: [pic(100, 330, 480, 515)], parts: [seen('picture', 100, 330, 480, 515)] }), sheet(fill(50))]), f = c.blocks.filter(b => b.type === 'figure'), at = c.blocks.indexOf(f[0]);
  assert.equal(f.length, 1); assert.equal(f[0].crop.page, 2); assert.match(c.blocks[at - 1].text, /ok words[^.]*\.$/);
});
test('the numbers of equations are no references', () => {
  const refs = Array.from({ length: 6 }, (_, i) => [420 + i * 13, 72, `${i + 1}. Author ${i + 1}. A title of a study. Journal. 2020`]), said = [1, 2, 3, 4, 5, 6].map((n, i) => [60 + i * 13, 72, `One of the things that we know about groups was shown before (${n}).`]);
  const c = convert([sheet([...said, [138, 72, 'The size of the group is given in Equation (2), and its age in Eqs. (3) and (4).'], ...fill(10, 160), [400, 72, 'References', 11, B], ...refs])]), cut = c.blocks.flatMap(b => (b.cites || []).map(m => b.text.slice(m.s - 14, m.e)));
  assert.equal(cut.length, 6, cut.join('\n')); assert.ok(!cut.some(t => /Eq|and/.test(t)));
});
test('the steps of an algorithm stay together as lines of code', () => {
  const steps = ['1: Input: all of the groups', '2: for each group do', '3: count the people', '4: end for', '5: return the count'].map((t, i) => [600 + i * 11, 72, t, 8]), c = convert([sheet([...fill(38), ...steps]), sheet(fill(50))]);
  assert.match(c.blocks.find(b => b.type === 'code').text, /1: Input[\s\S]*5: return/); assert.ok(!kinds(c, 'note').some(t => /for each/.test(t)));
});
test('a link stored letter by letter is closed again', () => {
  let x = 200; const letters = [...'https://a.org/b'].map(ch => { const i = { str: ' ' + ch, x, y: 60, w: 5, size: 10, bold: false, italic: false, mono: false, math: false }; x += 5; return i; }), p = sheet([[60, 72, 'The data are here'], ...fill(30, 73)]); p.items.push(...letters);
  assert.match(convert([p, sheet(fill(50))]).blocks.map(b => b.text).join(' '), /https:\/\/a\.org\/b/);
});
const cells = (y, n, name = 'Group ', step = 14) => Array.from({ length: n }, (_, i) => [[y + i * step, 72, name + i, 8], [y + i * step, 300, '1' + i, 8], [y + i * step, 450, '2' + i, 8]]).flat(), tables = c => c.blocks.filter(b => b.type === 'table');
test('the head of a table that shares its height with a caption at its side goes into the table', () => {
  const rows = cells(94, 8).map(r => [r[0], r[1] === 72 ? 200 : r[1] === 300 ? 350 : 470, r[2], r[3]]), side = ['Table 1. The people', 'who took part in it', 'in the two years.'].map((t, i) => [62 + i * 11, 50, t, 8]);
  const c = convert([sheet(fill(50)), sheet([...side, [64, 200, 'Name', 8, B], [64, 350, 'Before', 8, B], [64, 470, 'After', 8, B], ...rows, ...fill(35, 240)], { parts: [seen('table', 196, 54, 524, 198)], art: [{ x: 196, x2: 524, y: 78, y2: 78.5 }, { x: 196, x2: 524, y: 198, y2: 198.5 }] }), sheet(fill(50))]), t = tables(c)[0];
  assert.match(t.inside, /Before/); assert.ok(t.crop.y < 58, String(t.crop.y)); assert.doesNotMatch(t.inside, /words that fill/);
});
test('the last line of a table that the layout pass saw goes into it, the text under it does not', () => {
  const page = sheet([...fill(10), [215, 72, 'Table 1. The people who took part', 8, B], ...cells(235, 6), [336, 72, 'Of the people in Rome', 10], [348, 72, 'most came twice', 10], ...fill(25, 385)], { parts: [seen('table', 68, 222, 524, 352, 0.45)], art: [224, 312].map(y => ({ x: 70, x2: 520, y, y2: y + 0.5 })) });
  const t = tables(convert([page, sheet(fill(50))]))[0]; assert.match(t.inside, /came twice/); assert.ok(t.crop.y2 > 348 && t.crop.y2 < 376, String(t.crop.y2)); assert.doesNotMatch(t.inside, /words that fill/);
});
test('a table that goes on over the page stays in one place, with its caption on the first part', () => {
  const box = (y, y2) => ({ x: 68, x2: 524, y, y2 }), last = [[60, 72, 'Table 2 continued from previous page', 8], ...cells(80, 8, 'Late '), [205, 72, 'Table 2. The people who took part', 8, B], ...fill(30, 240)];
  const c = convert([sheet(fill(50)), sheet([...fill(20), ...cells(340, 28, 'Early '), [738, 72, 'Table 2 continues on next page', 8]], { art: [box(326, 745)] }), sheet(last, { art: [box(48, 192)] }), sheet(fill(50))]), t = tables(c);
  assert.equal(t.length, 2, JSON.stringify(t.map(b => b.crop))); assert.match(t[0].text, /^Table 2\. The people/); assert.match(t[0].inside, /Early 0/); assert.match(t[1].inside, /Late 0/); assert.equal(c.blocks.indexOf(t[1]) - c.blocks.indexOf(t[0]), 1);
});
test('a page with nothing but the rows of a table is not read as text', () => {
  const rows = n => cells(80, 45, `Part ${n} `, 15), c = convert([sheet(fill(50)), sheet([[60, 72, 'Table 1. The people who took part', 8, B], ...rows(1)]), sheet(rows(2)), sheet(rows(3)), sheet(fill(50))]);
  assert.ok(!c.blocks.some(b => !b.crop && /Part [23]/.test(b.text))); assert.deepEqual(tables(c).map(b => b.crop.page), [2, 3, 4]);
});
test('a caption with a web address at the foot of a page is no running foot', () => {
  const c = convert([sheet(fill(50)), sheet([...fill(20), [762, 72, 'Figure 1. The map of the towns (made with mapchart.net).', 8]], { art: [pic(72, 340, 520, 780)] }), sheet(fill(50))]);
  assert.match(kinds(c, 'figure')[0], /^Figure 1\. The map/);
});
test('the volume of the journal goes away, and the contact stands in the notes', () => {
  const c = convert([sheet([[50, 72, 'The Lancet Regional Health - Americas 2025;46: 101109', 7], [80, 72, 'How tutors teach in small groups', 16], [104, 72, 'Ann Baker and Carl Dean', 11], [120, 72, 'Department of Letters, University of Rome, Italy', 8], [150, 72, 'Abstract', 11, B], ...run(166, 40),
    [740, 72, 'CONTACT Ann Baker ann@uni.example Department of Letters, University of Rome, Italy', 7]]), sheet(fill(50))]);
  assert.ok(!c.blocks.some(b => /101109/.test(b.text))); assert.ok(c.stats.removed.some(r => /101109/.test(r.text))); assert.ok(kinds(c, 'note').some(t => /^CONTACT/.test(t))); assert.ok(!paras(c).some(t => /CONTACT/.test(t)));
});
test('a section in smaller type is text, and a picture in it takes no text away', () => {
  const small = (y, n, x, z = 9) => run(y, n, x, S + ' very edge').map(r => [r[0], r[1], r[2], z]), c = convert([sheet(two(60, 50)), sheet(two(60, 50)), sheet([...small(60, 18, 50), ...small(400, 28, 50), [380, 50, 'Figure 1. The tools that they had.', 8], ...small(60, 52, 310)], { art: [pic(80, 300, 250, 365)] })]), f = c.blocks.find(b => b.type === 'figure');
  assert.ok(f.crop.x2 < 330 && f.crop.y > 280, JSON.stringify(f.crop)); assert.equal(f.inside, '');
});
test('a heading over the last lines before a table does not end the columns', () => {
  const left = [...run(60, 38, 50, 'left ' + S.slice(6)), [578, 50, 'What came next', 10, { italic: true }], [600, 50, 'last ' + S.slice(6)]], right = run(60, 36, 310, 'right ' + S.slice(6)), tab = x => [[640, x, 'Table ' + (x > 300 ? 2 : 1) + '. The people', 7.5], ...Array.from({ length: 7 }, (_, i) => [[656 + i * 10, x, 'Group ' + i, 7], [656 + i * 10, x + 150, '1' + i, 7]]).flat()];
  const t = convert([sheet(two(60, 50)), sheet([...left, ...right, ...tab(50), ...tab(310)]), sheet(two(60, 50))]).blocks.map(b => b.text).join('\n'); assert.ok(t.indexOf('last that fill') < t.indexOf('right that fill'));
});
test('a stored picture is shown when the layout pass is less sure of it', () => {
  const page = art => sheet([...fill(20).slice(0, 19), [307, 72, L], ...fill(20, 540)], { art, parts: [seen('picture', 100, 330, 480, 515, 0.45)] });
  assert.equal(kinds(convert([sheet(fill(50)), page([pic(101, 331, 480, 514)]), sheet(fill(50))]), 'figure').length, 1);
});
const listOf = (n, y) => Array.from({ length: n }, (_, i) => [y + i * 13, 72, `[${i + 1}] A. Author. A title of a study. Journal, 2020`]);
test('a small "literature" or "reference" before the real list is no list', () => {
  const c = convert([sheet([...fill(20), [345, 72, 'literature', 12, B], ...fill(25, 370)]), sheet([...fill(20), [345, 72, 'References', 12, B], ...listOf(12, 365)])]);
  assert.equal(c.refs.length, 12); assert.ok(paras(c).length > 1);
});
test('"[2]–[5]" is one citation, "[3, Theorem 2.1]" too, and "(1–12)" names channels', () => {
  const c = convert([sheet([[60, 72, 'It was shown before [1] and then in all of the later work [2]–[5] by us.'], [73, 72, 'The proof is in [6, Theorem 2.1] and the channels (1–12) are open to all.'], ...fill(20, 100), [400, 72, 'References', 12, B], ...listOf(12, 420)])]), b = c.blocks.find(b => b.cites);
  const all = c.blocks.flatMap(b => (b.cites || []).map(m => [b.text.slice(m.s, m.e), m.ids.length])); assert.deepEqual(all, [['[1]', 1], ['[2]–[5]', 4], ['[6, Theorem 2.1]', 1]]);
});
test('an equation with signs the PDF does not name is shown as a picture', () => {
  const c = convert([sheet([...fill(20), [345, 72, 'Rate of scavenging (%) = 1 ▯ (A1 ▯ A2)/A0 × 100% (2)', 10, { math: true }], ...fill(25, 370)]), sheet(fill(50))]);
  assert.equal(kinds(c, 'math').length, 1);
});

// Manuscripts: double line spacing, titles in the size of the text, captions in a list and pictures at the end.
const airy = (y, n, t = L) => run(0, n, 72, t).map(([, x, s], i) => [y + i * 24, x, s]), image = (x, y, x2, y2) => ({ x, y, x2, y2, image: true });
const people = y => [[y, 72, [['Ann B. Lee'], ['1', 1], [', Carl Dorn'], ['2', 1], [', and Gil Hart'], ['2', 1]]]];
test('a manuscript has its title in the size of the text, right over the names', () => {
  const c = convert([sheet([[60, 72, 'Sleep loss changes how young adults read long texts on'], [84, 72, 'paper and on a screen'], ...people(120), ...airy(240, 18)]), sheet(airy(60, 26))]);
  assert.equal(c.title, 'Sleep loss changes how young adults read long texts on paper and on a screen'); assert.equal(c.blocks.filter(b => /Carl Dorn/.test(b.text)).length, 1);
});
test('"Title:" before the title of a manuscript is not part of it', () => {
  const c = convert([sheet([[60, 72, 'Title: Sleep loss changes how young adults read'], ...people(100), ...airy(240, 18)]), sheet(airy(60, 26))]);
  assert.equal(c.title, 'Sleep loss changes how young adults read'); assert.match(c.stats.removed.map(r => r.text).join(), /Title:/);
});
test('with double line spacing a heading needs no extra white over it, and its second line stays with it', () => {
  const c = convert([sheet(airy(60, 26)), sheet([...airy(60, 8), [252, 72, 'The first group read more slowly than the second one after', 10, B], [276, 72, 'a night without sleep', 10, B], ...airy(300, 17)])]);
  assert.deepEqual(kinds(c, 'heading'), ['The first group read more slowly than the second one after a night without sleep']);
});
test('captions in a list get the pictures at the end of the manuscript', () => {
  const caps = [['Figure 1. How the first group slept before the test.', 90], ['Figure 2. How the second group slept before the test.', 160], ['Figure 3. The time that both groups took to read.', 230]].map(([t, y]) => [y, 72, t]);
  const pages = [{ ...sheet(run(60, 50)), art: [] }, { ...sheet([[60, 72, 'Figure legends', 10, B], ...caps]), art: [] }, ...[1, 2, 3].map(() => ({ ...sheet([[30, 72, 'A']]), art: [image(60, 60, 540, 500)] }))];
  const at = c => c.blocks.filter(b => b.type === 'figure').map(b => [b.text.slice(0, 8), b.crop.page]);
  assert.deepEqual(at(convert(pages)), [['Figure 1', 3], ['Figure 2', 4], ['Figure 3', 5]]);
  pages[2].items = sheet([[30, 72, 'Figure 3']]).items; pages[3].items = sheet([[30, 72, 'Figure 1']]).items; pages[4].items = sheet([[30, 72, 'Figure 2']]).items; // the numbers win over the order
  assert.deepEqual(at(convert(pages)).sort(), [['Figure 1', 4], ['Figure 2', 5], ['Figure 3', 3]]);
});
test('a caption with nothing drawn over or under it stays as text', () => {
  const pages = [{ ...sheet([...run(60, 20), [360, 72, 'Figure 1. How the first group slept before the test.'], ...run(520, 15)]), art: [] }], c = convert(pages);
  assert.deepEqual(kinds(c, 'figure'), []); assert.match(c.blocks.map(b => b.text).join(' '), /Figure 1\. How the first group/);
});
test('"Figure 1 (Continued)" goes on with the caption of the page before', () => {
  const c = convert([{ ...sheet([[330, 72, 'Figure 1. How the first group slept before the', 8], ...run(400, 25)]), art: [image(60, 60, 540, 320)] }, { ...sheet([[60, 72, 'Figure 1 (Continued)', 8, B], [70, 72, 'test, and how long both groups read.', 8], ...run(120, 40)]), art: [] }]);
  const f = c.blocks.filter(b => b.type === 'figure'); assert.equal(f.length, 1); assert.match(f[0].text, /before the test, and how long both groups read\.$/);
});
test('a table cut at the foot of the page goes on at the top of the next', () => {
  const rows = (y, n) => Array.from({ length: n }, (_, i) => [72, 220, 400].map((x, k) => [y + i * 12, x, `cell ${i}${'abc'[k]}`, 8])).flat(), line = y => ({ x: 70, x2: 480, y, y2: y });
  const c = convert([{ ...sheet([...run(60, 38), [590, 72, 'Table 1. The groups before the test', 8, B], ...rows(620, 14)]), art: [line(605), line(785)], parts: [{ kind: 'table', score: 0.8, x: 70, x2: 480, y: 606, y2: 786 }] }, { ...sheet([...rows(60, 12), ...run(250, 35)]), art: [line(200)], parts: [] }]);
  assert.deepEqual(c.blocks.filter(b => b.type === 'table').map(b => b.crop.page), [1, 2]); assert.doesNotMatch(c.blocks.filter(b => b.type !== 'table').map(b => b.text).join(' '), /cell/);
});
test('line numbers on part of the pages are taken out, also when they start again', () => {
  const page = (y, from) => sheet(Array.from({ length: 25 }, (_, i) => [[y + i * 27, 60 - String(from + i).length * 5, String(from + i)], [y + i * 27, 72, L]]).flat()), bare = sheet(run(60, 40));
  for (const step of [25, 0]) { const c = convert([0, 1, 2, 3].map(k => page(60, 1 + k * step)).concat(Array.from({ length: 6 }, () => bare))); assert.doesNotMatch(c.blocks.map(b => b.text).join(' '), /\d/); }
});
test('the notice of a preprint server at the foot of the page is no text', () => {
  const c = convert([sheet([...run(60, 40), [760, 72, 'NOTE: This preprint reports new research that has not been certified by peer review and should not be used.', 8]])]);
  assert.doesNotMatch(c.blocks.map(b => b.text).join(' '), /certified/); assert.match(c.stats.removed.map(r => r.text).join(), /certified/);
});
test('an equation whose number stands far to the right is one picture', () => {
  const eq = [[333, 150, 'a = b + c + d old + e H + f old H + g X', 10], [333, 540, '(1)', 10]], c = convert([{ ...sheet([...run(60, 20), ...eq, ...run(360, 25)]), art: [], parts: [{ kind: 'formula', score: 0.8, x: 148, x2: 350, y: 322, y2: 336 }] }]), m = kinds(c, 'math');
  assert.equal(m.length, 1); assert.match(m[0], /\(1\)$/);
});
test('"(1) …" to "(3) …" in paragraphs of their own count the results and name no references', () => {
  const c = convert([sheet([...run(60, 4), [125, 72, 'Results: (1) The first group read more slowly than all of the others.'], [151, 72, '(2) The second group read as fast as before.'], [177, 72, '(3) Both groups slept well after the test.'], ...run(210, 4), [275, 72, 'This was shown before (1, 2) and later (3), also in schools (4–10, 11) and at home (12–16).'], [300, 72, 'References', 12, B], ...Array.from({ length: 16 }, (_, i) => [320 + i * 13, 72, `${i + 1}. Lee A. A title of a study. Journal, 2020.`])])]);
  assert.deepEqual(c.blocks.flatMap(b => (b.cites || []).map(m => b.text.slice(m.s, m.e))), ['(1, 2)', '(3)', '(4–10, 11)', '(12–16)']);
});
test('"(Kar et al. 2016a; Lee et al. 2020)" is hidden whole', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'It was shown before (Kar et al. 2016a; Lee et al. 2020) in full.'], [240, 72, 'References', 12, B], ...['Kar S, Smith D (2016a) A title of a study. Journal 1:2', 'Kar S, Smith D (2016b) A title of a study. Journal 1:3', 'Lee A, Smith D (2020) A title of a study. Journal 1:4', 'Moss B, Smith D (2021) A title of a study. Journal 1:5', 'Nash C, Smith D (2022) A title of a study. Journal 1:6'].map((t, i) => [260 + i * 13, 72, t])])]);
  assert.deepEqual(c.blocks.flatMap(b => (b.cites || []).map(m => b.text.slice(m.s, m.e))), ['(Kar et al. 2016a; Lee et al. 2020)']);
});
test('a footnote of a later page never lands between the addresses', () => {
  const c = convert([sheet([[60, 72, 'What tutors do all day long', 18], [90, 72, [['Ann B. Lee'], ['1', 1], [', Carl Dorn'], ['2', 1]]], [110, 72, [['1', 1], [' Department of Reading, University of Leeds, Leeds, UK']], 9], [122, 72, [['2', 1], [' Department of Sleep, University of York, York, UK']], 9], ...run(170, 40)]), sheet([...run(60, 50), [740, 72, [['1', 1], ' This note says more about the tables of the test.'], 7]])]);
  const at = c.blocks.findIndex(b => /This note says more/.test(b.text)), body = c.blocks.findIndex(b => b.text.startsWith('words')); assert.ok(at > body);
});
test('an equation wider than its column is one picture, and the text beside it is read on', () => {
  const words = (x, y, n, end) => run(y, n, x, S).map(([y, x, t], i) => [y, x, i === n - 1 ? t.replace(/ columns up to its\.$/, end) : t]);
  const c = convert([sheet([...run(60, 50, 40, S), ...run(60, 50, 310, S)]), { ...sheet([...words(40, 74, 19, ' as follows:'), ...words(40, 346, 25, ' columns.').map((r, i) => i ? r : [r[0], r[1], 'Where the words of one of the two columns up']), ...words(310, 74, 19, ' columns and then'), ...words(310, 346, 25, ' columns.'), [328, 60, 'E = a + b + c + d + e + f + g + h + i + j + k + l + m + n + o + p + q + r (4)', 10]]), art: [], parts: [{ kind: 'formula', score: 0.8, x: 58, x2: 447, y: 316, y2: 332 }] }]), m = kinds(c, 'math');
  assert.equal(m.length, 1); assert.match(m[0], /^E = a.*\(4\)$/); assert.match(paras(c).join(' '), /and then words/); assert.match(c.blocks[c.blocks.findIndex(b => b.type === 'math') + 1].text, /^Where/); assert.match(c.blocks[c.blocks.findIndex(b => b.type === 'math') - 1].text, /as follows:$/);
});
test('a fraction written in words over and under its bar is one equation', () => {
  const c = convert([{ ...sheet([...run(60, 20), [345, 190, 'Slope of the first curve', 9], [352, 100, 'Effect % =', 10], [360, 190, 'Slope of the second curve', 9], ...run(395, 20)]), art: [{ x: 188, x2: 300, y: 349, y2: 349 }], parts: [{ kind: 'formula', score: 0.8, x: 98, x2: 302, y: 336, y2: 363 }] }]), m = kinds(c, 'math');
  assert.equal(m.length, 1); assert.match(m[0], /first curve/); assert.match(m[0], /second curve/); assert.doesNotMatch(paras(c).join(' '), /Slope/);
});
test('"Extended author information available on the last page" is a note', () => {
  const c = convert([sheet([[60, 72, 'What tutors do all day long', 18, B], ...people(90), ...run(150, 40), [760, 72, 'Extended author information available on the last page of the article', 8]]), sheet(run(60, 50))]);
  assert.doesNotMatch(paras(c).join(' '), /Extended author/);
});
test('"1 | Introduction" is a heading, also at the top of a page', () => {
  const c = convert([sheet(run(60, 45)), sheet([[60, 72, '2 | Results', 12, B], ...run(85, 40)])]);
  assert.ok(kinds(c, 'heading').some(t => /Results/.test(t)));
});
test('"Funding" and "Data availability statement" are headings', () => {
  const c = convert([sheet([...run(60, 10), [216, 72, 'Funding', 10], ...run(230, 5), [306, 72, 'Data availability statement', 10], ...run(320, 5)])]);
  assert.deepEqual(kinds(c, 'heading').filter(t => /^(Funding|Data)/.test(t)), ['Funding', 'Data availability statement']);
});
test('a running title below a wide margin is no text', () => {
  const c = convert([1, 2, 3, 4, 5, 6].map(n => sheet([[105, 72, n % 2 ? 'ON READING AT NIGHT' : 'ANN LEE', 8], [105, 450, String(n), 8], ...run(130, 40)])));
  assert.doesNotMatch(c.blocks.map(b => b.text).join(' '), /READING AT NIGHT|ANN LEE/);
});
test('"Chapter 1" in large type over a chapter stays', () => {
  const c = convert([1, 2, 3, 4].flatMap(n => [sheet([[130, 72, `Chapter ${n}`, 20, B], ...run(190, 38)]), sheet(run(60, 48))]));
  assert.equal(c.blocks.filter(b => /^Chapter \d$/.test(b.text)).length, 4);
});
test('"RESEARCH ARTICLE OPEN ACCESS" over the title names nobody', () => {
  const c = convert([sheet([[50, 72, 'RESEARCH ARTICLE OPEN ACCESS', 8, B], [80, 72, 'What tutors do all day long', 18, B], ...people(110), ...run(170, 40)])]);
  assert.doesNotMatch(c.blocks.map(b => b.text).join(' '), /OPEN ACCESS/);
});
test('a caption narrower than its figure still takes the whole figure', () => {
  const c = convert([{ ...sheet([...run(60, 12), [260, 64, 'Fig. 2. How the first', 8], [270, 64, 'group slept', 8], ...run(520, 18)]), art: [image(60, 278, 540, 500)], parts: [{ kind: 'picture', score: 0.8, x: 60, x2: 540, y: 250, y2: 500 }] }]), f = c.blocks.find(b => b.type === 'figure');
  assert.ok(f.crop.x <= 62 && f.crop.x2 >= 538, JSON.stringify(f.crop));
});
test('a list of short forms in two columns is read row by row', () => {
  const list = [['AAL', 'Automated labels'], ['AD', 'A first disease'], ['ALS', 'A second disease'], ['BOLD', 'A signal in blood'], ['CBF', 'Flow of the blood'], ['DTI', 'Pictures of fibres'], ['FTD', 'A third disease'], ['GM', 'The grey matter']];
  const rows = (x, from, part) => part.flatMap(([a, b], i) => [[from + i * 13, x, a], [from + i * 13, x + 70, b]]);
  const c = convert([sheet([...run(60, 22), [370, 40, 'Abbreviations', 11, B], ...rows(40, 390, list.slice(0, 4)), ...rows(310, 390, list.slice(4)), ...run(470, 20)])]), t = c.blocks.map(b => b.text).join(' ');
  let at = -1; for (const [a, b] of list) { const n = t.indexOf(`${a} ${b}`); assert.ok(n > at, a); at = n; }
});
test('an equation at the top of a column stays and is a picture', () => {
  const eq = [[45, 392, 'ket = RT/nFARC', 10]], c = convert([sheet(two(60, 50)), { ...sheet([...run(60, 50, 50, S), ...eq, ...run(75, 48, 310, S)]), parts: [{ kind: 'formula', score: 0.45, x: 388, x2: 468, y: 32, y2: 49 }] }]);
  assert.deepEqual(kinds(c, 'math'), ['ket = RT/nFARC']);
});
test('a brace, its cases and the number of the equation are one picture', () => {
  const c = convert([sheet([...run(60, 20), [342, 120, 'X =', 10], [342, 142, '{', 10], [335, 155, '1, with probability p', 10], [349, 155, '0, with probability 1 − p', 10], [342, 520, '(2)', 10], ...run(375, 20)])]), m = kinds(c, 'math');
  assert.equal(m.length, 1); assert.match(m[0], /1, with probability p/); assert.match(m[0], /0, with/); assert.match(m[0], /\(2\)/); assert.doesNotMatch(paras(c).join(' '), /\(2\)|probability/);
});
test('names set a little higher stay in their row', () => {
  const c = convert([sheet([[60, 72, 'What tutors do all day long', 18, B], [90, 72, [['Ann B. Lee'], ['1', 1], [', Carl Dorn'], ['2', 1]], 11], [88.3, 193, '*, Eva Fox', 11], [88.3, 252, 'and Bo Berg', 11], [120, 72, [['1', 1], ['Department of Reading, University of Leeds, Leeds, UK']], 9], ...run(170, 40)])]);
  assert.match(paras(c)[0], /^Ann B\. Lee1, Carl Dorn.*Eva Fox/);
});
test('the number of a permit is no citation', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'The board agreed (No. 2023-SR-792) before the start (Lee 2020).'], [240, 72, 'References', 12, B], [260, 72, 'Lee A, Smith D (2020) A title of a study. Journal 1:4'], [273, 72, 'Moor B (2021) A title of a study. Journal 1:5'], [286, 72, 'Nunn C (2022) A title of a study. Journal 1:6']])]);
  assert.deepEqual(c.blocks.flatMap(b => (b.cites || []).map(m => b.text.slice(m.s, m.e))), ['(Lee 2020)']);
});
test('"A R T I C L E  I N F O" is no heading', () => {
  const c = convert([sheet([[60, 72, 'What tutors do all day long', 18, B], ...people(90), [150, 72, 'A R T I C L E I N F O', 9, B], ...run(190, 40)])]);
  assert.doesNotMatch([...kinds(c, 'heading'), ...paras(c)].join(' '), /A ?R ?T ?I ?C ?L ?E/);
});
test('the name of the next list stands apart from the list before it', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'Physical'], [216, 72, '• Tests can hurt.'], [229, 72, '• Results can be wrong (e.g. blood)'], [242, 72, 'Social'], [255, 72, '• Days off school.'], ...run(280, 20)])]);
  assert.ok(c.blocks.some(b => b.text === 'Social')); assert.ok(kinds(c, 'item').some(t => /blood\)$/.test(t)));
});
test('"[18F]" is an atom, and "ref. 2" is a citation', () => {
  const refs = [1, 2, 3, 4].map(n => [300 + n * 13, 72, `${n}. Author ${n}. A title of a study. Journal. 2020`]);
  const c = convert([sheet(run(60, 45)), sheet([...run(60, 5), [150, 72, ['One was found', ['1', 1], ' and two', ['2', 1], ' and three', ['3', 1], ' in the text.']], [163, 72, ['The dose of [', ['4', 1], 'F]fluorodeoxyglucose was low, see ref. 2.']], [300, 72, 'References', 12, B], ...refs])]);
  assert.deepEqual(c.blocks.flatMap(b => (b.cites || []).map(m => b.text.slice(m.s, m.e))), ['1', '2', '3', 'ref. 2']);
});
test('"(Grant, 2016; Moor, 2021)" folds, and so does a list with one name that is not in the references', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'It was shown (Grant, 2016; Moor, 2021) and again (Lee, 2020; Hill et al., 2014; Webb & Ray, 2019).'], [240, 72, 'References', 12, B], [260, 72, 'Grant, A. (2016). A title of a study. Journal 1:4'], [273, 72, 'Lee, B. (2020). A title of a study. Journal 1:5'], [286, 72, 'Moor, C. (2021). A title of a study. Journal 1:6']])]);
  assert.deepEqual(c.blocks.flatMap(b => (b.cites || []).map(m => b.text.slice(m.s, m.e))), ['(Grant, 2016; Moor, 2021)', '(Lee, 2020; Hill et al., 2014; Webb & Ray, 2019)']);
});
test('letters printed three times are one, and a tight line keeps its spaces', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'We use the matrix'], [203, 160, 'A'], [203.2, 160.2, 'A'], [203, 160.4, 'A'], [203, 170, 'here'], ...run(216, 3)])]);
  assert.match(paras(c).join(' '), /matrix A here/);
  const tight = ['words', 'sometimes', 'with', 'nefarious', 'consequences'], items = []; let x = 72; for (const t of tight) { items.push([203, x, t]); x += t.length * 5 + 0.9; }
  assert.match(paras(convert([sheet([...run(60, 10), ...items, ...run(216, 3)])])).join(' '), /words sometimes with nefarious consequences/);
});
test('tall brackets go back into their line of text', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'The set of the points'], [196.5, 180, '('], [203, 185.5, 'x, y'], [196.5, 206, ')'], [203, 214, 'is used here for training.'], ...run(230, 10)])]);
  assert.match(paras(c).join(' '), /points ?\( ?x, y ?\) is used/); assert.equal(kinds(c, 'math').length, 0);
});
test('an equation in words over three lines is one picture', () => {
  const c = convert([sheet([...run(60, 10), [203, 72, 'SI = (Time with the new rat'], [216, 72, '− Time with the old rat)/(Time with the new rat'], [229, 72, '+ Time with the old rat).'], ...run(255, 10)])]), m = kinds(c, 'math');
  assert.equal(m.length, 1); assert.match(m[0], /^SI = .*old rat\)\.$/);
});
test('"How to cite this article" at the foot of page 1 is a note', () => {
  const c = convert([sheet([[60, 72, 'What tutors do all day long', 18, B], ...people(90), ...run(150, 40), [700, 72, 'Dates: Received: 12 May 2024 | Accepted: 21 Jan. 2025', 7], [709, 72, 'How to cite this article: Lee A, Dorn C. What tutors do all day long.', 7]])]);
  assert.doesNotMatch(paras(c).join(' '), /How to cite|Dates:/); assert.ok(kinds(c, 'note').some(t => /How to cite/.test(t)));
});
test('the keywords do not run into the next page', () => {
  const c = convert([sheet([[60, 72, 'What tutors do all day long', 18, B], ...people(90), ...run(150, 20), [430, 72, 'Keywords', 10, B], [444, 72, 'reading, tutors, small groups, night']]), sheet(run(60, 40))]);
  assert.ok(paras(c).includes('reading, tutors, small groups, night'));
});
test('a bullet in bold is no heading', () => {
  const c = convert([sheet(run(60, 45)), sheet([[60, 72, '∙ Words help tutors', 11, B], [80, 72, '∙ Tutors help words', 11, B], ...run(110, 40)])]);
  assert.equal(kinds(c, 'heading').length, 0);
});
test('letters that all stand at one place are a word, not one letter printed many times', () => {
  const c = convert([sheet([...run(60, 10), ...[...'Preventive'].map(t => [203, 72, t]), ...run(230, 10)])]);
  assert.match(c.blocks.map(b => b.text).join(' ').replace(/ /g, ''), /Preventive/);
});
test('the name of the journal in large type is no title when the line above shortens it', () => {
  const c = convert([sheet([[44, 72, 'Phys. Med. Biol. 70 (2025) 115023', 8], [74, 72, 'Physics in Medicine & Biology', 18], [148, 72, 'Learning to choose between two applicators in radiotherapy', 16], ...people(180), ...run(230, 20)])]);
  assert.match(c.title, /^Learning to choose/);
});
test('whom to write to stands in the notes, not before the text', () => {
  const c = convert([sheet([[80, 72, 'Learning to choose between two applicators in radiotherapy', 16], ...people(110), [140, 72, 'Correspondence to: Ann B. Lee, Department of Physics, a@b.org', 8], ...run(230, 20)])]);
  assert.doesNotMatch(paras(c).join(' '), /Correspondence/); assert.match(kinds(c, 'note').join(' '), /Correspondence to: Ann/);
});
test('an abstract that names a college stays in the text, and so do lines about the money', () => {
  const said = 'college students learn more at the university when they read, as this trial of a new lesson shows';
  const c = convert([sheet([[60, 72, 'How tutors teach in small groups', 18], [110, 72, ['Ann Baker', ['1', 1], ' and Carl Dean', ['1', 1]], 11], [130, 72, [['1', 1], 'Department of Letters, University of Rome, Italy'], 8], [160, 72, said, 9], [172, 72, said + '.', 9], ...run(196, 40)])]);
  assert.ok(paras(c).some(t => t.includes(said))); assert.deepEqual(c.blocks.filter(b => b.who).map(b => b.text), ['1Department of Letters, University of Rome, Italy']);
});
test('a line of the abstract that names a college does not start a new paragraph', () => {
  const a = 'Little is known about how this new technology should be used in a lesson, and how', b = 'effective it is. Here we report a trial with college students and what they learned.';
  const c = convert([sheet([[60, 72, 'How tutors teach in small groups', 18], [110, 72, ['Ann Baker', ['1', 1], ' and Carl Dean', ['1', 1]], 11], [130, 72, a, 9, B], [141, 72, b, 9, B], ...run(196, 40), [760, 72, [['1', 1], 'Department of Letters, University of Rome, Italy'], 8]])]);
  assert.ok(paras(c).includes(`${a} ${b}`), paras(c).slice(0, 4).join('\n'));
});
