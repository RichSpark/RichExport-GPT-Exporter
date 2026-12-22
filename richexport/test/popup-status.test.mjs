import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../extension/popup/popup.js', import.meta.url), 'utf8');

function element() {
    const classes = new Set(['hidden']);
    let text = '';
    const el = { value: '', checked: false, disabled: false, title: '', dataset: {}, style: {}, children: [], attributes: {},
        get textContent() { return text || this.children.map(c => c.textContent).join(' '); },
        set textContent(value) { text = String(value); this.children = []; },
        classList: {
            add(...names) { names.forEach(n => classes.add(n)); },
            remove(...names) { names.forEach(n => classes.delete(n)); },
            contains: name => classes.has(name),
            toggle(name, enabled) { if (enabled ?? !classes.has(name)) classes.add(name); else classes.delete(name); }
        },
        append(...nodes) { this.children.push(...nodes); }, appendChild(child) { this.children.push(child); },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        addEventListener(name, callback) { (this.listeners ||= {})[name] = callback; },
        click() { return this.listeners?.click?.({ target: this }); },
        change() { return this.listeners?.change?.({ target: this }); },
        closest() { return null; }, querySelector() { return this; }
    };
    return el;
}
function fixture(state, connection = { connected: true }, availability = { available: true, conversationId: 'chat' },
    { stored = {}, stats = { totalExported: 0 }, storage: shared } = {}) {
    const elements = new Map();
    const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
    const intervals = [], listeners = [], sent = [], storage = shared ?? { gpt_exporter_settings: stored };
    let initialize, click;
    const response = message => ({
        checkConnection: connection, getCurrentConversationTarget: availability,
        getStats: stats, getExportState: state, clearHistory: { success: true }
    })[message.action] ?? { success: true };
    const documentElement = element();
    const context = vm.createContext({
        console: { log() {}, error() {} }, Date, String, Number, Math, Set, Promise,
        document: {
            documentElement, getElementById: get, createElement: element, querySelectorAll: () => [],
            addEventListener(name, callback) { if (name === 'DOMContentLoaded') initialize = callback; if (name === 'click') click = callback; }
        },
        matchMedia: () => ({ matches: true, addEventListener() {} }),
        window: { innerWidth: 400, close() {} },
        setInterval: fn => intervals.push(fn), setTimeout() {}, clearTimeout() {},
        confirm: () => { throw new Error('The popup must not use a browser confirm'); },
        alert: () => { throw new Error('The popup must not use a browser alert'); },
        chrome: {
            storage: { local: {
                async get(key) { return { [key]: storage[key] }; },
                async set(values) { Object.assign(storage, structuredClone(values)); }
            } },
            tabs: { async getCurrent() { return undefined; } },
            windows: { create() {} },
            runtime: {
                getURL: path => `chrome-extension://fixture/${path}`,
                onMessage: { addListener: fn => listeners.push(fn) },
                sendMessage(message, callback) {
                    sent.push(message);
                    const result = response(message);
                    if (callback) { queueMicrotask(() => callback(result)); return; }
                    return Promise.resolve(result);
                }
            }
        }
    });
    vm.runInContext(source, context);
    const logEntries = () => get('log').children.map(li => ({ type: li.dataset.type, text: li.children[1].textContent }));
    return { get, initialize: () => initialize(), intervals, sent, storage, documentElement, logEntries,
        hidden: id => get(id).classList.contains('hidden'),
        show: view => click({ target: { closest: () => ({ dataset: { view } }) } }),
        update(next) { listeners[0]({ type: 'progress', ...next }); }
    };
}
const base = { isRunning: true, status: 'cooldown', phase: 'cooldown', fetched: 216, pending: 2299, total: 2515,
    saved: 0, failed: 0, error: 'ChatGPT rate limit. Progress is saved.', resumeAt: Date.now() + 120_000,
    retryLevel: 2, canResume: false, canDiscard: true, canCancel: true };

