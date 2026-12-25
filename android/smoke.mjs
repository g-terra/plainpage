// Drives the real app through its debugging port. Pen and touch come from Android itself, not from the page.
import { execSync } from 'node:child_process'; import assert from 'node:assert/strict';
const wait = ms => new Promise(r => setTimeout(r, ms)), sh = c => execSync(c, { encoding: 'utf8' }), shot = n => sh(`adb exec-out screencap -p > shots/${n}.png`);
const [t] = await (await fetch('http://localhost:9222/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let id = 0; const open = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); open.get(d.id)?.(d); };
const run = async code => { const n = ++id; ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true } })); const r = await new Promise(ok => open.set(n, ok)); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception)); return r.result.result.value; };
const tap = t => run(`const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&b.textContent.startsWith(${JSON.stringify(t)})); if(!b) throw new Error('no button ${t}'); b.click();`);
const until = async (code, what) => { for (let i = 0; i < 60; i++) { if (await run('return ' + code)) return; await wait(500); } throw new Error('timed out: ' + what + ' / ' + await run("return document.querySelector('#status').textContent")); };
// CSS position on the page -> pixel on the screen
const origin = () => { const x = sh('adb shell dumpsys window displays'); return +(x.match(/statusBars[^\n]*?frame=\[0,0\]\[\d+,(\d+)\]/)?.[1] || 0); };
// A real finger tap on a button or label of the page (file inputs only react to real taps)
const press = async t => { const q = await run(`const b=[...document.querySelectorAll('button,label.btn')].filter(b=>b.offsetParent&&b.textContent.startsWith(${JSON.stringify(t)})).at(-1); if(!b) throw new Error('no ${t}'); const r=b.getBoundingClientRect(); return [(r.left+r.width/2)*devicePixelRatio,(r.top+r.height/2)*devicePixelRatio]`); sh(`adb shell input tap ${Math.round(q[0])} ${Math.round(q[1] + origin())}`); };
// Tap something in Android's own file picker, by its text
const pickerTap = async (want, name) => {
  let seen = '';
  for (let i = 0; i < 15; i++) {
    await wait(1500); sh('adb shell uiautomator dump /sdcard/ui.xml || true'); const xml = sh('adb shell cat /sdcard/ui.xml || true');
    const nodes = [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)]; seen = nodes.map(n => n[1]).filter(Boolean).join(' | ');
    const n = nodes.find(n => want.test(n[1])); if (n) { shot(name); sh(`adb shell input tap ${(+n[2] + +n[4]) >> 1} ${(+n[3] + +n[5]) >> 1}`); return; }
  }
  shot(name); throw new Error(`the file picker does not show ${want}: ${seen}`);
};
const job = process.argv[2];
if (job === 'main') {
  console.log('engine', await run('return navigator.userAgent'), 'secure', await run('return isSecureContext'));
  assert.equal(await run('return !!window.PlainpageNative'), true); shot('1-library');
  assert.match(await run("try { await fetch('https://example.com/'); return 'reached' } catch (e) { return 'blocked' }"), /blocked/);
  await tap('Try the sample'); await until("!document.querySelector('#reader').hidden && document.querySelector('#flow p')", 'sample opens');
  await tap('Next'); await wait(800); shot('2-reading');
  // Highlight with a real stylus event
  const q = await run("const r=document.querySelectorAll('#flow p')[0].getBoundingClientRect(); return [r.left,r.top,devicePixelRatio,screen.height,innerHeight]"), d = q[2], top = origin(); console.log('geometry', q, 'top', top);
  const px = (x, y) => `${Math.round(x * d)} ${Math.round(y * d + top)}`;
  sh(`adb shell input stylus swipe ${px(q[0] + 10, q[1] + 18)} ${px(q[0] + 260, q[1] + 20)} 700`); await wait(700);
  const hl = await run("return [...document.querySelectorAll('#flow .hl.key')].map(n=>n.textContent).join('')"); console.log('pen highlighted:', hl); shot('3-pen-highlight'); assert.equal(hl, 'printed article assumes');
  // A very quick stroke on the next line must reach where the pen lifts
  sh(`adb shell input stylus swipe ${px(q[0] + 30, q[1] + 56)} ${px(q[0] + 330, q[1] + 57)} 60`); await wait(700);
  const quick = await run("return [...document.querySelectorAll('#flow .hl.key')].map(n=>n.textContent).join('')"); console.log('quick stroke:', quick); shot('3b-quick'); assert.ok(quick.length - hl.length > 20);
  // Write in the notebook
  await tap('Menu'); await tap('Notebook'); await wait(600);
  const c = await run("const r=document.querySelector('#nbpage canvas').getBoundingClientRect(); return [r.left,r.top,r.width]");
  sh(`adb shell input stylus swipe ${px(c[0] + 40, c[1] + 80)} ${px(c[0] + c[2] - 60, c[1] + 160)} 500`); await wait(2200); shot('4-notebook');
  await tap('Menu'); await tap('Full screen'); await wait(1200); if (await run("return document.querySelector('#sheet').open")) await run("document.querySelector('#sheet').close()"); await wait(600); shot('5-full-screen');
  // Back closes one thing at a time and never quits from the reader
  sh('adb shell input keyevent BACK'); await wait(900); assert.equal(await run("return document.querySelector('#reader').classList.contains('full')"), false);
  sh('adb shell input keyevent BACK'); await wait(1200); assert.equal(await run("return document.querySelector('#library').hidden"), false);
  const saved = await run("const s=await import('/store.js'); const d=(await s.allDocs())[0]; return {marks:d.marks.length,ink:d.notebook[0].ink.length}"); console.log('saved', saved); assert.ok(saved.marks > 0 && saved.ink > 0);
  // Move the library out and in
  const r = await run("const s=await import('/store.js'),t=await import('/transfer.js'); const d=(await s.allDocs())[0], f=await s.getFile(d.id); const u=await t.unpack(t.pack([{doc:d,bytes:f}])); const b=await u.docs[0].bytes(); return s.idOf(b)===d.id"); assert.equal(r, true);
  await tap('Move or back up'); await tap('Save library'); await wait(3500); shot('7-save-library'); assert.match(sh('adb shell dumpsys activity activities | grep -iE "ResumedActivity" || true'), /documentsui/i); sh('adb shell input keyevent BACK'); await wait(1200);
  if (await run("return document.querySelector('#sheet').open")) await run("document.querySelector('#sheet').close()");
} else if (job === 'files') {
  // Open a PDF, save the library, delete the article, bring it back: all through Android's file picker
  await press('Open a PDF'); await pickerTap(/^From another app/, '8-pick-pdf'); await until("!document.querySelector('#reader').hidden && document.querySelector('#flow p')", 'PDF from the picker'); console.log('opened through the picker');
  await run("const s=await import('/store.js'); const d=(await s.allDocs())[0]; d.marks=[{id:'keep',block:3,s:0,e:9,kind:'key',last:true,note:'my note'}]; await s.putDoc(d); location.reload()"); await wait(2500);
  await press('Move or back up'); await wait(700); await press('Save library'); await pickerTap(/^save$/i, '9-save'); await wait(3000);
  await run("const s=await import('/store.js'); for (const d of await s.allDocs()) await s.removeDoc(d.id); location.reload()"); await wait(2500);
  await press('Move or back up'); await wait(700); await press('Bring in'); await pickerTap(/^Plainpage library/, '10-bring-in');
  await until("/1 article added/.test(document.querySelector('#sheetbody').textContent)", 'library comes back');
  assert.equal(await run("const s=await import('/store.js'); const d=(await s.allDocs())[0], f=await s.getFile(d.id); return d.marks[0].note+' '+(s.idOf(f)===d.id)"), 'my note true'); shot('11-back'); console.log('library saved and brought back');
} else if (job === 'empty') { await run("const s=await import('/store.js'); for (const d of await s.allDocs()) await s.removeDoc(d.id)");
} else { await until("!document.querySelector('#reader').hidden && document.querySelector('#flow p')", 'PDF from another app'); console.log('opened from another app:', await run('return document.title')); }
console.log(job, 'ok'); ws.close();
