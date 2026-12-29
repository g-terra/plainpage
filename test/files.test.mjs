import test from 'node:test'; import assert from 'node:assert/strict'; import { deflateRawSync } from 'node:zlib';
import { openZip, pathFrom } from '../app/zip.js'; import { parse, formula, textOf } from '../app/markup.js'; import { sizeOf } from '../app/shape.js';
import { readText, decodeText } from '../app/plaintext.js'; import { readMarkdown } from '../app/markdown.js'; import { readWord, numeral } from '../app/word.js'; import { readBook } from '../app/book.js';

// A small zip writer, enough for these tests.
function zip(files, { locked } = {}) {
  const enc = new TextEncoder(), parts = [], list = []; let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const n = enc.encode(name), raw = typeof body === 'string' ? enc.encode(body) : body, data = deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(locked ? 1 : 0, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); list.push(c, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length / 2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); return new Uint8Array(Buffer.concat([...parts, dir, end]));
}
const show = d => d.blocks.map(b => `${b.type}${b.level || ''}: ${b.text || b.gone || b.img}`), marked = b => b.marks.map(m => `${m.t}=${b.text.slice(m.s, m.e)}`);
const PNG = new Uint8Array(24); PNG.set([0x89, 0x50, 0x4e, 0x47]); PNG[19] = 40; PNG[23] = 30;

test('an archive is read, and a damaged or locked one says so', async () => {
  const z = openZip(zip({ 'a/One.txt': 'hello '.repeat(500) })); assert.equal((await z.text('a/one.txt')).length, 3000); assert.equal(await z.read('b'), null);
  assert.throws(() => openZip(new Uint8Array(100)), { name: 'ArchiveError' }); await assert.rejects(openZip(zip({ a: 'x' }, { locked: true })).read('a'), { name: 'PasswordException' });
  const cut = zip({ a: 'hello '.repeat(500) }); cut.fill(255, 31, 40); await assert.rejects(openZip(cut).read('a'), { name: 'ArchiveError' });
  assert.equal(pathFrom('OEBPS/text/a.xhtml', '../img/a%20b.png#x'), 'OEBPS/img/a b.png');
});
test('markup with mistakes keeps its words, and scripts are no text', () => {
  const t = parse('<p>a&nbsp;&eacute;<b>x<i>y</b>z<br>&#8212;</p><script>if (a<b) x()</script><p>q', true); assert.equal(textOf(t), 'a\u00a0éxyz—q'); assert.equal(t.kids.length, 3);
  assert.equal(formula(parse('<math><mfrac><mi>a</mi><mrow><mo>−</mo><mi>b</mi><mo>+</mo><mn>1</mn></mrow></mfrac></math>')), 'a/(−b + 1)');
});
test('the size of a picture comes from its first bytes', () => { assert.deepEqual(sizeOf(PNG), { kind: 'image/png', w: 40, h: 30 }); assert.equal(sizeOf(new TextEncoder().encode('<svg viewBox="0 0 200 100" width="50%">   </svg>')).h, 100); assert.equal(sizeOf(new Uint8Array(40)), null); });

