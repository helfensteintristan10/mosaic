const { chromium } = require('playwright');
const sse = text => text.match(/.{1,40}/gs).map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.__sounds = 0; const O = window.AudioContext; window.AudioContext = class extends O { createBufferSource() { window.__sounds++; return super.createBufferSource(); } createOscillator() { window.__sounds++; return super.createOscillator(); } }; });
  await p.route('https://api.openai.com/v1/chat/completions', async r => {
    const body = JSON.parse(r.request().postData()); const last = body.messages.at(-1).content;
    const reply = body.messages[0].content.startsWith('You build small widgets') ? 'Sure:\n```html\n<div id="x">Water: 0/8</div><button onclick="x.textContent=\'Water: 1/8\'">+</button>\n```' : last.includes('login') ? 'Here is the fix\n```js\nfunction login(){}\n```' : 'Here is a palette: #fff #000 and a logo idea';
    await r.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse(reply) });
  });
  await p.goto(process.env.BASE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.check('.g-terms'); await p.click('.g-none'); 
  await p.fill('.sheet [data-p="openai"] .key', 'sk-test'); await p.fill('.sheet .defmodel', 'gpt-test'); await p.click('.sheet .close');
  const send = async (i, text) => { const t = p.locator('.card.type-chat').nth(i).locator('.composer textarea'); await t.fill(text); await t.press('Enter'); };
  // three chats + a live card
  await p.click('[data-act="new-chat"]'); await send(0, 'Fix the login bug in the backend');
  await p.click('[data-act="new-chat"]'); await send(1, 'Design a color palette and logo');
  await p.click('[data-act="new-chat"]'); await send(2, 'Refactor the API code');
  await p.click('[data-act="w-calendar"]');
  await p.waitForTimeout(800);
  // draft survives a redraw, and the live card doesn't reload
  const chat0 = p.locator('.card.type-chat').nth(0).locator('.composer textarea');
  await chat0.fill('half-written draft');
  await p.evaluate(() => { document.querySelector('.card.type-html iframe').dataset.marker = '1'; });
  await p.click('[data-act="w-clock"]'); await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  ok(await p.locator('.card.type-chat').nth(0).locator('.composer textarea').inputValue() === 'half-written draft', 'draft kept after the canvas redraws');
  ok(await p.evaluate(() => !!document.querySelector('.card.type-html iframe[data-marker]')), 'live card not reloaded when another card is added');
  // drag a chat across the live card: the drag must not get stuck over the iframe
  const html = await p.locator('.card.type-html').first().boundingBox();
  const h0 = p.locator('.card.type-chat').nth(0).locator('header .title');
  const hb = await h0.boundingBox(); const before = await p.evaluate(() => JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards[0].x);
  await p.mouse.move(hb.x + 5, hb.y + 5); await p.mouse.down();
  for (let i = 1; i <= 20; i++) await p.mouse.move(hb.x + 5 + (html.x + html.width / 2 - hb.x) * i / 20, hb.y + 5 + (html.y + html.height / 2 - hb.y) * i / 20);
  await p.mouse.move(html.x + html.width / 2 + 60, html.y + html.height / 2 + 40, { steps: 5 });
  await p.mouse.up(); await p.waitForTimeout(400);
  const moved = await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards[0]; return c.x; });
  ok(Math.abs(moved - before) > 50, `card dragged across a live card (x ${before} → ${moved})`);
  ok(await p.evaluate(() => !document.body.classList.contains('dragging')), 'drag state cleared');
  // dragged card is in front
  ok(await p.evaluate(() => { const id = JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards[0].id; const z = [...document.querySelectorAll('.card')].map(e => [e.dataset.id, +e.style.zIndex || 0]); const mine = z.find(x => x[0] === id)[1]; return mine > 0 && z.every(x => x[0] === id || x[1] < mine); }), 'touched card comes to the front');
  // resize from the left edge
  const card1 = p.locator('.card.type-chat').nth(1); const bb = await card1.boundingBox();
  const w = await card1.locator('.rs-w').boundingBox();
  await p.mouse.move(w.x + 4, w.y + 20); await p.mouse.down(); await p.mouse.move(w.x - 96, w.y + 20, { steps: 6 }); await p.mouse.up();
  const bb2 = await card1.boundingBox();
  ok(bb2.width > bb.width + 60 && bb2.x < bb.x - 60, `left-edge resize (width ${Math.round(bb.width)} → ${Math.round(bb2.width)})`);
  // zoom far out
  for (let i = 0; i < 40; i++) await p.click('[data-act="zoom-out"]');
  await p.waitForTimeout(400);
  ok(await p.textContent('#zoom-label') === '5%', 'zoom out to 5% (was 15%): ' + await p.textContent('#zoom-label'));
  await p.click('[data-act="zoom-fit"]'); await p.waitForTimeout(400);
  // organize
  await p.click('[data-act="organize"]'); await p.waitForTimeout(900);
  const labels = await p.$$eval('.group-tag', ls => ls.map(l => l.textContent.trim()));
  ok(labels.some(l => l.startsWith('Code 2')) && labels.some(l => l.startsWith('Design')) && labels.some(l => l.startsWith('Widgets 2')), 'groups: ' + labels.join(' | '));
  const toastText = await p.textContent('#toast');
  ok(/Sorted 5 cards/.test(toastText) && /Undo/.test(toastText), 'toast with Undo: ' + toastText.trim().slice(0, 90));
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'mosaic-organized.png') });
  const pos1 = await p.evaluate(() => JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards.map(c => c.x + ',' + c.y).join(' '));
  await p.click('#toast button'); await p.waitForTimeout(900);
  const pos2 = await p.evaluate(() => JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards.map(c => c.x + ',' + c.y).join(' '));
  ok(pos1 !== pos2 && (await p.$$('.group-tag')).length === 0, 'Undo puts cards back and removes labels');
  // typing sound
  await p.click('[data-act="settings"]'); await p.click('.sheet [data-tab="appearance"]');
  await p.selectOption('.sheet .tsound', 'smooth'); await p.click('.sheet .close');
  const s0 = await p.evaluate(() => window.__sounds);
  await p.locator('.card.type-chat').nth(1).locator('.composer textarea').type('hey there', { delay: 60 });
  const s1 = await p.evaluate(() => window.__sounds);
  ok(s1 > s0 + 8, `typing makes sounds (${s1 - s0} sound parts for 9 keys)`);
  await p.keyboard.press('Control+k'); await p.keyboard.press('Escape');
  ok(await p.evaluate(() => window.__sounds) === s1, 'shortcuts make no sound');
  // widget designer
  await p.click('[data-act="w-design"]');
  await p.fill('.sheet .wd-ask', 'A water tracker with 8 glasses'); await p.click('.sheet .wd-build');
  await p.waitForFunction(() => document.querySelector('.sheet .wd-status').textContent.startsWith('Done'), null, { timeout: 10000 });
  ok((await p.inputValue('.sheet .wd-name')) === 'A water tracker with 8 glasses', 'name filled from the description');
  const prev = p.frameLocator('.sheet .wd-prev'); await prev.locator('button').click();
  ok((await prev.locator('#x').textContent()) === 'Water: 1/8', 'preview works');
  await p.fill('.sheet .wd-name', 'Water'); await p.click('.sheet .wd-add');
  await p.waitForTimeout(300);
  ok(await p.locator('#my-widgets .mine').count() === 1 && (await p.textContent('#my-widgets')).includes('Water'), 'saved under Widgets in the sidebar');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards.some(c => c.title === 'Water' && c.widget)), 'added to the canvas as a widget');
  await p.click('#my-widgets .w-edit'); ok((await p.inputValue('.sheet .wd-code')).includes('Water: 0/8'), 'edit opens the saved widget');
  await p.click('.sheet .wd-cancel');
  await p.click('[data-act="goals"]'); ok(!(await p.evaluate(() => document.querySelector('.sheet').classList.contains('wide'))), 'other dialogs are normal width again');
  await p.keyboard.press('Escape');
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