test('reopening the normal popup restores a visible throttle warning, counts and retry time', async () => {
    const f = fixture(base);
    await f.initialize();
    assert.equal(f.hidden('job'), false);
    assert.equal(f.get('job').dataset.status, 'cooldown');
    assert.equal(f.get('job').dataset.tone, 'attention');
    assert.equal(f.get('jobTitle').textContent, 'ChatGPT asked for a pause');
    assert.equal(f.get('jobStep').textContent, 'Step 2 of 4 · rate limit');
    assert.equal(f.get('jobCount').textContent, '216 of 2,515');
    assert.match(f.get('jobFacts').textContent, /Fetched 216 Waiting 2,299 Saved 0/);
    assert.match(f.get('jobWait').textContent, /^Resuming in (2 minutes|1 minute 59 seconds)$/);
    assert.equal(f.hidden('starts'), true, 'The three exports are replaced by the running export');
    assert.equal(f.get('btnAll').disabled, true);
    assert.ok(f.logEntries().some(entry => entry.type === 'warning' && /ChatGPT asked for a pause/.test(entry.text)));
});

test('an exhausted retry becomes a persistent visible error with Resume and Cancel', async () => {
    const paused = { ...base, isRunning: false, status: 'paused', phase: 'paused', failed: 1,
        error: 'Rate limit persists. Progress is saved. Resume later.', canResume: true };
    const f = fixture(paused);
    await f.initialize();
    assert.equal(f.get('job').dataset.status, 'paused');
    assert.equal(f.get('job').dataset.tone, 'danger');
    assert.equal(f.get('jobTitle').textContent, 'Export stopped');
    assert.equal(f.get('jobMsg').textContent, paused.error);
    assert.equal(f.hidden('btnResume'), false);
    assert.equal(f.get('btnResume').textContent, 'Resume');
    assert.equal(f.hidden('btnCancel'), false);
    assert.equal(f.get('btnAll').disabled, true);
    assert.ok(f.logEntries().some(entry => entry.type === 'error' && /Resume later/.test(entry.text)));
});

test('live worker messages surface errors without DevTools and ordinary polling does not flood logs', async () => {
    const f = fixture({ ...base, status: 'running', phase: 'fetching_conversations', error: null });
    await f.initialize();
    f.update(base);
    const count = f.logEntries().length;
    f.update(base); f.update(base);
    assert.equal(f.logEntries().length, count);
    assert.equal(f.get('job').dataset.status, 'cooldown');
    f.update({ ...base, status: 'paused', phase: 'paused', isRunning: false, failed: 1, error: 'Disk full', canResume: true });
    assert.equal(f.get('jobMsg').textContent, 'Disk full');
});

test('reopening after recovery shows saved warnings with their original event times', async () => {
    const at = Date.now() - 3600_000;
    const f = fixture({ ...base, isRunning: false, status: 'complete', phase: 'complete', error: null,
        fetched: 2515, pending: 0, saved: 2515,
        events: [{ id: 'warning-1', type: 'warning', at, message: 'Earlier ChatGPT rate limit. Backoff stage 2.' }] });
    await f.initialize();
    assert.equal(f.logEntries()[0].text, 'Earlier ChatGPT rate limit. Backoff stage 2.', 'Older events sort first');
    assert.equal(f.get('jobTitle').textContent, 'Export complete');
    assert.equal(f.get('jobMsg').textContent, '2,515 chats saved to Downloads.');
    assert.equal(f.hidden('jobBar'), true);
    const count = f.logEntries().length;
    f.intervals[0]();
    assert.equal(f.logEntries().length, count, 'Repainting completion must not flood the log');
});

