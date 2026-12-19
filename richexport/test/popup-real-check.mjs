// The real-extension check for the popup. Loads this checkout unpacked in headless Chromium (muted,
// never a visible window), opens a locally served ChatGPT conversation so the content script
// connects, opens the popup page through the extension's own detached-window path, captures Export,
// Options and Activity in light and dark, renders the design round's popup at the same size and
// writes the two side by side, then measures Options overflow the way richos-hq round 160.1's
// build/measure-overflow.mjs does (real scrollbars; .body, .popup and the document).
//   node test/popup-real-check.mjs <design round dir> <output dir>
// Exits 1 on overflow or a console error. Not part of npm test: it needs Playwright's Chromium,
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
  console.log('console errors', errors.length ? errors : 'none');
  if (errors.length) code = 1;
  await ref.context().browser().close();
} finally {
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
process.exit(code);
