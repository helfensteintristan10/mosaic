// Narrow windows: the ☰ menu opens and closes, quick agents close it, canvas-only hides ☰, focus leaves room for ☰.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 640, height: 800 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.BASE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.check('.g-terms'); await p.click('.g-none');  await p.click('.sheet .close');
  const open = () => p.evaluate(() => document.body.classList.contains('nav-open'));
  await p.click('#nav-btn'); await p.waitForTimeout(250);
  ok(await open() && await p.locator('[data-act="new-chat"]').isVisible(), '☰ opens the sidebar');
  await p.click('[data-act="new-chat"]'); ok(!(await open()) && await p.locator('.card').count() === 1, 'picking an item closes it');
  await p.click('#nav-btn'); await p.waitForTimeout(250); await p.locator('#quick-agents button').first().click();
  ok(!(await open()) && await p.locator('.card').count() === 2, 'a quick agent closes it too');
  await p.click('#nav-btn'); await p.waitForTimeout(250); await p.mouse.click(600, 500);
  ok(!(await open()), 'clicking the canvas closes it');
  await p.locator('.card').first().locator('.max').click();
  const nav = await p.locator('#nav-btn').boundingBox(), title = await p.locator('#focus-layer .card .title').boundingBox();
  ok(title.y >= nav.y + nav.height, 'a focused card starts below ☰');
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+Backslash');
  ok(!(await p.locator('#nav-btn').isVisible()), 'canvas-only mode hides ☰');
  await p.setViewportSize({ width: 1300, height: 800 }); await p.keyboard.press('Control+Backslash');
  ok(await p.locator('#sidebar').isVisible() && !(await p.locator('#nav-btn').isVisible()), 'wide window: normal sidebar, no ☰');
  console.log('errors:', errs.length ? errs : 'none'); if (errs.length) process.exitCode = 1;
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