test('text files: wrapped lines join, short lines stay, chapters are not made up', () => {
  const d = readText('My title\r\n\r\nThis is a paragraph that was wrapped at some width, such as\r\nseventy signs, so its lines belong together and are joined to\r\none.\r\n\r\nroses are red\r\nviolets are blue\r\n\r\n\r\n\r\nLater.', 'my_notes.TXT');
  assert.equal(d.title, 'my notes'); assert.deepEqual(d.blocks.map(b => b.text.split('\n').length), [1, 1, 2, 1]); assert.equal(d.blocks[3].gap, true); assert.equal(d.sections.length, 1);
  const long = readText(Array.from({ length: 90 }, () => 'word '.repeat(100)).join('\n\n'), 'a.txt'); assert.ok(long.sections.length > 1); assert.match(long.sections[1].title, /^From paragraph \d+$/);
});
test('letters of a text file: told by the file, or asked for', () => {
  assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x41, 0, 0x42, 0])), 'AB'); assert.equal(decodeText(new Uint8Array([0x41, 0, 0x42, 0, 0x43, 0])), 'ABC'); assert.equal(decodeText(new TextEncoder().encode('żółć')), 'żółć');
  assert.throws(() => decodeText(new Uint8Array([0x5a, 0xbf, 0xf3])), { name: 'EncodingError' }); assert.equal(decodeText(new Uint8Array([0xbf, 0xf3]), 'windows-1250'), 'żó'); assert.throws(() => decodeText(new Uint8Array([1, 0, 0, 5, 0, 0, 0, 9])), { name: 'BinaryError' });
});
test('Markdown: headings, lists, code, tables, links and footnotes', () => {
  const d = readMarkdown('# Top\nA *b* **c** `d*e*` snake_case_x 2 * 3 [l](https://a.b/c_(d)).[^z]\n\n- one\n- [x] two\n  1. in\n\n```\n# no heading\n```\n\n| A | B |\n|---|---|\n| 1 | x \\| y |\n\n> said\n\n![pic](http://x.y/z.png)\n\n[^z]: The *note*.\n', 'x.md');
  assert.deepEqual(show(d), ['title: Top', 'para: A b c d*e* snake_case_x 2 * 3 l.1', 'note: 1 The note.', 'item: • one', 'item: ☑ two', 'item: 1. in', 'code: # no heading', 'table: A\tB\n1\tx | y', 'quote: said', 'figure: A picture outside this file that Plainpage cannot show: pic']);
  assert.deepEqual(marked(d.blocks[1]), ['i=b', 'b=c', 'code=d*e*', 'a=l', 'sup=1']); assert.equal(d.blocks[1].marks[3].to, 'https://a.b/c_(d)'); assert.equal(d.blocks[1].notes[0].id, 2); assert.equal(d.blocks[5].depth, 1);
  const t = d.blocks[7]; assert.deepEqual(t.rows.map(r => r.map(c => t.text.slice(c.s, c.e))), [['A', 'B'], ['1', 'x | y']]);
});

const p = (inner, pr = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}${inner}</w:p>`, r = (t, pr = '') => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r>`, num = l => `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="7"/></w:numPr>`;
const word = body => zip({ '_rels/.rels': '<Relationships><Relationship Id="a" Type="x/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/_rels/document.xml.rels': '<Relationships><Relationship Id="n" Type="x/footnotes" Target="footnotes.xml"/><Relationship Id="i" Type="x/image" Target="media/a.png"/><Relationship Id="l" Type="x/hyperlink" Target="https://a.b" TargetMode="External"/></Relationships>',
  'word/styles.xml': '<w:styles><w:style w:styleId="H"><w:name w:val="heading 1"/></w:style><w:style w:styleId="My"><w:name w:val="Mine"/><w:basedOn w:val="H"/></w:style></w:styles>',
  'word/numbering.xml': '<w:numbering><w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1.%2)"/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="3"/></w:num></w:numbering>',
  'word/footnotes.xml': `<w:footnotes><w:footnote w:type="separator" w:id="0">${p(r('x'))}</w:footnote><w:footnote w:id="2">${p(r(' Under the page.'))}</w:footnote></w:footnotes>`, 'word/media/a.png': PNG, 'word/document.xml': `<w:document><w:body>${body}</w:body></w:document>` });
test('Word files: styles, lists, footnotes, pictures, changes and tables', async () => {
  const cell = t => `<w:tc>${p(r(t))}</w:tc>`, d = await readWord(word(p(r('One'), '<w:pStyle w:val="H"/>') + p(r('Bold', '<w:b/>') + r(' and ') + `<w:del>${r('old')}</w:del><w:ins>${r('new')}</w:ins>` + '<w:r><w:footnoteReference w:id="2"/></w:r>' + `<w:hyperlink r:id="l">${r(' link')}</w:hyperlink>`)
    + p(r('a'), num(0)) + p(r('b'), num(1)) + p(r('c'), num(0)) + p('<w:r><w:drawing><wp:docPr descr="A cat"/><a:blip r:embed="i"/></w:drawing></w:r>') + `<w:tbl><w:tr>${cell('x')}${cell('y')}</w:tr><w:tr>${cell('1')}${cell('2')}</w:tr></w:tbl>` + p(r('Two'), '<w:pStyle w:val="My"/>') + p(r('hidden', '<w:vanish/>') + r('End.'))), 'f.docx');
  assert.deepEqual(show(d), ['heading1: One', 'para: Bold and new1 link', 'note: 1 Under the page.', 'item: 1. a', 'item: 1.a) b', 'item: 2. c', 'figure: word/media/a.png', 'table: x\ty\n1\t2', 'heading1: Two', 'para: End.']);
  assert.deepEqual(marked(d.blocks[1]), ['b=Bold', 'sup=1', 'a= link']); assert.equal(d.blocks[6].alt, 'A cat'); assert.deepEqual(d.sections.map(s => s.title), ['One', 'Two']); assert.equal(numeral(14, 'lowerRoman') + numeral(28, 'upperLetter'), 'xivBB');
});
const book = (files, extra = '') => zip({ mimetype: 'application/epub+zip', 'META-INF/container.xml': '<container><rootfiles><rootfile full-path="O/b.opf"/></rootfiles></container>', ...(extra ? { 'META-INF/encryption.xml': extra } : {}),
  'O/b.opf': `<package><metadata><dc:title>A book</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" properties="nav"/>${Object.keys(files).filter(f => /^c/.test(f)).map(f => `<item id="${f}" href="${f}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${Object.keys(files).filter(f => /^c/.test(f)).map(f => `<itemref idref="${f}"/>`).join('')}</spine></package>`,
  ...Object.fromEntries(Object.entries(files).map(([k, v]) => ['O/' + k, v])) });