test('a failed worker connection is never labeled as a ChatGPT logout', async () => {
    const detail = 'No response from background script';
    const f = fixture({ isRunning: false, phase: null }, { error: detail });
    await f.initialize();
    assert.equal(f.get('connText').textContent, 'Not connected');
    assert.equal(f.get('conn').dataset.conn, 'disconnected');
    assert.equal(f.get('conn').title, detail);
    assert.equal(f.hidden('noConn'), false);
    assert.equal(f.get('noConnReason').textContent, detail);
    assert.ok(f.logEntries().some(e => e.type === 'error' && e.text.includes(detail)));
    assert.ok(f.logEntries().every(e => !/please log in/i.test(e.text)));
    assert.equal(f.get('btnAll').disabled, true);
});

test('an absent ChatGPT tab says what to do, keeps its actual error and Check again connects', async () => {
    const detail = 'No ChatGPT tab found. Please open chatgpt.com first.';
    const connection = { error: detail };
    const f = fixture({ isRunning: false, phase: null }, connection);
    await f.initialize();
    assert.equal(f.get('connText').textContent, 'Not connected');
    assert.equal(f.get('conn').title, detail);
    assert.match(f.get('noConnReason').textContent, /Open chatgpt\.com, sign in and check again/);
    delete connection.error; connection.connected = true;
    await f.get('btnRetryConn').click();
    assert.equal(f.get('connText').textContent, 'Connected');
    assert.equal(f.hidden('noConn'), true);
    assert.equal(f.get('btnAll').disabled, false);
});

test('Cancel remains available for paused Export everything while Pause is a separate control', async () => {
    const f = fixture({ ...base, isRunning: false, status: 'paused', phase: 'paused', canResume: true });
    await f.initialize();
    assert.equal(f.hidden('btnCancel'), false);
    assert.equal(f.get('btnCancel').disabled, false);
    assert.equal(f.hidden('btnPause'), true);
    f.update({ ...base, status: 'running', phase: 'fetching_list', listed: 112, listingComplete: false, activity: 'Listing conversations from item 113' });
    assert.equal(f.hidden('btnPause'), false);
    assert.equal(f.get('jobCount').textContent, '112 found');
    assert.equal(f.get('jobTitle').textContent, 'Finding your chats');
    f.update({ ...base, status: 'waiting', phase: 'waiting', listed: 112, listingComplete: false, activity: 'Listing conversations from item 113' });
    assert.match(f.get('jobMsg').textContent, /Listing conversations from item 113: ChatGPT rate limit/);
    f.update({ ...base, status: 'cancelled', phase: 'cancelled', isRunning: false, error: null, canCancel: false, canResume: false }); // dialect-exempt: the worker's status value
    assert.equal(f.get('jobTitle').textContent, 'Export canceled');
    assert.equal(f.get('btnAll').disabled, false);
    assert.equal(f.hidden('btnResume'), true);
});

test('missing Current Chat availability cannot add a false error to the Export everything log', async () => {
    const f = fixture({ isRunning: false, phase: null }, { connected: true },
        { available: false, reason: 'No active ChatGPT conversation found.' });
    await f.initialize();
    assert.equal(f.get('btnCurrent').disabled, true);
    assert.equal(f.get('currentHint').textContent, 'Open a chat in ChatGPT first');
    assert.equal(f.get('btnCurrent').title, 'No active ChatGPT conversation found.');
    assert.equal(f.get('btnAll').disabled, false);
    assert.ok(f.logEntries().every(e => e.type !== 'error'));
});

test('listing progress stays visible through scheduled pauses, cooldown and resume', async () => {
    const listing = { ...base, status: 'running', phase: 'fetching_list', listed: 112,
        current: 112, fetched: 0, total: 0, error: null, listingComplete: false };
    const f = fixture(listing);
    await f.initialize();
    const width = f.get('jobFill').style.width;
    for (const phase of ['waiting', 'cooldown', 'paused']) {
        f.update({ ...listing, phase, status: phase, current: 0 });
        assert.equal(f.hidden('jobBar'), false, `The bar must remain visible during ${phase}`);
        assert.equal(f.get('jobCount').textContent, '112 found');
        assert.equal(f.get('jobFill').style.width, width);
        assert.match(f.get('jobStep').textContent, /^Step 1 of 4/);
    }
    assert.equal(f.get('jobTitle').textContent, 'Export paused');
    f.update({ ...listing, phase: 'waiting', status: 'waiting' });
    assert.match(f.get('jobWait').textContent, /^Resuming in /);
    f.update({ ...listing, listed: 140, current: 140 });
    assert.equal(f.get('jobCount').textContent, '140 found');
    assert.equal(f.hidden('jobBar'), false);
});

