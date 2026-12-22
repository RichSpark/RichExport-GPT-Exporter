// The real-extension check for the popup. Loads this checkout unpacked in headless Chromium (muted,
// never a visible window), opens a locally served ChatGPT conversation so the content script
// connects, opens the popup page through the extension's own detached-window path, captures Export,
// Options and Activity in light and dark, renders the design round's popup at the same size and
// writes the two side by side, then measures Options overflow the way richos-hq round 160.1's
// build/measure-overflow.mjs does (real scrollbars; .body, .popup and the document). Last, it seeds a
// finished export in the profile's job store and opens the popup twice: the first opening must show
// the finished export, the reopened one the summary (#have) with the exported count. An export that
// finishes while Activity is on screen must be shown on the next opening, and a partial export must
// offer "Export the remaining N" on every opening.
//   node test/popup-real-check.mjs <design round dir> <output dir>
// Exits 1 on overflow, a console error or a finished export shown at the wrong time. Not part of npm test: it needs Playwright's Chromium,
// found through PLAYWRIGHT_CORE or the Homebrew @playwright/cli install.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_CORE || '/opt/homebrew/lib/node_modules/@playwright/cli/node_modules/playwright-core');

const EXT = fileURLToPath(new URL('../extension/', import.meta.url));
const [ROUND, OUT] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(OUT, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'richexport-profile-'));
const errors = [];
const ctx = await pw.chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, deviceScaleFactor: 2, viewport: { width: 400, height: 600 },
  // Extensions need the full Chromium (the headless shell cannot load them): headless, muted and with
  // its notification bridge off, so nothing appears on this machine's screen.
  args: ['--headless=new', '--mute-audio', '--disable-notifications', '--disable-features=NativeNotifications,SystemNotifications',
    `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  ignoreDefaultArgs: ['--hide-scrollbars'],
});
console.log('browser pid', ctx.browser()?.process?.()?.pid ?? '(persistent context)');
let code = 0;
try {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
  console.log('extension', id, manifest.name, manifest.version, JSON.stringify(manifest.action.default_icon));

  // Seed what a returning user has: 1,284 chats exported two hours ago, the folder they chose.
  await sw.evaluate(async () => {
    const exportedConversations = {};
    for (let i = 0; i < 1284; i++) exportedConversations['c' + i] = { updateTime: 1, exportedAt: 1 };
    await chrome.storage.local.set({
      gpt_exporter_sync_data: { exportedConversations, lastSyncTime: new Date(Date.now() - 2 * 3600e3).toISOString() },
      gpt_exporter_settings: { downloadFolder: 'GPT-Exports', exportLimit: 0, includeAboveBranchedFrom: false },
    });
  });

  // A ChatGPT conversation tab, served locally so nothing leaves the machine; the content script loads on it.
  await ctx.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>ChatGPT</title><p>fixture</p>' }));
  const chat = await ctx.newPage();
  const loaded = chat.waitForEvent('console', { predicate: (m) => m.text().includes('Content script loaded'), timeout: 15000 });
  await chat.goto('https://chatgpt.com/c/6761c3f0-0000-4000-8000-000000000000');
  await loaded;

  // The popup page, opened the way its own "Keep open in its own window" button opens it.
  const popupUrl = `chrome-extension://${id}/popup/popup.html`;
  const opened = ctx.waitForEvent('page', { predicate: (p) => p.url() === popupUrl });
  await sw.evaluate((url) => chrome.windows.create({ url, type: 'popup', width: 400, height: 600 }), popupUrl);
  const page = await opened;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 400, height: 600 });
  await page.waitForFunction(() => document.getElementById('connText').textContent === 'Connected', null, { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('btnCurrent').disabled, null, { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  const frame = await page.evaluate(() => document.documentElement.dataset.frame);
  console.log('popup frame', frame);

  const ref = await (await pw.chromium.launch({ args: ['--mute-audio'], ignoreDefaultArgs: ['--hide-scrollbars'] }))
    .newPage({ viewport: { width: 400, height: 600 }, deviceScaleFactor: 2 });

  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await page.waitForTimeout(150);
    for (const view of ['export', 'options', 'activity']) {
      await page.click(`.tab[data-view="${view}"]`);
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(OUT, `real-${view}-${theme}.png`) });
      await ref.goto(`file://${ROUND}/popup/popup.html?theme=${theme}&state=idle&frame=${frame}`);
      await ref.waitForTimeout(300);
      await ref.click(`.tab[data-view="${view}"]`);
      await ref.waitForTimeout(150);
      await ref.screenshot({ path: path.join(OUT, `round-${view}-${theme}.png`) });
      const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(OUT, f)).toString('base64');
      const sheet = await ref.context().browser().newPage({ viewport: { width: 840, height: 600 }, deviceScaleFactor: 2 });
      await sheet.setContent(`<body style="margin:0;display:flex;gap:40px;background:#808080"><img width="400" src="${img(`real-${view}-${theme}.png`)}"><img width="400" src="${img(`round-${view}-${theme}.png`)}"></body>`);
      await sheet.screenshot({ path: path.join(OUT, `side-${view}-${theme}.png`) });
      await sheet.close();
    }
    // Options overflow, as round 160.1 measures it: .body, .popup and the document, real scrollbars,
    // in this frame and with the toolbar popup's frame applied to the same page.
    await page.click('.tab[data-view="options"]');
    for (const f of [frame, 'popup']) {
      const m = await page.evaluate((f) => {
        document.documentElement.dataset.frame = f;
        const d = document.documentElement, b = document.getElementById('body'), p = document.querySelector('.popup');
        const r = { body: [b.scrollWidth, b.clientWidth, b.scrollHeight > b.clientHeight], popup: [p.scrollWidth, p.clientWidth], doc: [d.scrollWidth, d.clientWidth] };
        return r;
      }, f);
      const bad = Object.entries(m).filter(([, [sw, cw]]) => sw > cw);
      console.log(`overflow ${theme} options frame=${f}: ${JSON.stringify(m)} -> ${bad.length ? 'OVERFLOW ' + bad.map((b) => b[0]).join(',') : 'none'}`);
      if (bad.length) code = 1;
    }
    await page.evaluate((f) => { document.documentElement.dataset.frame = f; }, frame);
  }

  // The badge colors as the worker sets them.
  const badge = await sw.evaluate(async () => ({ text: await chrome.action.getBadgeText({}),
    hasTextColor: typeof chrome.action.setBadgeTextColor === 'function' }));
  console.log('badge api', JSON.stringify(badge));

  const imgs = await page.evaluate(() => [...document.images].map((i) => [i.src.split('/').pop(), i.naturalWidth, i.getBoundingClientRect().height]));
  const fonts = await page.evaluate(() => [...document.fonts].map((f) => `${f.family}:${f.status}`));
  const minFont = await page.evaluate(() => {
    const sizes = {};
    for (const el of document.querySelectorAll('body *')) {
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || el.closest('.hidden')) continue;
      const s = parseFloat(cs.fontSize);
      const key = el.closest('[data-skippable]') ? 'skippable' : 'readable';
      sizes[key] = Math.min(sizes[key] ?? 99, s);
    }
    return sizes;
  });
  console.log('images', JSON.stringify(imgs), 'fonts', fonts.join(' '), 'smallest text', JSON.stringify(minFont));

  // A finished export, as the worker keeps it in its job store: shown once, then the summary.
  await page.close();
  const seed = (job) => sw.evaluate((job) => new Promise((resolve, reject) => {
    const request = indexedDB.open('gpt-exporter-jobs', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('jobs', 'readwrite');
      const at = Date.now() - 2 * 3600e3;
      tx.objectStore('jobs').put({
        kind: 'all', formats: { markdown: true, json: false }, folder: 'GPT-Exports', limit: 0,
        status: 'complete', phase: 'complete', fetched: 1284, cursor: 1284, total: 1284, saved: 1284, exceptions: [],
        results: [{ type: 'zip', filename: 'ChatGPT_Export_realchec.zip' }], error: null, metaSaved: false,
        events: [{ id: job.id + '-done', at, type: 'success', message: `Export ${job.id} ended.` }],
        rate: { level: 0, consecutive429: 0, successes: 0, spacingMs: 6100, nextRequestAt: 0, cooldownUntil: 0, recovering: false, pacingPolicyVersion: 1 },
        ...job,
      }, 'active');
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), job);
  await seed({ id: 'real-check-finished' });
  const openPopup = async (jobId = 'real-check-finished') => {
    const next = ctx.waitForEvent('page', { predicate: (p) => p.url() === popupUrl });
    await sw.evaluate((url) => chrome.windows.create({ url, type: 'popup', width: 400, height: 600 }), popupUrl);
    const p = await next;
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', (e) => errors.push(e.message));
    await p.setViewportSize({ width: 400, height: 600 });
    await p.emulateMedia({ colorScheme: 'light' });
    // The export state has reached the popup once its finished job is in the Activity log.
    await p.waitForFunction((id) => document.getElementById('log').textContent.includes(`Export ${id} ended.`), jobId, { timeout: 15000 });
    await p.waitForFunction(() => document.getElementById('haveN').textContent !== '—', null, { timeout: 15000 });
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  const shown = (p) => p.evaluate(() => {
    const visible = (id) => !document.getElementById(id).closest('.hidden') && document.getElementById(id).getBoundingClientRect().height > 0;
    return { job: visible('job'), jobTitle: document.getElementById('jobTitle').textContent, have: visible('have'),
      resume: visible('btnResume') && document.getElementById('btnResume').textContent, starts: visible('starts'),
      haveN: document.getElementById('haveN').textContent, haveWhen: document.getElementById('haveWhen').textContent };
  });
  const first = await openPopup();
  const once = await shown(first);
  await first.screenshot({ path: path.join(OUT, 'real-finished-first-light.png') });
  await first.close();
  const again = await openPopup();
  const later = await shown(again);
  await again.screenshot({ path: path.join(OUT, 'real-finished-reopened-light.png') });
  await again.close();
  console.log('finished export, first opening', JSON.stringify(once));
  console.log('finished export, reopened', JSON.stringify(later));
  if (!once.job || once.jobTitle !== 'Export complete' || once.have) { console.log('FAIL: the first opening does not show the finished export'); code = 1; }
  if (later.job || !later.have || later.haveN !== '1,284') { console.log('FAIL: the reopened popup does not show the summary with 1,284 chats exported'); code = 1; }

  // An export that finishes while Activity is on screen: its card was never seen, so the next opening shows it.
  const away = await openPopup();
  await away.click('.tab[data-view="activity"]');
  await seed({ id: 'real-check-hidden' });
  await away.evaluate(() => checkExportState());
  await away.waitForFunction(() => document.getElementById('log').textContent.includes('Export real-check-hidden ended.'), null, { timeout: 15000 });
  const marked = await away.evaluate(async () => (await chrome.storage.local.get('richexport_finished_shown')).richexport_finished_shown);
  await away.close();
  const seen = await openPopup('real-check-hidden');
  const afterAway = await shown(seen);
  await seen.screenshot({ path: path.join(OUT, 'real-finished-after-activity-light.png') });
  await seen.close();
  console.log('finished on Activity, marked as shown', JSON.stringify(marked), 'next opening', JSON.stringify(afterAway));
  if (marked === 'real-check-hidden' || !afterAway.job || afterAway.jobTitle !== 'Export complete') {
    console.log('FAIL: an export that finished while Activity was on screen is not shown on the next opening'); code = 1;
  }

  // A partial export: "Export the remaining N" stays on every opening, beside the three exports.
  await seed({ id: 'real-check-partial', status: 'partial', phase: 'partial', finishEarly: true, fetched: 284, cursor: 284, total: 1284, saved: 284 });
  for (const opening of ['first', 'reopened']) {
    const p = await openPopup('real-check-partial');
    const state = await shown(p);
    await p.screenshot({ path: path.join(OUT, `real-partial-${opening}-light.png`) });
    await p.close();
    console.log(`partial export, ${opening}`, JSON.stringify(state));
    if (!state.job || state.jobTitle !== 'Part of your export is saved' || state.resume !== 'Export the remaining 1,000' || !state.starts) {
      console.log(`FAIL: the ${opening} popup does not offer Export the remaining 1,000`); code = 1;
    }
  }

  console.log('console errors', errors.length ? errors : 'none');
  if (errors.length) code = 1;
  await ref.context().browser().close();
} finally {
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
process.exit(code);
