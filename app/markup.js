// Reads XML and the HTML of books into a small tree: { name, attrs, kids }, where text is a plain string. It never runs anything and
// never loads anything. Real books break the rules now and then, so a missing end tag closes with its parent.
const NAMED = new Map('AElig:c6 Aacute:c1 Acirc:c2 Agrave:c0 Alpha:391 Aring:c5 Atilde:c3 Auml:c4 Beta:392 Ccedil:c7 Chi:3a7 Dagger:2021 Delta:394 ETH:d0 Eacute:c9 Ecirc:ca Egrave:c8 Epsilon:395 Eta:397 Euml:cb Gamma:393 Iacute:cd Icirc:ce Igrave:cc Iota:399 Iuml:cf Kappa:39a Lambda:39b Mu:39c Ntilde:d1 Nu:39d OElig:152 Oacute:d3 Ocirc:d4 Ograve:d2 Omega:3a9 Omicron:39f Oslash:d8 Otilde:d5 Ouml:d6 Phi:3a6 Pi:3a0 Prime:2033 Psi:3a8 Rho:3a1 Scaron:160 Sigma:3a3 THORN:de Tau:3a4 Theta:398 Uacute:da Ucirc:db Ugrave:d9 Upsilon:3a5 Uuml:dc Xi:39e Yacute:dd Yuml:178 Zeta:396 aacute:e1 acirc:e2 acute:b4 aelig:e6 agrave:e0 alefsym:2135 alpha:3b1 and:2227 ang:2220 aring:e5 asymp:2248 atilde:e3 auml:e4 bdquo:201e beta:3b2 brvbar:a6 bull:2022 cap:2229 ccedil:e7 cedil:b8 cent:a2 chi:3c7 circ:2c6 clubs:2663 cong:2245 copy:a9 crarr:21b5 cup:222a curren:a4 dArr:21d3 dagger:2020 darr:2193 deg:b0 delta:3b4 diams:2666 divide:f7 eacute:e9 ecirc:ea egrave:e8 empty:2205 emsp:2003 ensp:2002 epsilon:3b5 equiv:2261 eta:3b7 eth:f0 euml:eb euro:20ac exist:2203 fnof:192 forall:2200 frac12:bd frac14:bc frac34:be frasl:2044 gamma:3b3 ge:2265 hArr:21d4 harr:2194 hearts:2665 hellip:2026 iacute:ed icirc:ee iexcl:a1 igrave:ec image:2111 infin:221e int:222b iota:3b9 iquest:bf isin:2208 iuml:ef kappa:3ba lArr:21d0 lambda:3bb lang:2329 laquo:ab larr:2190 lceil:2308 ldquo:201c le:2264 lfloor:230a lowast:2217 loz:25ca lrm:200e lsaquo:2039 lsquo:2018 macr:af mdash:2014 micro:b5 middot:b7 minus:2212 mu:3bc nabla:2207 nbsp:a0 ndash:2013 ne:2260 ni:220b not:ac notin:2209 nsub:2284 ntilde:f1 nu:3bd oacute:f3 ocirc:f4 oelig:153 ograve:f2 oline:203e omega:3c9 omicron:3bf oplus:2295 or:2228 ordf:aa ordm:ba oslash:f8 otilde:f5 otimes:2297 ouml:f6 para:b6 part:2202 permil:2030 perp:22a5 phi:3c6 pi:3c0 piv:3d6 plusmn:b1 pound:a3 prime:2032 prod:220f prop:221d psi:3c8 rArr:21d2 radic:221a rang:232a raquo:bb rarr:2192 rceil:2309 rdquo:201d real:211c reg:ae rfloor:230b rho:3c1 rlm:200f rsaquo:203a rsquo:2019 sbquo:201a scaron:161 sdot:22c5 sect:a7 shy:ad sigma:3c3 sigmaf:3c2 sim:223c spades:2660 sub:2282 sube:2286 sum:2211 sup:2283 sup1:b9 sup2:b2 sup3:b3 supe:2287 szlig:df tau:3c4 there4:2234 theta:3b8 thetasym:3d1 thinsp:2009 thorn:fe tilde:2dc times:d7 trade:2122 uArr:21d1 uacute:fa uarr:2191 ucirc:fb ugrave:f9 uml:a8 upsih:3d2 upsilon:3c5 uuml:fc weierp:2118 xi:3be yacute:fd yen:a5 yuml:ff zeta:3b6 zwj:200d zwnj:200c'.split(' ').map(x => x.split(':')));
const plain = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decode = t => t.includes('&') ? t.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return plain[name] ?? (NAMED.has(name) ? String.fromCodePoint(parseInt(NAMED.get(name), 16)) : all);
  const n = hex ? parseInt(hex, 16) : +dec; return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
}) : t;
const EMPTY = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const TOKEN = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<![^>[]*(?:\[[\s\S]*?\]\s*)?>|<\/([\w:.-]+)[^>]*>|<([A-Za-z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTR = /([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

export function parse(src, html = false) {
  const root = { name: '', attrs: {}, kids: [] }, open = [root]; let last = 0, m; TOKEN.lastIndex = 0;
  const say = t => { if (t) open.at(-1).kids.push(t); };
  while ((m = TOKEN.exec(src))) {
    say(decode(src.slice(last, m.index))); last = TOKEN.lastIndex;
    if (m[1] !== undefined) say(m[1]);
    else if (m[2]) { const name = html ? m[2].toLowerCase() : m[2], i = open.findLastIndex(n => n.name === name); if (i > 0) open.length = i; }
    else if (m[3]) {
      const n = { name: html ? m[3].toLowerCase() : m[3], attrs: {}, kids: [] };
      for (const a of m[4].matchAll(ATTR)) n.attrs[a[1]] = decode(a[2] ?? a[3] ?? a[4] ?? '');
      open.at(-1).kids.push(n); if (m[5] || html && EMPTY.has(n.name)) continue;
      // The inside of a script or a style sheet is not text, and may hold signs that look like tags.
      if (html && (n.name === 'script' || n.name === 'style')) { const end = src.toLowerCase().indexOf('</' + n.name, last); last = TOKEN.lastIndex = end < 0 ? src.length : end; }
      if (open.length < 400) open.push(n);
    }
  }
  say(decode(src.slice(last))); return root;
}
export const textOf = n => typeof n === 'string' ? n : n.kids.map(textOf).join('');
export const kid = (n, name) => n?.kids.find(k => k.name === name), kidsOf = (n, name) => n ? n.kids.filter(k => k.name === name) : [];
export function* all(n, name) { for (const k of n?.kids || []) if (typeof k !== 'string') { if (!name || k.name === name) yield k; yield* all(k, name); } }

// A formula in one line of text, for MathML and for the formulas of Word. The parts keep their order, and brackets show what belongs together.
// `formula` tidies the whole: a minus in front of a number has no space, and signs without a shape go.
export const formula = n => mathText(n).replace(/[\u2061-\u2064]/g, '').replace(/(^|[(\[,=^_/] ?)\s*([−+±-])\s+/g, '$1$2').replace(/([([]) +/g, '$1').replace(/\s+/g, ' ').trim();
function mathText(n) {
  if (typeof n === 'string') return n.trim() && n.replace(/\s+/g, ' '); const name = n.name.replace(/^\w+:/, ''), k = n.kids.filter(x => typeof x !== 'string'), all = () => n.kids.map(mathText).join('');
  const one = i => k[i] ? mathText(k[i]) : '', part = tag => { const x = k.find(c => c.name.replace(/^\w+:/, '') === tag); return x ? mathText(x) : ''; }, wrap = t => /^[\p{L}\p{N}.]*$/u.test(t) ? t : `(${t})`;
  switch (name) {
    case 'mfrac': return `${wrap(one(0))}/${wrap(one(1))}`; case 'msup': case 'mover': return `${one(0)}^${wrap(one(1))}`; case 'msub': case 'munder': return `${one(0)}_${wrap(one(1))}`;
    case 'msubsup': case 'munderover': return `${one(0)}_${wrap(one(1))}^${wrap(one(2))}`; case 'msqrt': return `√(${all()})`; case 'mroot': return `root ${wrap(one(1))} of (${one(0)})`;
    case 'annotation': case 'annotation-xml': return ''; case 'mo': { const t = textOf(n).trim(); return /^[=<>≤≥≈+−×·∈→±-]$/.test(t) ? ` ${t} ` : t; } case 'mtr': return all() + '; '; case 'mtd': return all() + ' ';
    case 'f': return `${wrap(part('num'))}/${wrap(part('den'))}`; case 'sSup': return `${part('e')}^${wrap(part('sup'))}`; case 'sSub': return `${part('e')}_${wrap(part('sub'))}`; case 'sSubSup': return `${part('e')}_${wrap(part('sub'))}^${wrap(part('sup'))}`;
    case 'rad': { const d = part('deg'); return d ? `root ${wrap(d)} of (${part('e')})` : `√(${part('e')})`; }
    case 'nary': { const c = [...findIn(n, 'chr')][0], lo = part('sub'), hi = part('sup'); return `${c?.attrs['m:val'] || '∫'}${lo && '_' + wrap(lo)}${hi && '^' + wrap(hi)} ${part('e')}`; }
    case 'd': { const g = [...findIn(kidOf(n, 'dPr'), 'begChr')][0], h = [...findIn(kidOf(n, 'dPr'), 'endChr')][0]; return (g ? g.attrs['m:val'] ?? '' : '(') + k.filter(c => c.name.endsWith(':e')).map(mathText).join(', ') + (h ? h.attrs['m:val'] ?? '' : ')'); }
    case 'mr': return all() + '; '; case 'rPr': case 'ctrlPr': case 'naryPr': case 'dPr': case 'fPr': case 'radPr': return '';
    default: return all();
  }
}
const kidOf = (n, tag) => n.kids.find(c => typeof c !== 'string' && c.name.replace(/^\w+:/, '') === tag);
function* findIn(n, tag) { for (const x of all(n)) if (x.name.replace(/^\w+:/, '') === tag) yield x; }
