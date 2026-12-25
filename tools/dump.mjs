// node tools/dump.mjs file.pdf [page]  -> raw text pieces;  no page -> converted outline
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync } from 'node:fs';
import { extractPage } from '../app/extract.js';
export async function pagesOf(path) { // a path, or the bytes of a PDF
  const doc = await pdfjs.getDocument({ data: typeof path === 'string' ? new Uint8Array(readFileSync(path)) : path, verbosity: 0, fontExtraProperties: true, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise;
  const out = []; for (let i = 1; i <= doc.numPages; i++) out.push(await extractPage(await doc.getPage(i)));
  return out;
}
if (process.argv[1]?.endsWith('dump.mjs')) {
  const pages = await pagesOf(process.argv[2]);
  if (process.argv[3]) for (const i of pages[process.argv[3] - 1].items) console.log(i.x.toFixed(0), i.y.toFixed(1), i.w.toFixed(0), i.size.toFixed(1), (i.bold ? 'B' : '') + (i.italic ? 'I' : '') + (i.mono ? 'M' : '') + (i.math ? '∑' : ''), JSON.stringify(i.str));
  else {
    const { convert } = await import('../app/convert.js');
    const d = convert(pages);
    for (const b of d.blocks) console.log(`${b.id} p${b.page} [${b.type}${b.level || ''}] ${b.text || ''}`);
  }
}