test('reopening during a scheduled listing pause restores the bar and saved count', async () => {
    const f = fixture({ ...base, status: 'waiting', phase: 'waiting', listed: 1002,
        current: 0, fetched: 0, total: 0, error: null, listingComplete: false });
    await f.initialize();
    assert.equal(f.hidden('jobBar'), false);
    assert.equal(f.get('jobCount').textContent, '1,002 found');
    assert.equal(f.get('jobTitle').textContent, 'Taking a short break');
    assert.match(f.get('jobWait').textContent, /^Resuming in /);
    assert.match(f.get('jobFacts').textContent, /Waiting not known yet/);
});

test('scheduled pause countdown ticks down each second without hiding the listing bar', async () => {
    const originalNow = Date.now;
    let now = originalNow();
    Date.now = () => now;
    try {
        const f = fixture({ ...base, status: 'waiting', phase: 'waiting', listed: 1186,
            current: 0, fetched: 0, total: 0, error: null, listingComplete: false, resumeAt: now + 30_000 });
        await f.initialize();
        assert.equal(f.get('jobCount').textContent, '1,186 found');
        assert.equal(f.get('jobWait').textContent, 'Resuming in 30 seconds');
        now += 1000;
        f.intervals[0]();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.get('jobWait').textContent, 'Resuming in 29 seconds');
        assert.equal(f.hidden('jobBar'), false);
        now += 90_000 - 31_000;
        f.update({ ...base, status: 'cooldown', phase: 'cooldown', resumeAt: now + 271_000 });
        assert.equal(f.get('jobWait').textContent, 'Resuming in 4 minutes 31 seconds');
    } finally { Date.now = originalNow; }
});

test('exceptions stay visible in live counts and completion does not claim a full export', async () => {
    const f = fixture({ ...base, status: 'running', phase: 'fetching_conversations', error: null,
        fetched: 322, processed: 323, excluded: 1, pending: 1717, total: 2040 });
    await f.initialize();
    assert.match(f.get('jobFacts').textContent, /Fetched 322 Waiting 1,717 Saved 0 Not exported 1/);
    assert.equal(f.get('jobCount').textContent, '323 of 2,040');
    assert.match(f.get('jobMsg').textContent, /1 could not be read and will be listed in a report/);
    f.update({ ...base, isRunning: false, status: 'complete', phase: 'complete', error: null,
        total: 2040, fetched: 2039, processed: 2040, pending: 0, saved: 2039, excluded: 1,
        exceptionsReport: 'GPT-Exporter_test_exceptions.json', canCancel: false });
    assert.equal(f.get('jobTitle').textContent, 'Export finished, 1 chat skipped');
    assert.equal(f.get('jobStep').textContent, 'Done, with exceptions');
    assert.match(f.get('jobMsg').textContent, /2,039 chats saved.*1 could not be exported.*GPT-Exporter_test_exceptions.json/);
    assert.match(f.get('jobFacts').textContent, /Saved 2,039 Not exported 1/);
});