test('EPUB books: order, chapters, notes from another file, pictures and scripts', async () => {
  const d = await readBook(book({ 'nav.xhtml': '<nav epub:type="toc"><ol><li><a href="c1.xhtml">First</a></li><li><a href="c2.xhtml#s">Second</a></li></ol></nav>', 'c1.xhtml': '<body><h1>I</h1><p>Text<a epub:type="noteref" href="c3.xhtml#n1">1</a> and <em>more</em>.</p><script>bad()</script><figure><img src="a.png" alt="A cat"/><figcaption>Fig. 1</figcaption></figure></body>',
    'c2.xhtml': '<body><div id="s"><h2>II</h2><ul><li>one<ul><li>in</li></ul></li></ul><p><img src="http://x.y/z.png" alt="far"/></p></div></body>', 'c3.xhtml': '<body><h2>Notes</h2><aside epub:type="footnote" id="n1"><p>1. The note.</p></aside></body>', 'a.png': PNG }), 'x.epub');
  assert.deepEqual(show(d), ['heading1: I', 'para: Text1 and more.', 'note: 1 The note.', 'figure: Fig. 1', 'heading2: II', 'item: • one', 'item: • in', 'figure: A picture outside this file that Plainpage cannot show: far']);
  assert.deepEqual(d.sections.map(s => s.title), ['First', 'Second']); assert.equal(d.title, 'A book'); assert.equal(d.stats.chapters, 2); assert.equal(d.blocks[3].w, 40);
});
test('a protected book is refused, scrambled typefaces are not', async () => {
  const lock = a => `<encryption><enc:EncryptedData><enc:EncryptionMethod Algorithm="${a}"/></enc:EncryptedData></encryption>`, files = { 'c1.xhtml': '<body><p>Hello.</p></body>' };
  await assert.rejects(readBook(book(files, lock('http://www.w3.org/2001/04/xmlenc#aes128-cbc')), 'x.epub'), { name: 'ProtectedError' }); assert.equal((await readBook(book(files, lock('http://www.idpf.org/2008/embedding')), 'x.epub')).blocks.length, 1);
  await assert.rejects(readBook(book({ 'c1.xhtml': '<body></body>' }), 'x.epub'), { name: 'EmptyError' });
});
// Books that a program made out of a PDF: a paragraph ends wherever a page of the PDF ended, and sometimes in the middle of a page.
const pageAt = n => `<a id="p${n}"></a>`, cutBook = body => readBook(book({ 'c1.xhtml': `<body>${body}</body>` }), 'x.epub');
const CUTS = `<p>Smell the onion, the sour</p><p>${pageAt(44)}sweetness of <i>wine</i>. See her eyes. </p><p>The gun went</p><p>${pageAt(45)}off. </p><p>He has lost the wine-</p><p>${pageAt(46)}sleepiness. </p>`;
test('EPUB made from a PDF: a paragraph cut by the end of a page is one again', async () => {
  const d = await cutBook(CUTS);
  assert.deepEqual(show(d), ['para: Smell the onion, the sour sweetness of wine. See her eyes.', 'para: The gun went off.', 'para: He has lost the wine-sleepiness.']);
  const [m] = d.blocks[0].marks; assert.equal(d.blocks[0].text.slice(m.s, m.e), 'wine'); assert.deepEqual(d.blocks.map(b => b.id), [0, 1, 2]);
  assert.deepEqual(show(await cutBook(`<p>There is nothing that Daniela or</p><p>${pageAt(3)}Charlie can do. </p>`)), ['para: There is nothing that Daniela or Charlie can do.']);
  assert.deepEqual(show(await cutBook(`<p>An exam-</p><p>${pageAt(3)}ple. </p><p>One more example. </p>`)), ['para: An example.', 'para: One more example.']);
});
test('EPUB made from a PDF: cuts inside a page are closed as well, real paragraphs stay apart', async () => {
  const d = await cutBook(CUTS + '<p>It is hard not</p><p>to</p><p>get</p><p>attached. </p><p>We leave the way we enter</p><p>—alone. </p><p>He says,</p><p>“Wait.” </p><p>I wonder—</p><p>What now? </p><p>DANI</p><p>Hello there </p><p>Wait… </p><p>no. </p><p>ISBN 978</p><p>ebook ISBN 979</p>');
  assert.deepEqual(show(d).slice(3), ['para: It is hard not to get attached.', 'para: We leave the way we enter—alone.', 'para: He says, “Wait.”', 'para: I wonder—', 'para: What now?', 'para: DANI', 'para: Hello there', 'para: Wait…', 'para: no.', 'para: ISBN 978', 'para: ebook ISBN 979']);
});
test('EPUB made from a PDF: a cut before a capital letter, where nothing else is possible', async () => {
  const long = 'He was a guest lecturer for many years at a number of very old and very well known places, among them Harvard, Princeton, UC';
  assert.deepEqual(show(await cutBook(CUTS + `<p>Welcome</p><p>to</p><p>‘Entanglement.’ </p><p>He taught at the</p><p>old UC</p><p>Berkeley </p><p>Contents </p><p>${long}</p><p>Berkeley. </p><p>Part One</p><p>Chicago </p>`)).slice(3), ['para: Welcome to ‘Entanglement.’', 'para: He taught at the old UC Berkeley', 'para: Contents', `para: ${long} Berkeley.`, 'para: Part One', 'para: Chicago']);
  assert.equal((await cutBook(`<p>Welcome to</p><p>‘Entanglement.’</p><p>${long}</p><p>Berkeley.</p>`)).blocks.length, 4);
});
test('EPUB: new pages between whole paragraphs, headings, pictures and verse are left alone', async () => {
  assert.deepEqual(show(await cutBook(`<p>The end.</p><p>${pageAt(2)}A start.</p><p>so much depends</p><p>upon</p><h2>a red wheel</h2><p>${pageAt(3)}barrow</p>`)), ['para: The end.', 'para: A start.', 'para: so much depends', 'para: upon', 'heading2: a red wheel', 'para: barrow']);
});
test('EPUB made from a PDF: a chapter and a footnote keep their places in a closed paragraph', async () => {
  const d = await readBook(book({ 'nav.xhtml': '<nav epub:type="toc"><ol><li><a href="c1.xhtml">First</a></li><li><a href="c1.xhtml#p9">Second</a></li></ol></nav>',
    'c1.xhtml': `<body><p>Start.</p><p>One long</p><p>${pageAt(9)}line<a epub:type="noteref" href="#n1">1</a>.</p><aside epub:type="footnote" id="n1"><p>1. The note.</p></aside></body>` }), 'x.epub');
  assert.deepEqual(show(d), ['para: Start.', 'para: One long line1.', 'note: 1 The note.']); const [n] = d.blocks[1].notes; assert.equal(d.blocks[1].text.slice(n.s, n.e), '1'); assert.deepEqual(d.sections.map(s => s.title), ['First', 'Second']);
});
test('EPUB made from a PDF: one closed cut does not pull the next lines in', async () => {
  const long = 'A stream of missed calls and new texts was waiting on the phone when she looked at it, all of them from 773, 847, and 312', list = ['ISBN 978', 'Contents', 'Chapter One', 'Chapter Two'];
  const d = await cutBook(CUTS + `<p>${long}</p><p>Chicago numbers. </p><p>${long.slice(0, -28)}, in the end, all of them from the record at 2015040107</p>` + list.map(t => `<p>${t}</p>`).join(''));
  assert.deepEqual(show(d).slice(3), [`para: ${long} Chicago numbers.`, `para: ${long.slice(0, -28)}, in the end, all of them from the record at 2015040107`, ...list.map(t => 'para: ' + t)]);
});
