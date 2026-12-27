// Some publishers' fonts give a sign the code of another one: "b" for β, "¼" for =, or no readable code at all for −, ± and fi.
// The names of the font and of the glyph are part of the PDF, and they say which sign is meant. Each table was checked by eye against
// the drawn glyphs. What no table knows stays as it is.
const from = (codes, signs) => { const s = [...signs]; return Object.fromEntries([...codes].map((c, i) => [c, s[i]])); };
const row = (signs, n = 0) => Object.fromEntries([...signs].map((s, i) => [i + n, s]).filter(([, s]) => s !== ' '));

// The old layouts of TeX and MathTime, by code.
const SIGNS = {
  ...row('−·×∗÷⋄±∓⊕⊖⊗⊘⊙○◦•≍≡⊆⊇≤≥≼≽∼≈⊂⊃≪≫≺≻←→↑↓↔↗↘≃⇐⇒⇑⇓⇔↖↙∝′∞∈∋△▽  ∀∃¬∅ℜℑ⊤⊥ℵ'), ...row('∪∩⊎∧∨⊢⊣⌊⌋⌈⌉{}〈〉|‖↕⇕\\≀√∐∇∫⊔⊓⊑⊒§†‡¶', 91),
  138: ']', 188: '=', 189: '[', 222: ')', 240: '(', 254: '+',
};
const ROMAN = { ...row('ΓΔΘΛΞΠΣΥΦΨΩ'), 11: 'ff', 12: 'fi', 13: 'fl', 14: 'ffi', 15: 'ffl', ...row('ıȷ`´ˇ˘¯˚¸ßæœøÆŒØ', 16) };
const ITALIC = { ...row('ΓΔΘΛΞΠΣΥΦΨΩαβγδϵζηθικλμνξπρστυφχψωεϑϖϱςϕ'), 58: '.', 59: ',', 61: '/', 63: '⋆', 64: '∂', 96: 'ℓ' };
const LARGE = { ...row('()[]⌊⌋⌈⌉{}〈〉|‖/\\()()[]⌊⌋⌈⌉{}〈〉/\\()[]⌊⌋⌈⌉{}〈〉/\\') };
// [font, layout, whether readable codes are wrong too]
const LAYOUTS = [
  [/^(?:AdvP4C4E74|AdvMT_SY|AdvMacMthSyN|(?:TeX_)?(?:CM|Times)_(?:Bold_)?Maths?_Symbols?$)/, SIGNS, true],
  [/^CMSY/, SIGNS, false],
  [/^(?:AdvP4C4E5[9E]|AdvMT_RM|TeX_(?:CM|Times)_Roman)/, ROMAN, false],
  [/^(?:AdvP4C4E51|AdvMT_MI)/, ITALIC, true],
  [/^(?:(?:TeX_)?(?:CM|Times)_(?:Bold_)?Maths?_Italic|CMMI)/, ITALIC, false],
  [/^(?:AdvP4C4E46|AdvMT_EX|TeX_(?:CM|Times)_Maths?_Extension|CMEX)/, LARGE, false],
];