test('Save what is fetched is available while paused or cooling down once fetched data exists', async () => {
    const f = fixture({ ...base, canEnd: true, spacingMs: 6100 });
    await f.initialize();
    assert.equal(f.hidden('btnEnd'), false);
    assert.equal(f.get('btnEnd').disabled, false);
    assert.match(f.get('jobFacts').textContent, /Time between requests 6\.1 seconds Backoff stage 2/);
    f.update({ ...base, canEnd: true, status: 'paused', phase: 'paused', isRunning: false });
    assert.equal(f.hidden('btnEnd'), false);
    f.update({ ...base, canEnd: false, fetched: 0 });
    assert.equal(f.hidden('btnEnd'), true);
    await f.get('btnPause').click();
    assert.ok(f.sent.some(m => m.action === 'pauseExport'));
});

test('partial completion offers to export the remaining chats and says how many were not saved', async () => {
    const f = fixture({ ...base, status: 'partial', phase: 'partial', isRunning: false,
        partial: true, finishingEarly: true, error: null, fetched: 216, saved: 216,
        remaining: 2299, canResume: true, canEnd: false, canCancel: false });
    await f.initialize();
    assert.equal(f.get('jobTitle').textContent, 'Part of your export is saved');
    assert.equal(f.get('jobStep').textContent, 'Stopped early');
    assert.equal(f.get('btnResume').textContent, 'Export the remaining 2,299');
    assert.equal(f.hidden('btnResume'), false);
    assert.equal(f.hidden('btnEnd'), true);
    assert.equal(f.get('jobCount').textContent, '216 of 2,515');
    assert.equal(f.get('jobMsg').textContent, '2,299 chats are still to go.');
    assert.equal(f.get('jobWait').textContent, '', 'Completing a partial export must not imply automatic fetching will resume');
    assert.equal(f.get('btnNew').disabled, false);
});

test('a failed partial save offers to try saving again independently of a server cooldown', async () => {
    const f = fixture({ ...base, status: 'paused', phase: 'paused', isRunning: false,
        finishingEarly: true, error: 'FILE_FAILED', canResume: true, canEnd: false });
    await f.initialize();
    assert.equal(f.get('btnResume').textContent, 'Try saving again');
    assert.equal(f.get('jobTitle').textContent, 'The export was not saved');
    assert.equal(f.get('jobWait').textContent, '');
    assert.equal(f.get('jobStep').textContent, 'Step 3 of 4 · stopped');
    assert.match(f.get('jobMsg').textContent, /FILE_FAILED/);
});

test('idle popup shows what was exported and starts an export with the saved options', async () => {
    const f = fixture({ isRunning: false, phase: null }, { connected: true }, { available: true, conversationId: 'chat' }, {
        stored: { downloadFolder: 'GPT-Exports', exportLimit: 0, includeAboveBranchedFrom: true },
        stats: { totalExported: 1284, lastSyncTime: new Date(Date.now() - 2 * 3600_000).toISOString() } });
    await f.initialize();
    assert.equal(f.hidden('job'), true);
    assert.equal(f.get('haveN').textContent, '1,284');
    assert.equal(f.get('haveWhen').textContent, 'Last export 2 hours ago');
    assert.equal(f.get('whereText').textContent, 'Markdown, saved to Downloads / GPT-Exports.');
    assert.equal(f.get('btnCurrent').disabled, false);
    assert.equal(f.documentElement.dataset.frame, 'popup');
    await f.get('btnNew').click();
    const start = f.sent.find(m => m.action === 'exportNewUpdated');
    assert.deepEqual(JSON.parse(JSON.stringify(start)), { action: 'exportNewUpdated', downloadFolder: 'GPT-Exports', limit: 0,
        formats: { markdown: true, json: false, includeAboveBranchedFrom: true } });
});

