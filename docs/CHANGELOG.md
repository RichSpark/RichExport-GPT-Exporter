# Changelog

## 2.5.1

Simplified the repository homepage and moved the unpacked Chrome extension to
`richexport/extension/`. See the [update instructions](README.md#update-an-existing-unpacked-installation)
to keep your settings and export history.

## 2.5.0

Renamed the Chrome extension to RichExport GPT Exporter.

## One archive for large exports (2.4.1)

Exports of more than three conversations produce a single ZIP. **Save what is fetched**
also saves one ZIP, with any exceptions report inside. The extension prepares
large archives in batches and waits for Chrome to save the archive before
marking the conversations as exported. An interrupted older export bundles its
unsaved conversations into one archive on retry.

## Save what is fetched and a 6.1-second minimum (2.4.0)

Request spacing never falls below **6.1 seconds**, including after rate-limit
recovery. Existing saved jobs and inherited rate state receive the same floor
without shortening server cooldowns or Retry-After deadlines. After 30 minutes
of inactivity beyond the last request or cooldown deadline, pacing returns to
6.1 seconds.

**Save what is fetched** stops further fetching and saves the conversations already
fetched, using the job's original formats and output folder. It works while
running, paused or cooling down and needs no further ChatGPT requests. The
button appears once fetched conversations are available. **Pause**, **Resume** and
**Cancel export** remain separate controls.

After the files finish saving, the window shows **Part of your export is saved** with
its saved and remaining counts. **Export the remaining N** starts a new job from the
saved list, omitting every conversation whose files successfully saved. It
fetches pending conversations first and retries previously inaccessible ones
at the end. The remaining list survives browser restarts and extension updates.
Resuming respects any outstanding rate limit and requires the original ChatGPT
account and workspace.

If a partial download fails, **Try saving again** retries the output from the saved
payloads without fetching more conversations. Successfully saved conversations
enter New/Updated history, so **Export new and updated** can also discover the account
again and skip unchanged conversations already exported. **Export everything** still
explicitly exports the whole selected list. Starting another job replaces the
previous job's saved remaining list; downloaded files and export history remain.


## Inaccessible conversations and exceptions report (2.3.4)

Export everything continues past deleted conversations (HTTP 404) and explicit
`403 Permission denied` responses. Before treating a permission denial as an
isolated failure, it verifies access to another conversation through the same
paced request queue. If that check fails, the export pauses with the actual
server explanation. Unknown 403 responses, authentication failures and listing
errors remain blocking. Rate limits still trigger the global cooldown.

Inaccessible items have their own durable queue checkpoint and count. They never
count as fetched or saved and never enter New/Updated history. Saved jobs from
2.3.0 through 2.3.3 resume from their existing fetched payloads.

**Details** shows **Not exported** alongside the other counts. At completion the window
shows **Export finished, N chats skipped** and includes a
`000_EXCEPTIONS.json` report as the first entry at the root of the ZIP. If there are only
exceptions to report, it can save the report on its own. The report includes
each omitted conversation's title, ID, HTTP status, server response and
timestamp. Interrupted downloads can be retried from the saved payloads.


## Request pacing recovery (2.3.3)

After a rate limit, the exporter slows its requests. Every 20 consecutive
successful requests now halves that spacing toward the normal three-second
baseline. Earlier versions reset the backoff counter but never reduced the
spacing, which could leave an export permanently waiting 48 or 60 seconds
between requests. Jobs carrying that old state receive a one-time correction
when their saved backoff level already confirms stable traffic.

Server cooldowns and Retry-After deadlines remain enforced. **Details** shows the
current request spacing (**Time between requests**) so a scheduling wait can be distinguished from throttling.


## Export everything progress and Cancel export (2.3.2)

**Cancel export** ends the job, interrupts active fetches and owned downloads,
stops its scheduled retries and lets you start another export. Already saved
files and their export history are kept. Cancel works while running, waiting,
cooling down or paused. It does not bypass a server's existing rate-limit deadline.
**Pause** keeps the unfinished job available for **Resume**.

Export everything now shows listing progress before conversation contents are fetched:
conversations found, projects found and the current request. This listing phase
can take several minutes on a large account. The log on the **Activity** tab updates as pages
arrive, including across worker restarts. The progress bar remains visible during
scheduled pauses, cooldown and manual pause, with the saved count and next
attempt time.

Expand **Details** and read **Conversation listing counts** to inspect the raw project and main-list
entry counts, unique conversation IDs and repeated entries. The audit uses the
actual saved API responses and includes example IDs when both lists returned the
same conversation. Each unique conversation is fetched once.


## Detached window connection (2.3.1)

The detached window can check its connection, read saved progress and control
exports just like the toolbar popup. Version 2.3.0 incorrectly rejected messages
from detached windows because Chrome identifies them as tabs. A failed connection
now shows “Connection unavailable” with the actual error in the log, rather than
claiming you are not logged in.

## Resumable exports and visible failures (2.3.0)

HTTP 429 pauses the entire export queue. Automatic cooldowns increase from 60 to
120, 240, 480 and 900 seconds, with a small random addition. A longer server
`Retry-After` always takes precedence. After six consecutive throttled attempts,
the job stays paused until you resume it. A successful probe resumes requests at
slower spacing; a single success does not reset the backoff history.

Each successful fetch is saved in IndexedDB. Worker shutdown, browser restart,
network failures and interrupted downloads preserve the fetched conversations.
The extension continues eligible jobs through Chrome alarms while Chrome is
running. Alarms can run late, particularly after device sleep. Keep a logged-in
ChatGPT tab available in the same account and workspace. Persistent request failures pause the job. Inaccessible conversations are handled
with an explicit exceptions report as described above.

The **Export** tab shows the job status with a retry time and the current error;
its **Details** list the fetched, waiting and saved counts. The settings are on the
**Options** tab. Warning and error events are saved with the job and restored on
the **Activity** tab when you reopen the window. The
extension icon shows `429` during cooldown and `!` when action is required.
Use **Pause**, **Resume** or **Cancel export** to manage an
unfinished export. Cancelling a job does not bypass an active server cooldown.

Large archives are prepared in batches of at most 100 conversations to bound
memory use. The completed archive enters New/Updated history after Chrome
finishes saving it. Fetched data is removed when a job completes or is explicitly
discarded. The latest job's status and recent events remain visible.

To update an unpacked installation, reload **RichExport GPT Exporter** on
`chrome://extensions/`, then reload the ChatGPT tab. Version 2.3.0 cannot recover
fetches held only in memory by an older version.

## Download completion (2.2.1)

An export succeeds and updates “New/Updated” history only after Chrome finishes
saving every requested file or the ZIP. Interrupted, cancelled or failed saves do
not update history, so those conversations remain eligible for another export.
The popup shows “Saving your export” while Chrome writes the file. **Cancel export** also
cancels an active export download. A started download that has not finished after
ten minutes fails without updating history.

This does not repair history created by earlier versions. If an earlier export
was reported as successful but its file is missing, re-export those conversations
using **Export this chat** or **Export everything**, or use **Clear export history** on the
**Options** tab before using **Export new and updated**.