// Greek under Latin letters: in the places of the old Symbol font, or in those of Elsevier's fonts.
const SYMBOL = from('abcdefghiklmnopqrstuwxyzDFGLPQSWXY', 'αβχδεφγηικλμνοπθρστυωξψζΔΦΓΛΠΘΣΩΞΨ');
const SHIFTED = from('abcdefghijklmnpqrstuvwxCDHKNPRUWX', 'αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ');
const MATHPI = from('123456', '+−×÷=±');
const FONTS = [
  [/^(?:TeX_)?(?:CM|Times)_(?:Bold_)?Maths?_Italic/, from(':;', '.,')], // the point and the comma of a number
  [/^AdvPS?7DA6/, { ...SYMBOL, x: 'χ', 9: '′' }],
  [/^AdvPS?3F4C13/, { ...SYMBOL, U: 'Ω' }],
  [/^AdvPi1/, { ...SYMBOL, w: 'χ', 4: '>', 8: '°', '*': '∼' }],
  [/^(?:AdvPS4721B4|AdvOT3f84ef53|AdvOT2f02755f|AdvPS?4BD310|AdvPS?4A5FDB|AdvGreek|AdvMathPi1|TimesTenIMGreek|XAncient-Greek)/, SYMBOL],
  [/^AdvP697C/, { ...SYMBOL, 'Ó': '©' }],
  [/^AdvPSMP1[0-3]/, SHIFTED],
  [/^MathPackTwelve/, { b: 'β' }], [/^MinionGreek/, { c: 'γ' }],
  [/^RMTMI/, from('0123456789', 'ΓΔΘΛΞΠΣΥΦΨ')],
  [/^AdvPSSym/, from('ÓÒª£˛', '©®©≤∈')],
  [/^AdvTir_symb/, from('9-?CB', '×−+≥≤')], [/^AdvPS44A44B/, from('$]edG', '·=−—±')], [/^AdvPSMP4/, from('\\[', '<>')],
  [/^AdvPS3FDD77/, from('zwZy/', '≈∼=≅⋯')], [/^AdvPS480274/, from('-+B', '■★○')], [/^AdvPS40C6FB/, from('/u#', '→⊤⇌')],
  [/^AdvPS4731B1/, from('%R', '≤≥')], [/^AdvPS7CFD/, from('yz', '†‡')], [/^AdvPSMPi6/, from('db', '●◀')],
  [/^(?:AdvP80516|Universal-NewswithCommPi)/, { V: '○' }], [/^AdvPi2/, { H: '√' }], [/^AdvPS7DB7/, { o: 'Σ' }], [/^AdvTA42/, { n: '*' }], [/^AdvPS7DC6/, { p: '*' }],
  [/^AdvEls-ent4/, { o: '<' }], [/^AdvEls-ent5/, { X: '⩾' }], [/^AdvARIAL_r_sym/, { j: '|' }], [/^MinionMathSymbols/, { '\uFFFD': '=' }],
  [/^(?:AdvP80675|MathematicalPi-One)/, { ...MATHPI, ',': '<' }],
  [/^Universal-GreekwithMathPi/, { ...MATHPI, m: 'μ', a: 'α', b: 'β' }], [/^(?:AdvP7DED|MathematicalPi-Four|AdvPSUnvGMP)/, MATHPI],
];

// The Symbol font itself, when the PDF gives its places in the private range (F061 for α).
const PLACES = { ...from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'), ...from('abcdefghijklmnopqrstuvwxyz', 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'), '-': '−', '*': '∗' };
const HIGH = row('ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈… —↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑', 0xA1);
const place = n => HIGH[n] || (n > 32 && n < 127 ? PLACES[String.fromCharCode(n)] || String.fromCharCode(n) : undefined); // the pieces of tall brackets stay unread