test('formats are saved with the other options and no format is said in place, never by alert', async () => {
    const f = fixture({ isRunning: false, phase: null });
    await f.initialize();
    assert.equal(f.hidden('noFormat'), true);
    f.get('formatMarkdown').checked = false;
    await f.get('formatMarkdown').change();
    assert.equal(f.storage.gpt_exporter_settings.markdown, false, 'The format choice survives reopening');
    assert.equal(f.hidden('noFormat'), false);
    assert.equal(f.hidden('formatError'), false);
    assert.equal(f.get('btnAll').disabled, true);
    assert.equal(f.get('saved').textContent, 'Saved');
    await f.get('btnAll').click();
    assert.ok(!f.sent.some(m => m.action === 'exportAll'), 'Nothing is exported without a format');
    f.get('formatJson').checked = true;
    await f.get('formatJson').change();
    assert.equal(f.get('whereText').textContent, 'JSON, saved to Downloads.');
    assert.equal(f.get('btnAll').disabled, false);
});

test('clearing export history is asked in place and only then sent', async () => {
    const f = fixture({ isRunning: false, phase: null });
    await f.initialize();
    await f.get('btnClearHistory').click();
    assert.equal(f.hidden('historyConfirm'), false);
    await f.get('btnClearNo').click();
    assert.equal(f.hidden('historyConfirm'), true);
    assert.ok(!f.sent.some(m => m.action === 'clearHistory'));
    await f.get('btnClearHistory').click();
    await f.get('btnClearYes').click();
    assert.ok(f.sent.some(m => m.action === 'clearHistory'));
    assert.ok(f.logEntries().some(e => e.text === 'Export history cleared'));
});

test('a finished or canceled export is shown once; reopened, the popup shows what was exported', async () => {
    const stats = { totalExported: 1284, lastSyncTime: new Date(Date.now() - 2 * 3600_000).toISOString() };
    const finished = {
        complete: ['Export complete', { saved: 1284, fetched: 1284, pending: 0 }],
        cancelled: ['Export canceled', {}] // dialect-exempt: the worker's status value
    };
    for (const [status, [title, extra]] of Object.entries(finished)) {
        const storage = { gpt_exporter_settings: {} };
        const state = { ...base, isRunning: false, status, phase: status, error: null, canCancel: false, canEnd: false,
            canResume: false, jobId: `job-${status}`, ...extra };
        const first = fixture(state, undefined, undefined, { stats, storage });
        await first.initialize();
        assert.equal(first.hidden('job'), false, `${status}: the first opening shows the finished export`);
        assert.equal(first.get('jobTitle').textContent, title);
        assert.equal(first.hidden('have'), true);
        first.intervals[0]();
        assert.equal(first.hidden('job'), false, `${status}: the card stays for as long as this opening lasts`);

        const reopened = fixture(state, undefined, undefined, { stats, storage });
        await reopened.initialize();
        assert.equal(reopened.hidden('job'), true, `${status}: reopened, the finished export is not shown again`);
        assert.equal(reopened.hidden('have'), false, `${status}: reopened, the popup shows what was exported`);
        assert.equal(reopened.get('haveN').textContent, '1,284');
        assert.equal(reopened.get('haveLabel').textContent, 'chats exported');
        assert.equal(reopened.get('haveWhen').textContent, 'Last export 2 hours ago');
        assert.equal(reopened.hidden('starts'), false);
        assert.equal(reopened.get('btnAll').disabled, false);
    }
});

test('an export that finishes while the popup is open is shown, then the next opening shows the new count', async () => {
    const storage = { gpt_exporter_settings: {} };
    const stats = { totalExported: 1284, lastSyncTime: new Date(Date.now() - 3600_000).toISOString() };
    const running = { ...base, status: 'running', phase: 'fetching_conversations', error: null, jobId: 'job-live' };
    const f = fixture(running, undefined, undefined, { stats, storage });
    await f.initialize();
    assert.equal(f.hidden('have'), true);
    stats.totalExported = 1290; stats.lastSyncTime = new Date().toISOString();
    const done = { ...running, isRunning: false, status: 'complete', phase: 'complete', saved: 6, canCancel: false, canEnd: false };
    f.update(done);
    assert.equal(f.get('jobTitle').textContent, 'Export complete');
    assert.equal(f.hidden('job'), false);

    const reopened = fixture(done, undefined, undefined, { stats, storage });
    await reopened.initialize();
    assert.equal(reopened.hidden('job'), true);
    assert.equal(reopened.hidden('have'), false);
    assert.equal(reopened.get('haveN').textContent, '1,290');
    assert.equal(reopened.get('haveWhen').textContent, 'Last export just now');

    const next = { ...running, jobId: 'job-next' };
    reopened.update(next);
    assert.equal(reopened.hidden('job'), false, 'A new export is shown as before');
    assert.equal(reopened.hidden('have'), true);
});

