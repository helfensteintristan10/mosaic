const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.BASE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.check('.g-terms'); await p.click('.g-none');  await p.click('.sheet .close');
  await p.click('[data-act="new-chat"]'); await p.click('[data-act="new-note"]');
  const cards = p.locator('.card');
  const c2 = await cards.nth(1).boundingBox();
  { const hh = await cards.nth(1).locator('header .title').boundingBox(); await p.mouse.move(hh.x + 5, hh.y + 5); await p.mouse.down(); await p.mouse.move(hh.x + 505, hh.y + 5, { steps: 8 }); await p.mouse.up(); }
  await cards.nth(0).hover(); const port = await cards.nth(0).locator('.port').boundingBox(); const t = await cards.nth(1).boundingBox();
  await p.mouse.move(port.x + 8, port.y + 8); await p.mouse.down(); await p.mouse.move(t.x + 100, t.y + 100, { steps: 8 }); await p.mouse.up();
  ok(await p.locator('#arrow-list .arrow').count() === 1, 'connecting two cards draws one arrow');
  const box1 = await p.locator('#arrow-list .arrow path').boundingBox();
  const h = await cards.nth(1).locator('header .title').boundingBox();
  await p.mouse.move(h.x + 5, h.y + 5); await p.mouse.down(); await p.mouse.move(h.x + 5, h.y + 205, { steps: 6 }); await p.mouse.up();
  const box2 = await p.locator('#arrow-list .arrow path').boundingBox();
  ok(box2.y + box2.height > box1.y + box1.height + 100, 'arrow follows the moved card');
  await cards.nth(1).locator('header .title').dblclick(); await p.keyboard.press('Control+a'); await p.keyboard.type('Inbox'); await p.keyboard.press('Enter');
  await p.click('[data-act="zoom-fit"]'); await p.waitForTimeout(400);
  ok((await p.locator('#arrow-list .arrow title').textContent()).includes('→ Inbox'), 'arrow tooltip follows a rename');
  const pb = await p.locator('#arrow-list .arrow path').boundingBox();
  // click on the drawn line itself: find a point on the path
  const pt = await p.evaluate(() => { const path = document.querySelector('#arrow-list .arrow path'); const l = path.getTotalLength(); const q = path.getPointAtLength(l / 2); const m = path.getScreenCTM(); return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }; });
  await p.mouse.click(pt.x, pt.y);
  ok(await p.locator('#menu:not([hidden])').count() === 1 && (await p.textContent('#menu')).includes('Remove arrow'), 'clicking the arrow opens its menu');
  await p.locator('#menu button', { hasText: 'Remove arrow' }).click();
  ok(await p.locator('#arrow-list .arrow').count() === 0, 'arrow removed');
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
