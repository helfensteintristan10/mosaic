// Privacy & legal: terms must be accepted (version + time stored), choices are respected, export and delete work.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // every request Mosaic makes to anything but itself
  const outside = []; p.on('request', r => { if (!r.url().startsWith(process.env.BASE)) outside.push(r.url()); });
  await p.route('https://openrouter.ai/**', r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"data":[]}' }));
  await p.goto(process.env.BASE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload();
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('mosaic.v1') || 'null'));
  // 1. the welcome screen blocks until the terms are accepted
  ok(await p.locator('.sheet.gate').isVisible(), 'welcome screen shown on first start');
  await p.keyboard.press('Escape'); await p.mouse.click(5, 5);
  ok(await p.locator('.sheet.gate').isVisible(), 'cannot be closed with Escape or a click outside');
  await p.click('.g-all');
  ok(await p.locator('.gate-err').isVisible() && await p.locator('.sheet.gate').isVisible(), 'buttons refuse until the terms box is ticked');
  await p.locator('details.doc[data-doc="PRIVACY"] summary').click();
  await p.waitForFunction(() => document.querySelector('details.doc[data-doc="PRIVACY"] .doc-body h1')?.textContent.includes('Privacy Policy'));
  ok(await p.locator('details.doc[data-doc="PRIVACY"] table').count() > 0, 'privacy policy readable inside the screen, with its table');
  // 2. "only what's needed" is as easy as "allow", and is respected: no outside requests
  ok(await p.locator('.g-none').isVisible() && await p.locator('.g-all').isVisible(), 'reject and allow are both one click, side by side');
  await p.check('.g-terms'); await p.click('.g-none');
  await p.waitForSelector('.sheet [data-p="openai"]');
  let s = await state();
  ok(s.legal.accepted.version === '2026-12-17' && !isNaN(Date.parse(s.legal.accepted.at)), `acceptance stored: version ${s.legal.accepted.version} at ${s.legal.accepted.at}`);
  ok(s.legal.choices.models === false && s.legal.choices.updates === false, 'choices stored: no optional connections');
  await p.waitForTimeout(6500); // the model check would run 5 s after start
  ok(outside.length === 0, 'nothing contacted outside Mosaic without consent' + (outside.length ? ': ' + outside.join(', ') : ''));
  // 3. allowing it in Settings → Privacy makes the model check run
  await p.click('.sheet .close').catch(() => {}); await p.click('[data-act="settings"]'); await p.click('.sheet [data-tab="privacy"]');
  ok((await p.textContent('.sheet')).includes('version 2026-12-17'), 'Privacy tab shows the accepted version');
  await p.fill('.sheet [data-tab="privacy"]', '').catch(() => {});
  await p.check('.sheet .consent-models');
  s = await state(); ok(s.legal.choices.models === true, 'model checks turned on with a timestamp: ' + s.legal.choices.at);
  await p.evaluate(() => { localStorage.setItem('x', '1'); }); await p.reload();
  ok(!(await p.locator('.sheet.gate').count()), 'returning user is not asked again');
  await p.waitForTimeout(6500);
  ok(outside.some(u => u.startsWith('https://openrouter.ai/')), 'with consent, the model check runs');
  // 4. a new terms version asks again
  await p.addInitScript(() => { // pretend the stored acceptance is for an older version, before the app reads it (once)
    try { if (sessionStorage.oldTerms) return; sessionStorage.oldTerms = 1; const s = JSON.parse(localStorage.getItem('mosaic.v1')); s.legal.accepted.version = '2026-01-01'; localStorage.setItem('mosaic.v1', JSON.stringify(s)); } catch {}
  });
  await p.reload();
  ok((await p.textContent('.sheet.gate h2')).includes('changed'), 'changed terms: asked again ("Our terms have changed")');
  ok(await p.isChecked('.g-models'), 'earlier choices are kept as the starting point');
  await p.check('.g-terms'); await p.click('.g-save');
  await p.waitForSelector('.sheet [data-p="openai"]'); await p.click('.sheet .close'); // first start without keys opens Providers
  // 5. export everything
  await p.click('[data-act="new-chat"]'); await p.locator('.card textarea').first().fill('my secret draft');
  await p.click('[data-act="settings"]'); await p.click('.sheet [data-tab="privacy"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.sheet .p-export')]);
  const data = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  ok(data.canvases[0].cards[0].draft === 'my secret draft' && data.legal.accepted.version === '2026-12-17' && 'providers' in data, 'export contains the workspace, drafts, keys section and the acceptance record');
  // 6. delete everything
  p.once('dialog', d => d.accept()); await p.click('.sheet .p-delete');
  await p.waitForSelector('.sheet.gate');
  s = await state();
  ok(s === null, 'all stored data removed');
  ok(await p.locator('.card').count() === 0, 'app starts fresh, asking for the terms again');
  console.log('errors:', errs.length ? errs : 'none'); if (errs.length) process.exitCode = 1;
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
