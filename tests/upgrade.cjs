// Automatic model upgrades: a newer model of the same kind replaces the old one; pinned chats and other kinds stay.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const json = body => ({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  let catalog = ['openai/gpt-6.3-astra', 'anthropic/claude-opus-5.5'];
  await p.route('https://openrouter.ai/api/v1/models', r => r.fulfill(json({ data: catalog.map(id => ({ id })) })));
  await p.route('https://api.openai.com/v1/models', r => r.fulfill(json({ data: ['gpt-6.3-astra', 'gpt-6.4-astra', 'gpt-6.4-astra-mini', 'gpt-6.2-sol'].map(id => ({ id })) })));
  await p.goto(process.env.BASE + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.check('.g-terms'); await p.click('.g-none'); 
  await p.fill('.sheet [data-p="openai"] .key', 'sk-test'); await p.fill('.sheet .defmodel', 'gpt-6.3-astra');
  await p.click('.sheet .close');
  await p.click('[data-act="new-chat"]'); await p.click('[data-act="new-chat"]');
  await p.locator('.card').nth(1).locator('.opts').click(); await p.locator('.card').nth(1).locator('.pin').check();
  await p.locator('#quick-agents button').first().click(); // GPT-6.3 Astra through the ChatGPT subscription (codex)
  await p.click('[data-act="settings"]'); await p.click('.sheet .upg-now'); await p.waitForTimeout(800);
  const st = () => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('mosaic.v1')); return { chats: s.canvases[0].cards.map(c => c.model), def: s.settings.defaultModel, quick: s.settings.quickAgents[0] }; });
  let s = await st();
  ok(s.chats[0] === 'gpt-6.4-astra' && s.chats[1] === 'gpt-6.3-astra', 'chat upgraded, pinned chat kept: ' + s.chats.join(', '));
  ok(s.def === 'gpt-6.4-astra', 'default model upgraded');
  ok(s.quick.model === 'codex:gpt-6.3-astra' && s.chats[2] === 'codex:gpt-6.3-astra', 'subscription stays until OpenRouter lists a newer one');
  ok((await p.textContent('#toast')).includes('gpt-6.3-astra → gpt-6.4-astra'), 'tells you what changed');
  catalog = ['openai/gpt-6.4-astra', 'openai/gpt-6.4-astra-mini', 'anthropic/claude-opus-5.5'];
  await p.click('.sheet .upg-now'); await p.waitForTimeout(800);
  s = await st();
  ok(s.quick.model === 'codex:gpt-6.4-astra' && s.quick.label === 'GPT-6.4 Astra' && s.chats[2] === 'codex:gpt-6.4-astra', `subscription upgraded: ${s.quick.label} (${s.quick.model})`);
  ok((await p.textContent('#quick-agents')).includes('GPT-6.4 Astra'), 'sidebar button renamed');
  await p.click('.sheet .upg-now'); await p.waitForTimeout(800);
  ok((await p.textContent('#toast')).includes('newest versions'), 'nothing newer: says so');
  console.log('errors:', errs.length ? errs : 'none'); if (errs.length) process.exitCode = 1;
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