test('an export that finishes while Options or Activity is on screen is still shown on the Export tab', async () => {
    const stats = { totalExported: 1284, lastSyncTime: new Date().toISOString() };
    for (const tab of ['options', 'activity']) {
        const storage = { gpt_exporter_settings: {} };
        const running = { ...base, status: 'running', phase: 'fetching_conversations', error: null, jobId: `job-${tab}` };
        const done = { ...running, isRunning: false, status: 'complete', phase: 'complete', saved: 6, canCancel: false, canEnd: false };
        const f = fixture(running, undefined, undefined, { stats, storage });
        await f.initialize();
        f.show(tab);
        assert.equal(f.hidden('view-export'), true);
        f.update(done);
        assert.equal(storage.richexport_finished_shown, undefined, `${tab}: a card nobody saw is not marked as shown`);

        const reopened = fixture(done, undefined, undefined, { stats, storage });
        await reopened.initialize();
        assert.equal(reopened.hidden('job'), false, `${tab}: the next opening shows the finished export`);
        assert.equal(reopened.get('jobTitle').textContent, 'Export complete');
        assert.equal(storage.richexport_finished_shown, `job-${tab}`);

        const back = fixture(running, undefined, undefined, { stats, storage: { gpt_exporter_settings: {} } });
        await back.initialize();
        back.show(tab);
        back.update(done);
        back.show('export');
        assert.equal(back.hidden('job'), false, `${tab}: back on Export, the finished export is there`);
        assert.equal(back.storage.richexport_finished_shown, `job-${tab}`, `${tab}: and now it has been shown`);
    }
});

test('a partial export keeps Export the remaining N on every opening until it is used or a new export starts', async () => {
    const storage = { gpt_exporter_settings: {} };
    const stats = { totalExported: 216, lastSyncTime: new Date().toISOString() };
    const partial = { ...base, isRunning: false, status: 'partial', phase: 'partial', error: null, partial: true, finishingEarly: true,
        fetched: 216, saved: 216, remaining: 2299, canResume: true, canEnd: false, canCancel: false, jobId: 'job-partial' };
    await fixture(partial, undefined, undefined, { stats, storage }).initialize();
    const reopened = fixture(partial, undefined, undefined, { stats, storage });
    await reopened.initialize();
    assert.equal(reopened.hidden('job'), false, 'Reopened, the partial export is still there');
    assert.equal(reopened.hidden('btnResume'), false);
    assert.equal(reopened.get('btnResume').textContent, 'Export the remaining 2,299');
    assert.equal(reopened.hidden('starts'), false, 'A new export can be started instead');
    assert.equal(reopened.get('btnAll').disabled, false);
    await reopened.get('btnResume').click();
    assert.ok(reopened.sent.some(m => m.action === 'resumeExport'));

    // Used: the worker exports the rest as a new job; once that is done and shown, the summary returns.
    const done = { ...partial, jobId: 'job-remaining', status: 'complete', phase: 'complete', partial: false, finishingEarly: false,
        saved: 2515, fetched: 2515, pending: 0, remaining: 0, canResume: false };
    reopened.update(done);
    assert.equal(reopened.get('jobTitle').textContent, 'Export complete');
    const after = fixture(done, undefined, undefined, { stats, storage });
    await after.initialize();
    assert.equal(after.hidden('job'), true);
    assert.equal(after.hidden('have'), false);
});
