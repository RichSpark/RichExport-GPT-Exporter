/**
 * RichExport GPT Exporter, the toolbar popup (design: richos-hq round 160.1).
 * Renders the state object background.js stateFromJob sends and the replies to checkConnection,
 * getStats and getCurrentConversationTarget. The popup and the detached window run this same page.
 */

const $ = id => document.getElementById(id);
const root = document.documentElement;
const SETTINGS_KEY = 'gpt_exporter_settings';
const SHOWN_KEY = 'richexport_finished_shown'; // the finished export whose card has been shown once
const CXL = 'cancelled'; // dialect-exempt: the background worker's own status value, spelled as its code spells it
const FINISHED = ['complete', 'partial', CXL];

// ---- appearance: follows the browser ------------------------------------------------------------
const darkScheme = matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () => { root.dataset.theme = darkScheme.matches ? 'dark' : 'light'; };
darkScheme.addEventListener?.('change', applyTheme);
applyTheme();
root.dataset.frame = 'popup';

// ---- what the popup knows -----------------------------------------------------------------------
const settings = { downloadFolder: '', exportLimit: 0, markdown: true, json: false, includeAboveBranchedFrom: false };
let conn = null;            // null while the first check runs, then the checkConnection reply
let current = null;         // the getCurrentConversationTarget reply
let stats = null;           // the getStats reply
let audit = null;           // the conversation listing counts, once the listing is complete
let lastJobState = { isRunning: false, phase: null };
let shownFinished = null;   // the id of the finished export already shown once (stored)
let showingFinished = null; // the finished export this opening shows
let view = 'export';        // the tab on screen
let starting = false;       // an export request is on its way to the background worker
let lastLogKey = '';
const loggedEvents = new Set();
let logEntries = [];
let auditedTotal = null;
let auditGeneration = 0;

const n = v => Number(v || 0).toLocaleString('en-US');
const plural = (v, one, many) => (Number(v) === 1 ? one : many);

