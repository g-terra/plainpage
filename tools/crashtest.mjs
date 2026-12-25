// Convert many PDFs (paths on stdin) and report any that crash, by stage.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'; import { readFileSync } from 'node:fs';
import { extractPage } from '../app/extract.js'; import { convert } from '../app/convert.js';
const paths = readFileSync(0, 'utf8').split('\n').filter(Boolean); let ok = 0, scan = 0; const bad = {};
for (const p of paths) { let stage = 'open', doc;
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(p)), verbosity: 0, fontExtraProperties: true, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/', cMapUrl: 'node_modules/pdfjs-dist/cmaps/', cMapPacked: true, wasmUrl: 'node_modules/pdfjs-dist/wasm/' }).promise;
    const pages = []; stage = 'extract'; for (let i = 1; i <= Math.min(doc.numPages, 60); i++) pages.push(await extractPage(await doc.getPage(i)));
    stage = 'convert'; const d = convert(pages); d.scanned ? scan++ : ok++;
  } catch (e) { const k = `${stage}: ${e.name}: ${e.message}`.slice(0, 160) + ' @ ' + (e.stack.match(/(convert|extract)\.js:\d+/)?.[0] || ''); (bad[k] ||= []).push(p); }
  await doc?.loadingTask.destroy(); }
console.log({ files: paths.length, ok, scan }); for (const [k, v] of Object.entries(bad)) console.log(v.length, k, '\n   ', v.slice(0, 2).join('\n    '));
