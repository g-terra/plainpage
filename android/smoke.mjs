// Drives the real app through its debugging port. Pen and touch come from Android itself, not from the page.
import { execSync } from 'node:child_process'; import assert from 'node:assert/strict';
const wait = ms => new Promise(r => setTimeout(r, ms)), sh = c => execSync(c, { encoding: 'utf8' }), shot = n => sh(`adb exec-out screencap -p > shots/${n}.png`);
const [t] = await (await fetch('http://localhost:9222/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let id = 0; const open = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); open.get(d.id)?.(d); };
const run = async code => { const n = ++id; ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true } })); const r = await new Promise(ok => open.set(n, ok)); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception)); return r.result.result.value; };
// Opening a page or a window reads the library first, so a button may come a moment later
const tap = async t => { for (let i = 0; i < 20; i++) { if (await run(`const b=[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&(b.getAttribute('aria-label')||b.textContent).startsWith(${JSON.stringify(t)})); b?.click(); return !!b`)) return; await wait(250); } throw new Error(`no button ${t}`); };
const until = async (code, what) => { for (let i = 0; i < 60; i++) { if (await run('return ' + code)) return; await wait(500); } throw new Error('timed out: ' + what + ' / ' + await run("return document.querySelector('#status').textContent + ' / ' + document.querySelector('#sheetbody').textContent")); };
// CSS position on the page -> pixel on the screen
const origin = () => { const x = sh('adb shell dumpsys window displays'); return +(x.match(/statusBars[^\n]*?frame=\[0,0\]\[\d+,(\d+)\]/)?.[1] || 0); };
// A real finger tap on a button or label of the page (file inputs only react to real taps)
const press = async t => { const q = await run(`const b=[...document.querySelectorAll('button,label.btn')].filter(b=>b.getClientRects().length&&b.textContent.startsWith(${JSON.stringify(t)})).sort((a,z)=>(a.textContent.trim()===${JSON.stringify(t)})-(z.textContent.trim()===${JSON.stringify(t)})).at(-1); if(!b) throw new Error('no ${t}'); const r=b.getBoundingClientRect(); return [(r.left+r.width/2)*devicePixelRatio,(r.top+r.height/2)*devicePixelRatio]`); sh(`adb shell input tap ${Math.round(q[0])} ${Math.round(q[1] + origin())}`); };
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
  assert.equal(await run('return !!window.PlainpageNative'), true); await until("document.querySelector('#hello button')", 'the welcome'); shot('1-welcome');
  // A new installation starts with four screens, and shows nothing else until they are done
  const shown = () => run("return [...document.querySelectorAll('button,label.btn')].filter(b=>b.getClientRects().length).map(b=>b.textContent)");
  assert.deepEqual(await shown(), ['Continue']); await run("document.querySelector('#helloName').value='Ana'"); await tap('Continue'); await wait(500); shot('1-colours');
  assert.equal(await run("return document.querySelector('#hello h1').textContent"), 'Nice to meet you, Ana');
  await tap('Black and white'); assert.equal(await run("return getComputedStyle(document.querySelector('#hello .primary')).backgroundColor"), 'rgb(0, 0, 0)'); await tap('Blue'); await tap('Continue'); await wait(500); shot('1-text');
  await tap('Continue'); await wait(500); shot('1-first-article');
  sh('adb shell input keyevent BACK'); await wait(900); assert.equal(await run("return document.querySelector('#hello h1').textContent"), 'Now the text'); await tap('Continue');
  // The file picker of Android opens from here too
  await press('Add my own file'); await wait(3000); assert.match(sh('adb shell dumpsys activity activities | grep -iE "ResumedActivity" || true'), /documentsui/i); sh('adb shell input keyevent BACK'); await wait(1200);
  await tap('I will do it later'); assert.equal(await run("return document.querySelector('#hello').hidden"), true); await wait(300); shot('1-library');
  assert.match(await run("try { await fetch('https://example.com/'); return 'reached' } catch (e) { return 'blocked' }"), /blocked/);
  // The update check: a real answer from GitHub, and only Android may ask
  await tap('Settings'); await tap('About Plainpage'); await until("document.querySelector('#updates button')", 'the update part'); await run("[...document.querySelectorAll('#updates button')].find(b=>b.textContent.startsWith('Check'))?.click()"); /* the answer may be there already */ await until("/available|newest|Could not/.test(document.querySelector('#appver').textContent)", 'update check answers'); await wait(300);
  const up = await run("return [document.querySelector('#appver').textContent, /is available/.test(document.querySelector('#settings').textContent)]"); console.log('update check:', up); assert.match(up[0], /^Version \d+\.\d+\.\d+ of Plainpage is available/); assert.equal(up[1], true); shot('1b-update');
  await tap('Get the update'); await tap('Not now');
  await run("plainpageOpen('/sample.pdf','sample.pdf')"); await until("!document.querySelector('#reader').hidden && document.querySelector('#flow p')", 'sample opens');
  // The layout pass runs inside Android's own browser part: the marks are saved with the article
  const marks = await run("const s=await import('/store.js'); const l=(await s.allDocs())[0].data.layout; return l&&[l.model,l.pages.length]"); console.log('layout pass:', marks); assert.ok(marks?.[1] > 0, 'the layout pass did not run');
  await tap('Next page'); await wait(800); shot('2-reading');
  // Tapping a sentence selects it, and no line of the text moves
  const lay = () => run("return [...document.querySelectorAll('#flow p')].map(n=>{const r=n.getBoundingClientRect(); return Math.round(r.top)+','+Math.round(r.height)}).join(' ')"), still = await lay();
  const s1 = await run("const r=document.querySelectorAll('#flow p')[0].getBoundingClientRect(); return [(r.left+60)*devicePixelRatio,(r.top+20)*devicePixelRatio]"); sh(`adb shell input tap ${Math.round(s1[0])} ${Math.round(s1[1] + origin())}`); await wait(700); shot('2b-tapped');
  assert.ok(await run("return document.querySelectorAll('#flow .hl.pick').length"), 'a tap selects a sentence'); assert.equal(await lay(), still, 'the text stays still'); await tap('Cancel'); await wait(300);
  // Highlight with a real stylus event
  const q = await run("const r=document.querySelectorAll('#flow p')[0].getBoundingClientRect(); return [r.left,r.top,devicePixelRatio,screen.height,innerHeight]"), d = q[2], top = origin(); console.log('geometry', q, 'top', top);
  const px = (x, y) => `${Math.round(x * d)} ${Math.round(y * d + top)}`;
  sh(`adb shell input stylus swipe ${px(q[0] + 10, q[1] + 18)} ${px(q[0] + 260, q[1] + 20)} 700`); await wait(700);
  const hl = await run("return [...document.querySelectorAll('#flow .hl.key')].map(n=>n.textContent).join('')"); console.log('pen highlighted:', hl); shot('3-pen-highlight'); assert.match(hl, /^printed article/);
  // A very quick stroke on the next line must reach where the pen lifts
  sh(`adb shell input stylus swipe ${px(q[0] + 30, q[1] + 56)} ${px(q[0] + 330, q[1] + 57)} 60`); await wait(700);
  const quick = await run("return [...document.querySelectorAll('#flow .hl.key')].map(n=>n.textContent).join('')"); console.log('quick stroke:', quick); shot('3b-quick'); assert.ok(quick.length - hl.length > 20);
  // A loop drawn with the stylus takes the words inside it, over more than one line
  const lp = await run("const f=document.querySelector('#flow').getBoundingClientRect(), r=[...document.querySelectorAll('#flow p')].map(n=>n.getBoundingClientRect()).filter(r=>r.left>=f.left-2&&r.right<=f.right+2&&r.height>150)[1]; return [r.left+r.width/2,r.top+75,r.width*.35]");
  const ring = Array.from({ length: 21 }, (_, i) => px(lp[0] - lp[2] * Math.cos(i * Math.PI / 10), lp[1] - 55 * Math.sin(i * Math.PI / 10)));
  sh(`adb shell "${[`DOWN ${ring[0]}`, ...ring.slice(1).map(q => `MOVE ${q}`), `UP ${ring[20]}`].map(q => `input stylus motionevent ${q}`).join('; ')}"`); await wait(900);
  const looped = (await run("return [...document.querySelectorAll('#flow .hl.key')].map(n=>n.textContent).join('')")).slice(quick.length); console.log('loop:', looped); shot('3c-loop'); assert.ok(looped.length > 60, 'the loop highlights what is inside');
  // Write in the notebook
  await tap('Menu'); await wait(300); shot('3d-tools'); await tap('Notebook'); await wait(600);
  const c = await run("const r=document.querySelector('#nbpage canvas').getBoundingClientRect(); return [r.left,r.top,r.width]");
  sh(`adb shell input stylus swipe ${px(c[0] + 40, c[1] + 80)} ${px(c[0] + c[2] - 60, c[1] + 160)} 500`); await wait(2200); shot('4-notebook');
  // Full screen hides Android's bars too, and the page stays the same page: same number, same words, same place
  const held = () => run("const r=document.querySelector('#flow').getBoundingClientRect(); return {count:document.querySelector('#count').textContent, at:document.querySelector('#flow').scrollLeft, box:[r.left,r.top,r.width,r.height].map(Math.round).join(), window:innerHeight}"), h0 = await held();
  await tap('Full screen'); await wait(1200); if (await run("return document.querySelector('#sheet').open")) await run("document.querySelector('#sheet').close()"); await wait(600); shot('5-full-screen');
  const h1 = await held(); console.log('full screen:', h0, h1); assert.ok(h1.window > h0.window, 'the bars of Android are gone'); assert.deepEqual({ ...h1, window: 0 }, { ...h0, window: 0 });
  // Real finger swipes: up shows the progress, sideways turns the page, down hides it, and a tap in the margin does nothing
  const f = await run("const r=document.querySelector('#page').getBoundingClientRect(); return [r.left+r.width/2,r.top+r.height/2,r.width,r.right]"), t2 = origin();
  const at = (x, y) => `${Math.round(x * d)} ${Math.round(y * d + t2)}`, swipe = async (dx, dy) => { sh(`adb shell input swipe ${at(f[0] - dx / 2, f[1] - dy / 2)} ${at(f[0] + dx / 2, f[1] + dy / 2)} 200`); await wait(900); };
  const now = () => run("return {bar:getComputedStyle(document.querySelector('#next')).visibility==='visible', where:document.querySelector('#count').textContent, top:[...document.querySelectorAll('#flow [data-b]')].length && document.querySelector('#flow').scrollLeft+'/'+document.querySelector('#flow').textContent.length+'/'+[...document.querySelectorAll('#flow [data-b]')].map(n=>{const r=n.getBoundingClientRect();return Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.height)}).join(' ')}");
  const a0 = await now(); assert.equal(a0.bar, false); await swipe(0, -300); const a1 = await now(); console.log('swipe up:', a0, a1); assert.equal(a1.bar, true); assert.equal(a1.top, a0.top, 'the text stays still'); shot('5b-progress');
  await swipe(-240, 0); const a2 = await now(); assert.notEqual(a2.where, a1.where); await swipe(240, 0); assert.equal((await now()).where, a1.where);
  // A slow, a short and a slanted swipe turn the page as well
  for (const [dx, dy, ms] of [[-240, 0, 1000], [-50, 0, 120], [-180, 110, 250]]) { for (const way of [1, -1]) { sh(`adb shell input swipe ${at(f[0] - way * dx / 2, f[1] - way * dy / 2)} ${at(f[0] + way * dx / 2, f[1] + way * dy / 2)} ${ms}`); await wait(900); assert.equal((await now()).where === a1.where, way < 0, `swipe ${dx} ${dy} ${ms} ${way}`); } }
  await swipe(0, 300); const a3 = await now(); assert.deepEqual(a3, a0);
  sh(`adb shell input tap ${at(f[3] - 12, f[1])}`); await wait(700); assert.deepEqual(await now(), a0); console.log('swipes ok');
  // Full screen keeps a way out, and shows the page count only after a swipe up, also a slow one
  const seen = s => run(`return getComputedStyle(document.querySelector('${s}')).visibility==='visible' && document.querySelector('${s}').getClientRects().length>0`);
  const slow = async dy => { sh(`adb shell input swipe ${at(f[0], f[1] - dy / 2)} ${at(f[0], f[1] + dy / 2)} 900`); await wait(900); };
  assert.equal(await seen('#exitFull'), true); assert.equal(await seen('#count'), false); await slow(-300); assert.equal(await seen('#count'), true); await slow(300); assert.equal(await seen('#count'), false); console.log('page count ok');
  // The original page: the same highlight, and the pen works there too
  await tap('Menu'); await tap('Original PDF'); await run("[...document.querySelectorAll('#sheetbody fieldset button')].find(b=>b.textContent==='Original PDF').click()"); await until("document.querySelector('#over .hl')", 'the highlight on the original page'); await wait(900); shot('5c-original');
  const w = await run("const o=document.querySelector('#over').getBoundingClientRect(), h=[...document.querySelectorAll('#over .hl')].map(n=>n.getBoundingClientRect()).at(-1); return [o.left,o.top,o.width,h.left,h.bottom,h.height,document.querySelectorAll('#over .hl').length]"), y0 = w[4] + w[5] * 3;
  sh(`adb shell input stylus swipe ${at(w[3] + 10, y0)} ${at(w[3] + 110, y0)} 600`); await wait(2000); shot('5d-original-pen');
  const inked = await run("return document.querySelectorAll('#over .hl').length"); console.log('pen on the original page:', w[6], '->', inked); assert.ok(inked > w[6]);
  // Zoom keeps the marks on their words, and zooming out returns to the whole page
  const wide = () => run("const c=document.querySelector('#leaf canvas'),h=document.querySelector('#over .hl');return {page:c.offsetWidth,hl:h?Math.round(h.getBoundingClientRect().height):0,out:document.querySelector('#zoomOut').disabled,count:document.querySelector('#count').textContent}");
  const z0 = await wide(); for (let i = 0; i < 2; i++) { await run("document.querySelector('#zoomIn').click()"); await wait(1500); } const z1 = await wide(); shot('5e-zoom');
  for (let i = 0; i < 2; i++) { await run("document.querySelector('#zoomOut').click()"); await wait(1500); } const z2 = await wide(); console.log('zoom:', z0, z1, z2);
  assert.equal(z0.out, true); assert.equal(z1.out, false); assert.deepEqual(z2, z0); assert.match(z0.count, /^Page \d+ of \d+/);
  await tap('Menu'); await tap('Original PDF'); await run("[...document.querySelectorAll('#sheetbody fieldset button')].find(b=>b.textContent==='Text').click()"); await wait(900);
  // Back closes one thing at a time and never quits from the reader
  sh('adb shell input keyevent BACK'); await wait(900); assert.equal(await run("return document.querySelector('#reader').classList.contains('full')"), false); const h2 = await held(); console.log('bars back:', h2); assert.equal(h2.window, h0.window); assert.equal(h2.box, h0.box);
  sh('adb shell input keyevent BACK'); await wait(1200); assert.equal(await run("return document.querySelector('#library').hidden"), false);
  const saved = await run("const s=await import('/store.js'); const d=(await s.allDocs())[0]; return {marks:d.marks.length,ink:d.notebook[0].ink.length}"); console.log('saved', saved); assert.ok(saved.marks > 0 && saved.ink > 0);
  // Activity: the welcome does not come back, a page that was read is counted, and the history can be cleared
  assert.equal(await run("return document.querySelector('#hello').hidden"), true);
  await run("document.querySelector('#shelf .open').click()"); await until("document.querySelector('#flow p')", 'the article again'); await wait(900);
  // Two minutes for each page, without waiting for them
  await run("const real=Date.now.bind(Date); window.ahead=0; Date.now=()=>real()+window.ahead; if(document.querySelector('#next').textContent==='Finish') document.querySelector('#prev').click()"); await wait(600);
  await run("window.ahead+=120000; document.querySelector('#next').click()"); await wait(900);
  await run("document.querySelector('#libBtn').click()"); await wait(1200); await tap('Activity'); await wait(900); shot('6a-activity');
  const my = await run("return {sum:document.querySelector('#stats .sum').textContent, bars:document.querySelectorAll('.chart li').length, rows:document.querySelectorAll('.titles li').length, visits:JSON.parse(localStorage.getItem('plainpage-visits'))}"); console.log('activity', my);
  assert.match(my.sum, /min1 reading day$/); assert.equal(await run("return document.querySelector('#nav [aria-current]').textContent"), 'Activity'); assert.equal(my.bars, 7); assert.equal(my.rows, 1); assert.ok(my.visits.length > 0);
  await tap('View history'); await wait(500); shot('6b-history'); assert.equal(await run("return document.querySelectorAll('#stats .rows li').length"), 1); sh('adb shell input keyevent BACK'); await wait(700); assert.ok(await run("return !!document.querySelector('#stats .chart')"), 'Back returns to Activity');
  const had = await run("const s=await import('/store.js'); return (await s.allDocs())[0].pos.pct");
  await tap('Settings'); await tap('Manage history'); await tap('All dates'); await wait(500); shot('6c-clear'); await tap('Clear history'); await wait(900);
  const gone = await run("const s=await import('/store.js'); const d=(await s.allDocs())[0]; return {log:localStorage.getItem('plainpage-log'),pct:d.pos.pct,marks:d.marks.length}"); console.log('cleared', gone); assert.equal(gone.log, '{}'); assert.equal(gone.pct, had); assert.equal(gone.marks, saved.marks);
  sh('adb shell input keyevent BACK'); await wait(900); assert.equal(await run("return document.querySelector('#library').hidden"), false);
  // Remove an article and take it back
  await tap('More about'); await tap('Remove item'); await wait(400); await run("document.querySelector('#sheetbody .btn.danger').click()"); await wait(700); shot('6d-removed'); assert.equal(await run("return document.querySelectorAll('#shelf li').length"), 0); await tap('Undo'); await wait(600); assert.equal(await run("return document.querySelectorAll('#shelf li').length"), 1);
  // Move the library out and in
  const r = await run("const s=await import('/store.js'),t=await import('/transfer.js'); const d=(await s.allDocs())[0], f=await s.getFile(d.id); const u=await t.unpack(t.pack([{doc:d,bytes:f}])); const b=await u.docs[0].bytes(); return s.idOf(b)===d.id"); assert.equal(r, true);
  await tap('Settings'); await tap('Back up or restore'); await tap('Save a backup'); await wait(3500); shot('7-save-library'); assert.match(sh('adb shell dumpsys activity activities | grep -iE "ResumedActivity" || true'), /documentsui/i); sh('adb shell input keyevent BACK'); await wait(1200);
  if (await run("return document.querySelector('#sheet').open")) await run("document.querySelector('#sheet').close()");
} else if (job === 'files') {
  // Open a PDF, save the library, delete the article, bring it back: all through Android's file picker
  shot('8-add'); await press('Add files'); await pickerTap(/^From another app/, '8-pick-pdf'); await until("!document.querySelector('#reader').hidden && document.querySelector('#flow p')", 'PDF from the picker'); console.log('opened through the picker');
  // The open article saves its place a moment later, and would write over a mark made behind its back
  await run("document.querySelector('#libBtn').click()"); await until("!document.querySelector('#library').hidden", 'the library'); await wait(1200);
  await run("const s=await import('/store.js'); const d=(await s.allDocs())[0]; d.marks=[{id:'keep',block:3,s:0,e:9,kind:'key',last:true,note:'my note'}]; await s.putDoc(d); location.reload()"); await wait(2500);
  await tap('Settings'); await tap('Back up or restore'); await wait(700); await press('Save a backup'); await pickerTap(/^save$/i, '9-save'); await wait(3000);
  await run("const s=await import('/store.js'); for (const d of await s.allDocs()) await s.removeDoc(d.id); location.reload()"); await wait(2500);
  await tap('Settings'); await tap('Back up or restore'); await wait(700); await press('Restore a backup'); await pickerTap(/^Plainpage library/, '10-bring-in');
  await until("/1 new item/.test(document.querySelector('#sheetbody').textContent)", 'the backup is checked'); await tap('Restore and combine'); await until("/1 item added/.test(document.querySelector('#sheetbody').textContent)", 'library comes back');
  assert.equal(await run("const s=await import('/store.js'); const d=(await s.allDocs())[0], f=await s.getFile(d.id); return d.marks[0].note+' '+(s.idOf(f)===d.id)"), 'my note true'); shot('11-back'); console.log('library saved and brought back');
  // A whole folder, with a PDF in a folder inside it
  await run("document.querySelector('#sheet').close()"); await tap('Library'); await wait(700); await tap('More options'); await wait(700); shot('12-add-folder'); await press('Add a folder');
  await pickerTap(/^Download$/, '13-pick-download'); await pickerTap(/^Articles$/, '13-pick-folder'); await pickerTap(/^use this folder$/i, '14-use-folder'); await pickerTap(/^allow$/i, '15-allow');
  await until("/Add this folder/.test(document.querySelector('#sheetbody').textContent)", 'the folder is read'); shot('16-folder-found'); assert.match(await run("return document.querySelector('#sheetbody').textContent"), /1 other file will be left out/); await tap('Add 6 files');
  await until("/Import complete/.test(document.querySelector('#sheetbody').textContent)", 'the folder is added'); const said = await run("return document.querySelector('#sheetbody').textContent"); console.log('folder:', said); shot('17-folder-added'); assert.match(said, /5 items added1 duplicate skipped/);
  // A book, a Word file and a Markdown file open like a PDF
  await tap('View library'); await wait(500); assert.deepEqual((await run("const s=await import('/store.js'); return (await s.allDocs()).filter(d=>d.kind).map(d=>d.kind+': '+d.title)")).sort(), ['docx: A Word file', 'epub: A small book', 'md: Notes in Markdown']);
  await run("[...document.querySelectorAll('#shelf li')].find(l=>/A small book/.test(l.textContent)).querySelector('.open').click()"); await until("/Words of the first chapter/.test(document.querySelector('#flow').textContent)", 'the book opens'); shot('18-book');
} else if (job === 'empty') { await run("const s=await import('/store.js'); for (const d of await s.allDocs()) await s.removeDoc(d.id)");
} else { await until("!document.querySelector('#reader').hidden && document.querySelector('#flow p')", 'PDF from another app'); console.log('opened from another app:', await run('return document.title')); }
console.log(job, 'ok'); ws.close();
