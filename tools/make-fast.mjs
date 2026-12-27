// Makes app/fast.js from app/fast.wat. Needs wabt: npm i --no-save wabt && node tools/make-fast.mjs
import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const wabt = await (await import(pathToFileURL(createRequire(process.cwd() + '/').resolve('wabt')))).default(), root = new URL('../app/', import.meta.url);
const m = wabt.parseWat('fast.wat', readFileSync(new URL('fast.wat', root), 'utf8'), { simd: true }); m.validate(); const { buffer } = m.toBinary({});
writeFileSync(new URL('fast.js', root), `// Made from fast.wat by tools/make-fast.mjs. Gives null where the browser cannot compute four numbers at a time.
const CODE = '${Buffer.from(buffer).toString('base64')}';
export function loadFast() {
  try { return new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(CODE), c => c.charCodeAt(0)))).exports; } catch { return null; }
}
`); console.log(buffer.length, 'bytes');