// ---- words --------------------------------------------------------------------------------------
function ago(iso, now) {
    if (!iso) return '';
    const ms = now - new Date(iso).getTime(), m = Math.floor(ms / 60000), h = Math.floor(ms / 3600000), d = Math.floor(ms / 86400000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} ${plural(m, 'minute', 'minutes')} ago`;
    if (h < 24) return `${h} ${plural(h, 'hour', 'hours')} ago`;
    if (d < 7) return `${d} ${plural(d, 'day', 'days')} ago`;
    return 'on ' + new Date(iso).toLocaleDateString('en-US');
}
function span(seconds) {
    const m = Math.floor(seconds / 60), s = seconds % 60;
    if (!m) return `${s} ${plural(s, 'second', 'seconds')}`;
    return `${m} ${plural(m, 'minute', 'minutes')}${s ? ` ${s} ${plural(s, 'second', 'seconds')}` : ''}`;
}
const folderWords = () => 'Downloads' + (settings.downloadFolder ? ' / ' + settings.downloadFolder : '');
const formatWords = () => (settings.markdown && settings.json ? 'Markdown and JSON' : settings.json ? 'JSON' : 'Markdown');

// ---- the log (Activity) -------------------------------------------------------------------------
function log(message, type = 'info', at = Date.now()) {
    const entry = { message, type, at };
    let i = logEntries.length;
    while (i > 0 && logEntries[i - 1].at > at) i--;
    logEntries.splice(i, 0, entry);
    renderLog();
    console.log(`[RichExport] ${message}`);
}
function renderLog() {
    const list = $('log');
    list.textContent = '';
    for (const e of logEntries) {
        const li = document.createElement('li'), time = document.createElement('time'), text = document.createElement('span');
        li.dataset.type = e.type;
        time.textContent = new Date(e.at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        text.textContent = e.message;
        li.append(time, text);
        list.append(li);
    }
    list.classList.toggle('hidden', !logEntries.length);
    $('logEmpty').classList.toggle('hidden', !!logEntries.length);
}
function clearLog() { logEntries = []; renderLog(); }

// ---- the job, in words --------------------------------------------------------------------------
// Everything the job block shows for one state object from the background worker.
function describe(j, now) {
    const finished = FINISHED.includes(j.status);
    const waiting = ['paused', 'cooldown', 'waiting'].includes(j.status);
    const processed = j.processed ?? j.fetched ?? 0;
    // The step of the work the job is in, or was in when it stopped.
    const work = finished ? j.status : waiting
        ? (j.finishingEarly ? 'exporting' : j.listingComplete === false ? 'fetching_list' : processed < j.total ? 'fetching_conversations' : 'exporting')
        : j.phase;
    const step = { fetching_list: 1, fetching_conversations: 2, exporting: 3, zipping: 4, saving: 4 }[work];
    const ratio = j.total ? processed / j.total : 0;
    const percent = { fetching_list: j.total ? ((j.listed || 0) / j.total) * 25 : 10, fetching_conversations: 25 + ratio * 45,
        exporting: 70 + ratio * 15, zipping: 90, saving: 95 }[work] ?? 100;
    const count = work === 'fetching_list' ? `${n(j.listed)} found`
        : work === 'zipping' ? (j.total ? `${n(j.total)} ${plural(j.total, 'file', 'files')}` : '')
        : work === 'saving' || j.status === 'complete' || j.status === CXL ? ''
        : j.status === 'partial' ? `${n(j.saved)} of ${n(j.total)}`
        : `${n(processed)} of ${n(j.total)}`;
    const retryAt = (j.finishingEarly && j.status === 'paused') || j.status === 'partial' ? null
        : ['cooldown', 'waiting'].includes(j.status) ? j.resumeAt : j.cooldownUntil;
    const seconds = Math.max(0, Math.ceil(((retryAt || 0) - now) / 1000));
    const d = { finished, step, percent: Math.min(percent, 100), count, tone: 'gold', stepWord: '', wait: '', live: j.status === 'running' };
    const skipped = j.excluded ? ` ${n(j.excluded)} could not be read and will be listed in a report.` : '';

    if (j.status === 'running') {
        const t = {
            fetching_list: ['Finding your chats', 'Reading the list from ChatGPT.'],
            fetching_conversations: ['Downloading chats', 'Each chat is kept as soon as it arrives.' + skipped],
            exporting: j.finishingEarly ? ['Saving what was fetched', `Putting the ${n(j.fetched)} chats fetched so far in one ZIP.`]
                : ['Preparing files', 'Turning each chat into a file.' + skipped],
            zipping: ['Creating the ZIP', 'Almost done.'],
            saving: ['Saving your export', 'If Chrome is showing a Save dialog, confirm it.'],
        }[work] || ['Exporting', ''];
        [d.title, d.msg] = t;
    } else if (j.status === 'waiting' && !j.error) {
        d.title = 'Taking a short break'; d.stepWord = 'paced';
        d.msg = 'ChatGPT limits how fast chats can be read, so the export paces itself.';
        d.wait = seconds ? `Resuming in ${span(seconds)}` : 'Resuming…';
    } else if (j.status === 'waiting') {
        d.tone = 'attention'; d.title = 'Trying that again'; d.stepWord = 'retrying';
        d.msg = `${j.activity && j.activity !== j.error ? j.activity + ': ' : ''}${j.error}.`.replace(/\.\.$/, '.');
        d.wait = seconds ? `Next try in ${span(seconds)}` : 'Trying now…';
    } else if (j.status === 'cooldown') {
        d.tone = 'attention'; d.title = 'ChatGPT asked for a pause'; d.stepWord = 'rate limit';
        d.msg = 'Its rate limit was reached. Everything fetched so far is kept.';
        d.wait = seconds ? `Resuming in ${span(seconds)}` : 'Resuming…';
    } else if (j.status === 'paused' && j.finishingEarly) {
        d.tone = 'danger'; d.title = 'The export was not saved'; d.stepWord = 'stopped'; d.msg = j.error || '';
        d.resume = 'Try saving again';
    } else if (j.status === 'paused' && !j.failed) {
        d.title = 'Export paused'; d.stepWord = 'paused';
        d.msg = 'Everything fetched so far is kept. Resume when you are ready.';
        d.resume = 'Resume';
    } else if (j.status === 'paused') {
        d.tone = 'danger'; d.title = 'Export stopped'; d.stepWord = 'stopped';
        d.msg = `${j.activity && j.activity !== j.error ? j.activity + ': ' : ''}${j.error || ''}`;
        d.wait = seconds ? `You can resume in ${span(seconds)}` : '';
        d.resume = 'Resume';
    } else if (j.status === 'partial') {
        d.tone = 'attention'; d.title = 'Part of your export is saved';
        d.msg = `${n(j.remaining)} ${plural(j.remaining, 'chat is', 'chats are')} still to go.${j.excluded ? ` See ${j.exceptionsReport || 'the exceptions report'} for chats that could not be read.` : ''}`;
        d.resume = `Export the remaining ${n(j.remaining)}`;
    } else if (j.status === 'complete' && j.excluded) {
        d.tone = 'attention'; d.title = `Export finished, ${n(j.excluded)} ${plural(j.excluded, 'chat', 'chats')} skipped`;
        d.msg = `${n(j.saved)} chats saved. ${n(j.excluded)} could not be exported and ${plural(j.excluded, 'is', 'are')} listed in ${j.exceptionsReport || 'the exceptions report'}.`;
    } else if (j.status === 'complete') {
        d.tone = 'success'; d.title = 'Export complete';
        d.msg = `${n(j.saved)} ${plural(j.saved, 'chat', 'chats')} saved to ${folderWords()}.`;
    } else {
        d.title = 'Export canceled'; d.msg = 'Nothing more will be downloaded. You can start a new export.';
    }
    d.stepLine = j.status === 'complete' ? (j.excluded ? 'Done, with exceptions' : 'Done') : j.status === 'partial' ? 'Stopped early'
        : finished || !step ? '' : `Step ${step} of 4${d.stepWord ? ' · ' + d.stepWord : ''}`;
    d.facts = [['Found', n(j.listed)], ['Projects', n(j.projects)], ['Fetched', n(j.fetched)],
        ['Waiting', j.listingComplete === false && !finished ? 'not known yet' : n(j.pending)], ['Saved', n(j.saved)],
        ['Not exported', n(j.excluded)], ['Blocking errors', n(j.failed)]];
    if (j.isRunning || j.canResume) d.facts.push(['Time between requests', `${(j.spacingMs || 6100) / 1000} seconds`], ['Backoff stage', n(j.retryLevel)]);
    return d;
}

// ---- a finished export is shown once ------------------------------------------------------------
// A complete, partial or canceled export is shown when it first reaches the Export tab, for as long
// as that opening lasts; every later opening shows what you have instead, as the ready state does.
// It counts as shown only once the Export tab, where its card is, is the tab on screen. A partial
// export keeps its card while "Export the remaining N" can still continue its saved list.
function noteFinished(state) {
    if (view !== 'export' || !FINISHED.includes(state.status) || !state.jobId || state.jobId === shownFinished) return;
    shownFinished = showingFinished = state.jobId;
    chrome.storage.local.set({ [SHOWN_KEY]: state.jobId });
}
function shownJob() {
    const j = lastJobState || {};
    if (j.status === 'partial' && j.canResume && j.remaining > 0) return j;
    return FINISHED.includes(j.status) && j.jobId && j.jobId === shownFinished && j.jobId !== showingFinished
        ? { isRunning: false, phase: null } : j;
}

// ---- render -------------------------------------------------------------------------------------
function render() {
    const now = Date.now(), j = shownJob();
    const unfinished = !!j.phase && !FINISHED.includes(j.status);
    const connected = !!(conn && conn.connected), checking = !conn;
    const noFormat = !settings.markdown && !settings.json;

    $('conn').dataset.conn = checking ? 'checking' : connected ? 'connected' : 'disconnected';
    $('connText').textContent = checking ? 'Checking…' : connected ? 'Connected' : 'Not connected';
    $('conn').title = connected ? 'Connected to the ChatGPT tab' : (conn && conn.error) || '';

    $('noConn').classList.toggle('hidden', checking || connected || unfinished);
    const reason = (conn && conn.error) || '';
    $('noConnReason').textContent = !reason || reason.startsWith('No ChatGPT tab found')
        ? 'RichExport works through an open ChatGPT tab. Open chatgpt.com, sign in and check again.' : reason;

    // The job
    $('job').classList.toggle('hidden', !j.phase);
    if (j.phase) {
        const d = describe(j, now);
        $('job').dataset.tone = d.tone;
        $('job').dataset.live = String(d.live);
        $('job').dataset.status = j.status || '';
        $('jobStep').textContent = d.stepLine; $('jobStep').classList.toggle('hidden', !d.stepLine);
        $('jobTitle').textContent = d.title;
        $('jobCount').textContent = d.count; $('jobCount').classList.toggle('hidden', !d.count);
        $('jobBar').classList.toggle('hidden', d.finished);
        $('jobBar').setAttribute('aria-valuenow', String(Math.round(d.percent)));
        $('jobFill').style.width = d.percent + '%';
        $('jobMsg').textContent = d.msg; $('jobMsg').classList.toggle('hidden', !d.msg);
        $('jobWait').textContent = d.wait; $('jobWait').classList.toggle('hidden', !d.wait);
        $('btnResume').textContent = d.resume || 'Resume';
        $('btnResume').classList.toggle('hidden', !j.canResume);
        $('btnPause').classList.toggle('hidden', !j.isRunning);
        $('btnEnd').classList.toggle('hidden', !j.canEnd);
        $('btnCancel').classList.toggle('hidden', !j.canCancel);
        $('jobActions').classList.toggle('hidden', !j.canResume && !j.isRunning && !j.canEnd);
        $('jobFacts').textContent = '';
        for (const [k, v] of d.facts) {
            const dt = document.createElement('dt'), dd = document.createElement('dd');
            dt.textContent = k; dd.textContent = v;
            $('jobFacts').append(dt, dd);
        }
        const a = j.listingComplete ? audit : null;
        $('jobAudit').classList.toggle('hidden', !a);
        if (a) {
            $('jobAuditCounts').textContent = `${n(a.projectEntries)} entries in project lists and ${n(a.mainEntries)} in the main list make ${n(a.projectEntries + a.mainEntries)}. ${n(a.uniqueConversations)} are different chats and ${n(a.repeatedEntries)} are repeats. ${n(a.inBothLists)} appeared in both lists.`;
            $('jobAuditExamples').textContent = a.examples.length
                ? `In both lists, for example: ${a.examples.map(e => `${e.title || 'Untitled'} (${e.id})`).join('; ')}` : '';
        }
    }

    // What you have, and the three exports
    $('have').classList.toggle('hidden', !!j.phase);
    $('haveN').textContent = stats ? n(stats.totalExported) : '—';
    $('haveLabel').textContent = stats && stats.totalExported === 1 ? 'chat exported' : 'chats exported';
    $('haveWhen').textContent = !stats ? '\u00a0' : stats.lastSyncTime ? `Last export ${ago(stats.lastSyncTime, now)}` : 'Start with Export everything';

    $('starts').classList.toggle('hidden', unfinished);
    $('noFormat').classList.toggle('hidden', !noFormat || unfinished);
    const ready = connected && !noFormat && !unfinished && !starting;
    $('btnNew').disabled = $('btnAll').disabled = !ready;
    const chat = !!(current && current.available && current.conversationId);
    $('btnCurrent').disabled = !ready || !chat;
    $('currentHint').textContent = connected && current && !chat ? 'Open a chat in ChatGPT first' : 'Only the chat in your active tab';
    $('btnCurrent').title = connected && current && !chat ? current.reason || current.error || '' : '';
    $('whereText').textContent = `${formatWords()}, saved to ${folderWords()}${settings.exportLimit ? `, up to ${n(settings.exportLimit)} ${plural(settings.exportLimit, 'chat', 'chats')}` : ''}.`;
    $('formatError').classList.toggle('hidden', !noFormat);
}

// ---- the background worker ----------------------------------------------------------------------
async function sendMessage(message) {
    try {
        const response = await new Promise((resolve, reject) => {
            chrome.runtime.sendMessage(message, reply => {
                if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
                else resolve(reply);
            });
        });
        if (response === undefined) {
            log(`${message.action}: no response from the background worker`, 'error');
            return { error: 'No response from background script' };
        }
        if (response.error) log(`${message.action}: ${response.error}`, 'error');
        return response;
    } catch (error) {
        log(`${message.action}: ${error.message}`, 'error');
        return { error: error.message };
    }
}

async function showListingAudit(state) {
    if (state.listingComplete !== true) {
        auditGeneration++;
        auditedTotal = null;
        audit = null;
        return;
    }
    if (auditedTotal === state.total) return;
    auditedTotal = state.total;
    audit = null;
    const generation = ++auditGeneration;
    try {
        const { createExportStore } = await import('../lib/export-store.js');
        const store = createExportStore();
        const job = await store.getJob(false);
        if (!job?.metaSaved) return;
        const counts = await store.getDiscoveryAudit(job);
        if (generation !== auditGeneration) return;
        if (!counts.projectEntries && !counts.mainEntries) return;
        audit = counts;
        render();
    } catch (error) {
        if (generation === auditGeneration) log(`Could not read the listing counts: ${error.message}`, 'error');
    }
}

function renderJobState(state) {
    const previousStatus = lastJobState?.status;
    lastJobState = state;
    noteFinished(state);
    showListingAudit(state);
    for (const event of state.events || []) {
        if (!loggedEvents.has(event.id)) {
            log(event.message, event.type, event.at);
            loggedEvents.add(event.id);
        }
    }
    if (FINISHED.includes(state.status) && previousStatus !== state.status) {
        if (['complete', 'partial'].includes(state.status)) updateStats();
        updateCurrentConversationAvailability();
    }
    render();
    const logKey = `${state.status}:${state.phase}:${state.error || ''}:${state.retryLevel || 0}:${Math.floor((state.fetched || 0) / 25)}:${state.listed || 0}:${state.activity || ''}`;
    if (state.phase && logKey !== lastLogKey) {
        const d = describe(state, Date.now());
        const counts = d.facts.slice(0, 7).map(([k, v]) => `${k} ${v}`).join(' · ');
        const retry = state.resumeAt ? ` ${state.status === 'paused' ? 'Resume no earlier than' : 'Next attempt at or after'} ${new Date(state.resumeAt).toLocaleTimeString('en-US')}.` : '';
        log(`${d.title}. ${counts}.${d.msg ? ' ' + d.msg : ''}${retry}`,
            state.status === 'paused' ? 'error' : state.status === 'cooldown' ? 'warning' : 'info');
        lastLogKey = logKey;
    }
}

async function checkExportState() {
    try {
        const state = await chrome.runtime.sendMessage({ action: 'getExportState' });
        if (state && (state.status || !state.error)) renderJobState(state);
        else if (state?.error && !state.status) log(`Cannot read export status: ${state.error}`, 'error');
    } catch (error) { log(`Cannot read export status: ${error.message}`, 'error'); }
}

async function updateConnectionStatus() {
    const result = await sendMessage({ action: 'checkConnection' });
    if (result && result.connected) {
        conn = { connected: true };
        log('Connected to ChatGPT', 'success');
    } else {
        const reason = result?.error || 'The extension could not connect to the ChatGPT tab. Reload the tab and try again.';
        conn = { connected: false, error: reason };
        log(`Connection unavailable: ${reason}`, 'error');
    }
    render();
}

// Current-chat availability is optional state: it must never add an error to the log.
async function updateCurrentConversationAvailability() {
    if (!conn?.connected) { current = null; render(); return; }
    let result;
    try { result = await chrome.runtime.sendMessage({ action: 'getCurrentConversationTarget' }); }
    catch (error) { result = { available: false, error: error.message }; }
    current = result || { available: false };
    render();
}

async function updateStats() {
    const result = await sendMessage({ action: 'getStats' });
    if (result && !result.error) { stats = result; render(); }
}

// ---- settings (Options) -------------------------------------------------------------------------
async function loadSettings() {
    if (!showingFinished) shownFinished = (await chrome.storage.local.get(SHOWN_KEY))[SHOWN_KEY] || null;
    const result = await chrome.storage.local.get(SETTINGS_KEY);
    const saved = result[SETTINGS_KEY] || {};
    settings.downloadFolder = saved.downloadFolder || '';
    settings.exportLimit = saved.exportLimit || 0;
    settings.markdown = saved.markdown ?? true;
    settings.json = saved.json ?? false;
    // Default unchecked: exports omit content above the "Branched from" divider unless the user opts back in.
    settings.includeAboveBranchedFrom = saved.includeAboveBranchedFrom || false;
    $('downloadFolder').value = settings.downloadFolder;
    $('exportLimit').value = settings.exportLimit || '';
    $('formatMarkdown').checked = settings.markdown;
    $('formatJson').checked = settings.json;
    $('includeAboveBranchedFrom').checked = settings.includeAboveBranchedFrom;
    render();
}

let savedTimer = 0;
function showSaved(words = 'Saved') {
    $('saved').textContent = words;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $('saved').textContent = '\u00a0'; }, 2200);
}

async function saveSettings() {
    settings.downloadFolder = $('downloadFolder').value.trim();
    settings.exportLimit = parseInt($('exportLimit').value, 10) || 0;
    settings.markdown = $('formatMarkdown').checked;
    settings.json = $('formatJson').checked;
    settings.includeAboveBranchedFrom = $('includeAboveBranchedFrom').checked;
    await chrome.storage.local.set({ [SETTINGS_KEY]: { ...settings } });
    log('Settings saved');
    showSaved();
    render();
}

// ---- actions ------------------------------------------------------------------------------------
const EXPORTS = {
    all: ['exportAll', 'Export everything'],
    new: ['exportNewUpdated', 'Export new and updated'],
    current: ['exportCurrentConversation', 'Export this chat']
};

async function handleExport(exportType) {
    if (!settings.markdown && !settings.json) { render(); return; }
    await saveSettings();
    const [action, words] = EXPORTS[exportType];
    log(`${words}: ${formatWords()}, saved to ${folderWords()}${settings.exportLimit ? `, up to ${settings.exportLimit}` : ''}`);
    starting = true;
    render();
    try {
        const result = await sendMessage({
            action,
            formats: { markdown: settings.markdown, json: settings.json, includeAboveBranchedFrom: settings.includeAboveBranchedFrom },
            downloadFolder: settings.downloadFolder,
            limit: settings.exportLimit
        });
        if (result?.totalExported !== undefined) {
            log(`Exported ${n(result.totalExported)} ${plural(result.totalExported, 'chat', 'chats')}`, 'success');
            await updateStats();
        }
    } finally {
        starting = false;
        await checkExportState();
    }
}

async function control(action, button) {
    if (button) button.disabled = true;
    try { await sendMessage({ action }); }
    finally {
        if (button) button.disabled = false;
        await checkExportState();
    }
}

function show(next) {
    view = next;
    for (const t of document.querySelectorAll('.tab')) t.setAttribute('aria-selected', String(t.dataset.view === view));
    for (const v of ['export', 'options', 'activity']) $('view-' + v).classList.toggle('hidden', v !== view);
    $('body').scrollTop = 0;
    noteFinished(lastJobState || {});
}

const askClear = asking => {
    $('historyAsk').classList.toggle('hidden', asking);
    $('historyConfirm').classList.toggle('hidden', !asking);
};

function handlePopout() {
    chrome.windows.create({ url: chrome.runtime.getURL('popup/popup.html'), type: 'popup', width: 420, height: 650, focused: true });
    window.close();
}

// Warnings and failures arrive here even after the export request returned. The saved job is the
// source of truth after reopening.
chrome.runtime.onMessage.addListener(message => {
    if (message.type === 'progress') renderJobState(message);
});

document.addEventListener('click', e => {
    const t = e.target?.closest?.('[data-view], [data-goto]');
    if (t) show(t.dataset.view || t.dataset.goto);
});
$('btnNew').addEventListener('click', () => handleExport('new'));
$('btnAll').addEventListener('click', () => handleExport('all'));
$('btnCurrent').addEventListener('click', () => handleExport('current'));
$('btnPause').addEventListener('click', () => control('pauseExport', $('btnPause')));
$('btnResume').addEventListener('click', () => control('resumeExport', $('btnResume')));
$('btnEnd').addEventListener('click', () => control('endAndExport', $('btnEnd')));
$('btnCancel').addEventListener('click', async () => {
    await control('cancelExport', $('btnCancel'));
    await updateCurrentConversationAvailability();
});
$('btnRetryConn').addEventListener('click', async () => {
    conn = null;
    render();
    await updateConnectionStatus();
    await updateCurrentConversationAvailability();
});
for (const id of ['downloadFolder', 'exportLimit', 'formatMarkdown', 'formatJson', 'includeAboveBranchedFrom']) {
    $(id).addEventListener('change', saveSettings);
}
$('btnClearHistory').addEventListener('click', () => { askClear(true); $('historyConfirm').scrollIntoView?.({ block: 'nearest' }); });
$('btnClearNo').addEventListener('click', () => askClear(false));
$('btnClearYes').addEventListener('click', async () => {
    askClear(false);
    const result = await sendMessage({ action: 'clearHistory' });
    if (!result?.error) {
        log('Export history cleared');
        showSaved('Export history cleared');
    }
    await updateStats();
});
$('btnClearLog').addEventListener('click', clearLog);
$('btnPopout').addEventListener('click', handlePopout);

// Keep countdowns and completion current without flooding the log.
setInterval(() => {
    if (lastJobState?.isRunning) checkExportState();
    else if (lastJobState?.phase) render();
}, 1000);

document.addEventListener('DOMContentLoaded', async () => {
    // The toolbar popup has no tab; the detached window does.
    try { if (await chrome.tabs.getCurrent()) root.dataset.frame = 'window'; } catch { /* the popup frame stays */ }
    log('RichExport opened');
    render();
    await loadSettings();
    await updateConnectionStatus();
    await updateCurrentConversationAvailability();
    await updateStats();
    await checkExportState();
});