// Names of glyphs that the reader's software does not look up: "two.LP", "Delta1", "parenleft.s1".
const NAMES = {
  ...from(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'], '0123456789'), hyphen: '-', f: 'f', equals: '=', difference: '∼', lscript: 'ℓ', shortleftarrow: '←', afii9838: 'λ',
  parenleft: '(', parenright: ')', bracketleft: '[', bracketright: ']', braceleft: '{', braceright: '}',
  Gamma1: 'Γ', Delta1: 'Δ', Theta1: 'Θ', Lambda1: 'Λ', Xi1: 'Ξ', Pi1: 'Π', Sigma1: 'Σ', Phi1: 'Φ', Psi1: 'Ψ', Omega1: 'Ω', epsilon1: 'ϵ',
  square: '□', squaresolid: '■', mapsto: '↦', bardbl: '‖', a19: '✓', a20: '✔', a21: '✕', a22: '✖', a23: '✗', a24: '✘', circleR: '®', 'mu.math': 'μ', star: '⋆', vector: '', box2: '□',
  // Mathematical Pi, with the numbers that its maker gave the glyphs.
  ...from(Array.from({ length: 19 }, (_, i) => 'H' + (9251 + i)), 'αβγδεζηθικλμνξοπρστ'), H11001: '+', H11002: '−', H11003: '×', H11004: '÷', H11005: '=', H11006: '±', H11011: '∼', H11021: '<', H11022: '>', H11032: '′',
};
const JOINS = { E103: 'fi', E104: 'fl', E09D: 'ft', E09A: 'fj', E092: 'fb' }; // the text fonts of the Royal Society of Chemistry
const CALIBRI = { 332: 'ft', 415: 'ti', 425: 'tt', 427: 'tti' }; // by number: the font has no names for them
const WINGS = { 0xF02A: '✉', 0xF077: '◆', 0xF0A7: '▪', 0xF0D8: '➢', 0xF0FC: '✔', 0xF0FE: '☑', 0xF0A8: '□', 0xF0A3: '□' };
// The last one in the test below, SourceSansRoman, is the badge "Check for updates".
// Roboto has no names for its joined letters. Their width tells them apart, and the place of "fi" shows which edition of the font it is: in a later one all are a place further.
const ROBOTO = { 554: 'fi', 568: 'fl', 853: 'ffi', 854: 'ffi' }, ROBOTO_DIGITS = { 195: '6', 196: '8' };
function roboto(code, widths) {
  const w = Math.round(widths?.[code]); if (code > 165 && code < 180) return ROBOTO[w];
  const shift = [0, 1].find(k => Math.round(widths?.[171 + k]) === 554 || Math.round((widths?.[173 + k] || 0) - 853.5) === 0); return ROBOTO_DIGITS[code - shift];
}
const ICONS = /awesome|academicons|fontello|icomoon/i;
export const unreadable = s => /[\uE000-\uF8FF\u0000-\u0008\u000B-\u001F\uFFFD]/.test(s);

// A journal can set words in capitals that were typed in small letters. The font then says "s" for every S, also in "SDM". The place
// of the code in the encoding says which letter is drawn. TrueType fonts can use any code for any letter, so they are left alone, and
// so are small capitals ("SC700"), which stand for small letters.
export const capital = (type, font, place, unicode) => /^Type1/.test(type) && !/-SC\d*$/.test(font) && /^[a-z]$/.test(unicode) && place === unicode.toUpperCase() ? place : undefined;

// A tall bracket is built from pieces, one over the other, in places that Adobe gave them. One of the pieces stands for the bracket.
const TALL = Object.fromEntries(['(', '', '', '[', '', '', '', '{', '', '', undefined, ')', '', '', ']', '', '', '', '}', ''].map((s, i) => [0xF8EB + i, s]));

// The sign that a glyph shows, when it is not the one the PDF says. '' is a small picture, such as the badge of ORCID.
export function meant(font, name = '', unicode, code, widths) {
  const f = font.replace(/^[A-Z]{6}\+/, ''), lost = !unicode || unreadable(unicode);
  const own = FONTS.find(([re]) => re.test(f))?.[1]?.[unicode]; if (own !== undefined) return own;
  const [, table, all] = LAYOUTS.find(([re]) => re.test(f)) || [];
  // A sign that stands at a place of its own has a code of its own in the PDF, and that one is right: "=" at 0x88.
  if (table === LARGE && code >= 98 && code <= 103 && (!name || /^wide|^hat|^tilde|^C\d/.test(name))) return code < 101 ? 'ˆ' : '˜'; // the wide hat and tilde: a file without names calls them b and e
  if (table && (lost || all && !(/^[()=+]$/.test(unicode) && code !== unicode.charCodeAt(0)))) {
    const n = /^C\d+$/.test(name) ? +name.slice(1) : lost ? code : unicode.length === 1 ? unicode.charCodeAt(0) : -1, to = lost && name && !/^C\d+$/.test(name) ? undefined : table[n];
    if (to) return table === SIGNS && n === 14 && /^Adv/.test(f) ? '°' : to;
  }
  if (!lost) return undefined;
  if (ICONS.test(f) || /^SourceSansRoman/.test(f) && /^gid\d/.test(name) || /^Adv.*\+e[89]$/.test(f)) return '';
  const u = unicode ? unicode.charCodeAt(0) : 0, base = name.replace(/(?!^)\..*$/, '');
  if (/^Symbol/.test(f)) { const g = name.match(/^g(\d+)$/); const to = place(g ? +g[1] + 29 : u >= 0xF020 && u < 0xF100 ? u - 0xF000 : 0); if (to) return to; }
  if (/^Calibri/.test(f)) { const to = CALIBRI[name.match(/^g(\d+)$/)?.[1] || code]; if (to) return to; }
  if (/^Adv.*\+e[01]$/.test(f) && JOINS[name.slice(3)]) return JOINS[name.slice(3)];
  if (/^De-?Gruyter/i.test(f) && u >= 0xF130 && u < 0xF13A) return String(u - 0xF130);
  if (/^STIXMathCalligraphy/.test(f) && u >= 0xE22D && u < 0xE247) return String.fromCharCode(65 + u - 0xE22D);
  if (/^Roboto/.test(f)) { const to = roboto(code, widths); if (to) return to; }
  if (/^STIXNonUnicode/.test(f) && name === 'uniE0D5') return '—';
  if (TALL[u] !== undefined) return TALL[u];
  if (/^Wingdings/.test(f) && WINGS[u]) return WINGS[u];
  const named = NAMES[name] ?? NAMES[base]; if (named !== undefined) return named;
  const hex = base.match(/^uni([0-9A-F]{4})$/)?.[1], c = hex && String.fromCharCode(parseInt(hex, 16));
  return c && !unreadable(c) && c !== unicode ? c : undefined;
}

// An accent can be a glyph of its own, drawn over its letter: "Jos", "´", "e". Put both back into one letter. Which letter it is
// follows from where the two stand: they overlap.
const MARKS = { '´': '\u0301', '`': '\u0300', 'ˆ': '\u0302', '˜': '\u0303', '¯': '\u0304', '˘': '\u0306', '˙': '\u0307', '¨': '\u0308', '˚': '\u030A', 'ˇ': '\u030C', '¸': '\u0327', '˛': '\u0328' };
const accented = (letter, mark) => { if (mark === '`' && !/[aeıiouwy]/i.test(letter)) return ''; const c = ({ 'ı': 'i', 'ȷ': 'j' }[letter] || letter) + MARKS[mark], one = c.normalize('NFC'); return one.length === 1 ? one : ''; };
const LAST = /[\p{Lu}\p{Ll}]$/u, FIRST = /^[\p{Lu}\p{Ll}]/u, ALONE = /^\s*([´`ˆ˜¯˘˙¨˚ˇ¸˛])\s*$/, ENDS = /(.)([´`ˆ˜¯˘˙¨˚ˇ¸˛])$/u, STARTS = /^([´`ˆ˜¯˘˙¨˚ˇ¸˛])(?=\p{L}|\W|$)/u;
export function joinAccents(items) {
  const near = (a, b) => a && b && Math.abs(a.y - b.y) < b.size * 0.45, end = i => i.x + i.w, out = [];
  for (let k = 0; k < items.length; k++) {
    const it = items[k], prev = out.at(-1), next = items[k + 1]; let m = it.str.match(ALONE);
    if (m) {
      const on = near(it, next) && FIRST.test(next.str) && next.x < end(it) - it.w * 0.3 && next.x > it.x - next.size * 0.4, under = near(it, prev) && LAST.test(prev.str) && it.x < end(prev) - it.w * 0.3 && it.x > end(prev) - prev.size;
      // Over the letter before and the one after: the nearer middle decides.
      const width = i => Math.min(i.w, i.size * 0.55), mid = it.x + it.w / 2, first = on && (!under || Math.abs(next.x + width(next) / 2 - mid) <= Math.abs(end(prev) - width(prev) / 2 - mid));
      const letter = first ? next.str[0] : under ? prev.str.at(-1) : '', to = letter && (accented(letter, m[1]) || (/[ˆ˜¯˙]/.test(m[1]) && (first ? next : prev).str.trim().length === 1 ? letter + MARKS[m[1]] : ''));
      if (to) { if (first) next.str = to + next.str.slice(1); else prev.str = prev.str.slice(0, -1) + to; continue; }
    } else {
      if ((m = it.str.match(STARTS)) && near(it, prev) && LAST.test(prev.str) && it.x < end(prev) - it.size * 0.1) { const to = accented(prev.str.at(-1), m[1]); if (to) { prev.str = prev.str.slice(0, -1) + to; it.str = it.str.slice(1); it.w -= end(prev) - it.x; it.x = end(prev); it.y = prev.y; } }
      if ((m = it.str.match(ENDS)) && near(it, next) && FIRST.test(next.str) && next.x < end(it) - it.size * 0.1) { const to = accented(next.str[0], m[2]); if (to) { next.str = to + next.str.slice(1); it.str = it.str.slice(0, -1); it.w = next.x - it.x; if (/\p{Ll} $/u.test(it.str) && /[ńśźćřňšžčģşţłď]/.test(to)) it.str = it.str.trimEnd(); } }
      if (!it.mono) it.str = it.str.replace(/c¸ (?=[aou])/g, 'ç').replace(/([\p{Lu}\p{Ll}]?)([´`ˆ˜¯˘˙¨˚ˇ¸˛])([\p{Lu}\p{Ll}]?)/gu, (t, a, q, b, at, all) => { if (q === '´' && b === 's' && !/^\p{L}/u.test(all.slice(at + t.length))) return t; const after = b && accented(b, q), before = a && accented(a, q); return after ? a + after : before ? before + b : t; });
    }
    if (it.str.trim()) out.push(it);
  }
  // "Ĉ" in a formula: the hat comes anywhere in the PDF, and stands over a letter that is alone.
  return out.filter(it => {
    const m = it.str.match(/^\s*([ˆ˜¯\u0302\u0303\u0304])\s*$/); if (!m) return true; const mark = MARKS[m[1]] || m[1];
    const mid = it.x + it.size * 0.17, on = out.filter(o => /^\s*[\p{Lu}\p{Ll}]\s*$/u.test(o.str) && mid > o.x - 1 && mid < o.x + Math.min(o.w, o.size) + 1 && o.y >= it.y - 0.5 && o.y - it.y < o.size * 1.1 && o.size >= it.size * 0.95).sort((a, b) => a.y - b.y)[0];
    if (!on) return true;
    const letter = on.str.trim(); const one = (letter + mark).normalize('NFC'); on.str = on.str.replace(letter, one); return false;
  });
}
