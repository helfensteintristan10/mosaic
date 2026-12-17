const { chromium } = require('playwright');
const sse = text => text.match(/.{1,6}/gs).map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('https://api.openai.com/v1/chat/completions', async r => { await new Promise(x => setTimeout(x, 1200)); await r.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse('A fairly long answer that streams in slowly.') }); });
  await p.goto(process.env.BASE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.check('.g-terms'); await p.click('.g-none'); 
  await p.fill('.sheet [data-p="openai"] .key', 'sk-test'); await p.fill('.sheet .defmodel', 'gpt-test'); await p.click('.sheet .close');
  await p.click('[data-act="new-chat"]');
  const ta = p.locator('.card .composer textarea');
  // 2: keep typing while the answer finishes
  await ta.fill('first'); await ta.press('Enter');
  await ta.type('next question', { delay: 30 });
  await p.waitForFunction(() => !document.querySelector('.card.busy'), null, { timeout: 15000 });
  await p.keyboard.type(' still typing');
  ok(await ta.inputValue() === 'next question still typing', 'focus stays in the box when the answer finishes: ' + await ta.inputValue());
  // 1: send later clears the box for good
  await ta.fill('remind me'); await p.locator('.card .later').click(); await p.fill('.sheet input', '1h'); await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  ok(await p.locator('.card .composer textarea').inputValue() === '', 'send later leaves the box empty');
  // 3: ctrl+wheel with a mouse notch zooms gently
  await p.mouse.move(700, 400); await p.keyboard.down('Control'); await p.mouse.wheel(0, 100); await p.keyboard.up('Control');
  await p.waitForTimeout(200);
  ok(await p.textContent('#zoom-label') === '86%', 'ctrl+wheel notch: 100% → ' + await p.textContent('#zoom-label'));
  // 4: after importing the same workspace, dragging a widget is still saved
  await p.click('[data-act="w-calendar"]'); await p.waitForTimeout(300);
  const data = await p.evaluate(() => localStorage.getItem('mosaic.v1'));
  await p.click('[data-act="settings"]'); await p.click('.sheet [data-tab="data"]');
  p.once('dialog', d => d.accept()); const imp = await p.$('.sheet input.imp');
  await imp.setInputFiles({ name: 'ws.json', mimeType: 'application/json', buffer: Buffer.from(data) });
  await p.waitForTimeout(600); await p.keyboard.press('Escape');
  const hdr = await p.locator('.card.type-html header .title').boundingBox();
  await p.mouse.move(hdr.x + 5, hdr.y + 5); await p.mouse.down(); await p.mouse.move(hdr.x + 205, hdr.y + 105, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(400);
  const before = JSON.parse(data).canvases[0].cards.find(c => c.type === 'html').x;
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem('mosaic.v1')).canvases[0].cards.find(c => c.type === 'html').x);
  ok(Math.abs(after - before) > 100, `widget drag saved after import (x ${before} → ${after})`);
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
