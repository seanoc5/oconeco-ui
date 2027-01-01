/**
 * ask-page.js -- the Ask conversation as a full page (oconeco-ui#203).
 *
 * Wires one `[data-ask-page]` element rendered by `oconeco/ask-page :: askPage(...)`. The page shows the
 * conversation so far (the app renders finished turns), re-attaches to the session's event stream when the
 * last answer is still running (`data-ask-running="true"`, the hand-over from the side panel mid-answer),
 * and sends follow-ups to the same session (`askSessionId` in command-palette.js).
 *
 * Page contract, the same endpoints the side panel uses (AGENT_ENDPOINT = /api/agent/sessions):
 *   POST {endpoint}/{id}/messages   {message}  -> 2xx starts the next answer
 *   GET  {endpoint}/{id}/events     SSE:
 *     status      {message, step?, maxSteps?, phase?, waitingSeconds?, provider?, model?}
 *     tool_call   {toolName, args?, step?, maxSteps?}
 *     tool_result {toolName, resultPreview?, hitCount?, elapsedMs?, step?, maxSteps?}
 *     token       {content}
 *     error       {message, step?, maxSteps?}
 *     done        {status, answeredAtCap?, stepCount?}
 * Attaching to a running session must REPLAY the current answer from its first token: the page starts the live
 * answer empty and appends whatever arrives, so a stream that only sent new tokens would drop the start.
 * A dropped connection is reconnected by the page itself (close, short backoff, new EventSource, at most 5 tries in a
 * row), never by the browser's automatic retry. The reconnect keeps what is shown and decides on the first frame after
 * the server's id-less `status: connected`: a frame with an id (event.lastEventId) continues the run (frames whose id is
 * <= the last rendered are skipped; a jump past last + 1 adds a note that part of the answer may be missing, because the
 * server's replay buffer holds only the newest events); a frame without an id is the full database replay of a finished
 * run, so the answer and step log are cleared once and rendered again. The retry count resets only on a frame that is
 * new progress, not on a bare error or `connected` (issue #376).
 *
 * Waiting is shown with the shared working indicator (oconeco/working, js/working.js, oconeco-ui#204), the same line the
 * side panel uses: same step wording, n of N when the server sends it, seconds, the stall notice, and Stop. Without
 * working.js on the page the answer still streams; there is just no progress line.
 *
 * Live step log (oconeco-ui#322): while an answer is working, a compact collapsible `<details data-ask-steps>` under
 * the working line (attached to the current turn in `[data-ask-log]`) records each step, tool call/result, model-wait
 * heartbeat (updated in place) and error as plain text (`textContent`), folds into a one-line summary on the first
 * token, and stays folded in the transcript after `done`. `aria-live="off"` keeps ticking wait times out of screen
 * reader announcements; only step changes go through working.js's `aria-live` region.
 *
 * Plain script, no framework; a markup-only page without htmx still works. Styling classes are the lib's tokens.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocAskPageLoaded) return;
    window.__ocAskPageLoaded = true;

    var RECONNECT_MAX = 5;
    var RECONNECT_BASE_MS = 1000;
    var RECONNECT_CAP_MS = 8000;
    var DEFAULT_ENDPOINT = '/api/agent/sessions';
    var ARG_MAX_CHARS = 60;

    function csrfHeaders() {
        var token = document.querySelector('meta[name="_csrf"]');
        var header = document.querySelector('meta[name="_csrf_header"]');
        var h = {};
        if (token && header) {
            h[header.content] = token.content;
        }
        return h;
    }

    function failureText(status) {
        if (status === 503) { return 'Ask is not switched on for this server.'; }
        if (status === 401) { return 'You’ve been signed out. Sign in again to ask questions.'; }
        if (status === 403) { return 'Sign in with a full account to ask questions.'; }
        if (status === 404) { return 'This conversation is no longer available.'; }
        if (status === 429) { return 'Too many questions just now. Try again later.'; }
        if (status === 409) { return 'The previous answer is still running.'; }
        return 'Ask failed (' + status + ').';
    }

    /** "12 s", "2 min 10 s" — matches OconecoWorking.formatSeconds when working.js is absent. */
    function formatSeconds(total) {
        if (window.OconecoWorking && typeof window.OconecoWorking.formatSeconds === 'function') {
            return window.OconecoWorking.formatSeconds(total);
        }
        total = Math.max(0, Math.floor(total));
        if (total < 60) { return total + ' s'; }
        var s = total % 60;
        return Math.floor(total / 60) + ' min ' + (s < 10 ? '0' : '') + s + ' s';
    }

    function formatElapsedMs(ms) {
        if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) { return ''; }
        if (ms < 1000) { return Math.round(ms) + ' ms'; }
        if (ms < 60000) { return (ms / 1000).toFixed(1) + ' s'; }
        return formatSeconds(ms / 1000);
    }

    function truncate(text, max) {
        var s = String(text).replace(/\s+/g, ' ').trim();
        if (s.length <= max) { return s; }
        return s.slice(0, max - 1).trimEnd() + '\u2026';
    }

    function formatStepPrefix(step, maxSteps) {
        if (typeof step !== 'number' || !isFinite(step) || step <= 0) { return ''; }
        if (typeof maxSteps === 'number' && isFinite(maxSteps) && maxSteps > 0) {
            return 'Step ' + step + ' of ' + maxSteps;
        }
        return 'Step ' + step;
    }

    function joinPrefix(prefix, body) {
        if (prefix && body) { return prefix + ' \u00b7 ' + body; }
        return prefix || body || '';
    }

    function stripLeadingStep(message, hasStepPrefix) {
        var msg = String(message || '').trim();
        if (!hasStepPrefix || !msg) { return msg; }
        return msg.replace(/^Step\s+\d+(?:\s+of\s+\d+)?\s*[:\u00b7\-\u2013\u2014]\s*/i, '').trim();
    }

    /** Formats tool_call args as plain text: `'query'` when `args.query` is present, else truncated to ~60 chars. */
    function formatToolArgs(rawArgs) {
        if (rawArgs === undefined || rawArgs === null) { return ''; }
        var obj = null;
        if (typeof rawArgs === 'object') {
            obj = rawArgs;
        } else if (typeof rawArgs === 'string') {
            var trimmed = rawArgs.trim();
            if (!trimmed || trimmed === '{}') { return ''; }
            try {
                var parsed = JSON.parse(trimmed);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    obj = parsed;
                }
            } catch (e) {
                return truncate(trimmed, ARG_MAX_CHARS);
            }
            if (!obj) { return truncate(trimmed, ARG_MAX_CHARS); }
        } else {
            return truncate(String(rawArgs), ARG_MAX_CHARS);
        }
        if (typeof obj.query === 'string' && obj.query.trim() !== '') {
            return "'" + truncate(obj.query.trim(), 120) + "'";
        }
        if (Object.keys(obj).length === 0) { return ''; }
        var fallback = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(obj);
        return truncate(fallback, ARG_MAX_CHARS);
    }

    function formatToolResult(d) {
        var out = '';
        if (typeof d.hitCount === 'number' && isFinite(d.hitCount)) {
            out += ' \u2192 ' + d.hitCount + (d.hitCount === 1 ? ' hit' : ' hits');
        }
        if (typeof d.elapsedMs === 'number' && isFinite(d.elapsedMs) && d.elapsedMs >= 0) {
            out += ' (' + formatElapsedMs(d.elapsedMs) + ')';
        }
        return out;
    }

    var NETWORK_ERROR_TEXT = 'Connection interrupted or your session expired — reload the page and try again.';

    // The session message is only true when the request itself failed (issue #487). A TypeError thrown later, while
    // handling the answer, is a code bug and shows its own message. `requestFailed` is set by the fetch rejection handler.
    function networkErrorText(err, requestFailed) {
        if (requestFailed) {
            return NETWORK_ERROR_TEXT;
        }
        return err && err.message ? err.message : 'Ask is unavailable right now.';
    }

    // BEGIN report-window (extracted and run by tests/js/ask-report-window.test.js; keep it free of DOM and page globals)
    var REPORT_QUIET_MS = 30000; // same window as command-palette.js BEACON_QUIET_MS, so the two counts are comparable
    var reportSeen = {};

    /** True when this endpoint has not been reported inside the quiet window; records the report in `seen`. Status is always 0 here. */
    function shouldReport(seen, endpoint, now) {
        var key = String(endpoint || '').split('?')[0].split('#')[0];
        if (seen[key] !== undefined && now - seen[key] < REPORT_QUIET_MS) {
            return false;
        }
        seen[key] = now;
        return true;
    }
    // END report-window

    /**
     * Counts a network-level failure (status 0) with the same tiny payload command-palette.js sends: path only, never
     * question or answer text. At most one report per endpoint every 30 seconds, like the search window's noteFailure (issue #491).
     * `source` stays 'omnibar' on purpose: corpusminder's ClientErrorRules.SOURCES accepts only that value and
     * answers anything else with a 400.
     */
    function reportNetworkFailure(endpoint) {
        try {
            if (!shouldReport(reportSeen, endpoint, Date.now())) { return; }
            fetch('/api/v1/client-errors', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ source: 'omnibar', endpoint: String(endpoint || '').split('?')[0].split('#')[0], status: 0 }),
                keepalive: true
            }).catch(function () { /* a beacon failure must never raise another error */ });
        } catch (e) { /* same */ }
    }

    // Elements already set up. A WeakSet, not an attribute (UI-TPL-07): htmx's history cache stores the page as an HTML
    // string, so an attribute would come back on a NEW element with no listeners and make it look set up (oconeco-ui#391).
    var bound = typeof WeakSet === 'function' ? new WeakSet() : null;

    function init(root) {
        if (bound) {
            if (bound.has(root)) { return; }
            bound.add(root);
        }
        var sessionId = root.getAttribute('data-ask-session');
        var endpoint = root.getAttribute('data-ask-endpoint') || DEFAULT_ENDPOINT;
        var log = root.querySelector('[data-ask-log]');
        var form = root.querySelector('[data-ask-form]');
        var field = form ? form.querySelector('input[type="text"], textarea') : null;
        var sendBtn = form ? form.querySelector('button[type="submit"]') : null;
        // Two markers tell a snapshot apart (oconeco-ui#391): `data-ask-sending` = the question's POST is still pending, no run
        // is known to exist; `data-ask-live` = the POST was accepted, a run is in flight and a restored page re-attaches to it.
        var live = root.querySelector('[data-ask-live]');
        var sending = root.querySelector('[data-ask-sending]');
        var source = null;
        var busy = false;
        var run = 0;        // bumped by every follow-up; a late POST response for an older one opens no stream
        var stoppedRun = 0; // the run Stop was pressed on
        var activeRunLog = null;
        var reconnectTimer = null; // a pending re-open after a dropped connection (issue #376)
        var reconnectTries = 0;    // consecutive drops without a frame in between
        var runStartedAt = 0;
        var mdBtn = root.querySelector('[data-ask-markdown]');
        var workEl = root.querySelector('[data-working]');
        var work = workEl && window.OconecoWorking ? window.OconecoWorking.mount(workEl, { onStop: stopAnswer }) : null;
        if (!sessionId || !log) {
            return;
        }

        function cleanup() {
            closeStream();
            if (work && typeof work.destroy === 'function') { work.destroy(); }
            document.removeEventListener('htmx:beforeCleanupElement', onCleanup);
        }

        function onCleanup(event) {
            if (event.target === root || (event.target && event.target.contains && event.target.contains(root))) {
                cleanup();
            }
        }
        document.addEventListener('htmx:beforeCleanupElement', onCleanup);

        // Markdown on/off (oconeco-ui#249): the saved choice arrives as <meta name="oconeco-ask-markdown" content="on|off">
        // (absent = on) and is saved back on the heuresis panel as `askMarkdown`, the same place as `askIn`.
        function markdownOn() {
            var m = document.querySelector('meta[name="oconeco-ask-markdown"]');
            return !(m && m.content === 'off');
        }

        // The raw Markdown of a finished answer also lives in `data-ask-raw`: the element's property (`oconecoRaw`) is gone
        // after a Back restore, and the rendered HTML alone would re-render as one run-on paragraph (oconeco-ui#391).
        function showAnswer(el, raw) {
            el.setAttribute('data-ask-raw', String(raw == null ? '' : raw));
            if (window.OconecoMarkdown) {
                window.OconecoMarkdown.show(el, raw, markdownOn());
            } else {
                el.textContent = raw;
            }
        }

        /** A finished answer is shown as markdown; while it streams it is plain text. */
        function finishAnswer() {
            if (live && live.oconecoRaw) { showAnswer(live, live.oconecoRaw); }
        }

        function renderAnswers() {
            root.querySelectorAll('[data-ask-answer]').forEach(function (el) {
                if (el.hasAttribute('data-ask-live') || el.hasAttribute('data-ask-sending')) { return; } // still sending or streaming: rendered when it finishes
                if (el.oconecoRaw === undefined) {
                    el.oconecoRaw = el.hasAttribute('data-ask-raw') ? el.getAttribute('data-ask-raw') : el.textContent;
                }
                showAnswer(el, el.oconecoRaw);
            });
        }

        function syncMdBtn() {
            if (!mdBtn) { return; }
            var on = markdownOn();
            mdBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
            mdBtn.textContent = on ? 'Markdown: on' : 'Markdown: off';
        }

        function saveMarkdown(on) {
            var prefs = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
            if (!prefs || !prefs.content) { return; }
            var headers = Object.assign({ 'Content-Type': 'application/json' }, csrfHeaders());
            fetch(prefs.content, { method: 'PUT', credentials: 'same-origin', headers: headers, body: JSON.stringify({ panelId: 'heuresis', askMarkdown: on }) })
                .catch(function () { /* a lost save only costs the remembered choice */ });
        }

        if (mdBtn) {
            mdBtn.addEventListener('click', function () {
                var on = !markdownOn();
                var m = document.querySelector('meta[name="oconeco-ask-markdown"]');
                if (!m) {
                    m = document.createElement('meta');
                    m.name = 'oconeco-ask-markdown';
                    document.head.appendChild(m);
                }
                m.content = on ? 'on' : 'off';
                syncMdBtn();
                renderAnswers();
                saveMarkdown(on);
            });
        }

        function setBusy(on) {
            busy = on;
            root.setAttribute('aria-busy', on ? 'true' : 'false');
            if (field) { field.disabled = on; }
            if (sendBtn) { sendBtn.disabled = on; }
        }

        function workStart(text) {
            runStartedAt = Date.now();
            if (work) { work.start(text); }
        }

        /** A new step, or the same step again (any event is a sign of life). `d.step` / `d.maxSteps` give n of N when sent. */
        function workStep(text, d) {
            if (!work) { return; }
            var count = d && typeof d.step === 'number' ? { n: d.step, of: typeof d.maxSteps === 'number' ? d.maxSteps : 0 } : null;
            if (work.state !== 'running') {
                work.start(text, count);
            } else {
                work.step(text, count);
            }
        }

        function workEnd() {
            if (work) { work.hide(); }
        }

        function createRunLog(startedAt) {
            return {
                startedAt: startedAt || Date.now(),
                details: null,
                summary: null,
                list: null,
                step: null,
                maxSteps: null,
                highestStep: 0,
                statusCount: 0,
                toolCallCount: 0,
                errorCount: 0,
                pendingTools: [],
                activeWaitRow: null,
                lastWorkingStep: null,
                folded: false,
                finishedAt: null,
                lastSeq: -1,
                answered: false
            };
        }

        function resetStepLog(state) {
            if (state.details && state.details.parentNode) {
                state.details.parentNode.removeChild(state.details);
            }
            state.details = null;
            state.summary = null;
            state.list = null;
            state.step = null;
            state.maxSteps = null;
            state.highestStep = 0;
            state.statusCount = 0;
            state.toolCallCount = 0;
            state.errorCount = 0;
            state.pendingTools = [];
            state.activeWaitRow = null;
            state.lastWorkingStep = null;
            state.folded = false;
            state.finishedAt = null;
        }

        function ensureStepLog(state) {
            if (state.details) { return state.details; }
            var details = document.createElement('details');
            details.setAttribute('data-ask-steps', '');
            details.setAttribute('aria-live', 'off');
            details.open = true;
            details.className = 'text-xs text-ink';

            var summary = document.createElement('summary');
            summary.setAttribute('data-ask-steps-summary', '');
            summary.className = 'cursor-pointer select-none text-ink tabular-nums';
            summary.textContent = 'Steps';

            var list = document.createElement('ol');
            list.setAttribute('data-ask-steps-list', '');
            list.className = 'mt-1 list-none space-y-0.5 border-l border-line pl-2.5 text-ink tabular-nums';

            details.appendChild(summary);
            details.appendChild(list);

            if (live && live.parentNode === log) {
                log.insertBefore(details, live);
            } else {
                log.appendChild(details);
            }

            state.details = details;
            state.summary = summary;
            state.list = list;
            return details;
        }

        function updateStepContext(state, d) {
            if (!d || typeof d !== 'object') { return; }
            if (typeof d.step === 'number' && isFinite(d.step) && d.step > 0) {
                state.step = d.step;
                if (d.step > state.highestStep) { state.highestStep = d.step; }
            }
            if (typeof d.maxSteps === 'number' && isFinite(d.maxSteps) && d.maxSteps > 0) {
                state.maxSteps = d.maxSteps;
            }
        }

        function currentStepPrefix(state, d) {
            var step = (d && typeof d.step === 'number' && isFinite(d.step) && d.step > 0) ? d.step : state.step;
            var maxSteps = (d && typeof d.maxSteps === 'number' && isFinite(d.maxSteps) && d.maxSteps > 0) ? d.maxSteps : state.maxSteps;
            return formatStepPrefix(step, maxSteps);
        }

        function appendStepRow(state, kind, text) {
            ensureStepLog(state);
            var li = document.createElement('li');
            li.setAttribute('data-ask-step-kind', kind);
            li.className = kind === 'error' ? 'text-bad break-words' : 'break-words';
            li.textContent = text;
            state.list.appendChild(li);
            return li;
        }

        function updateSummary(state, includeElapsed) {
            if (!state.summary) { return; }
            var parts = [];
            var steps = state.highestStep > 0 ? state.highestStep : state.statusCount;
            if (steps > 0) {
                parts.push(steps + (steps === 1 ? ' step' : ' steps'));
            }
            if (state.toolCallCount > 0) {
                parts.push(state.toolCallCount + (state.toolCallCount === 1 ? ' tool call' : ' tool calls'));
            }
            if (parts.length === 0) {
                parts.push(state.errorCount > 0 ? (state.errorCount === 1 ? '1 error' : state.errorCount + ' errors') : 'Steps');
            }
            if (includeElapsed) {
                var end = state.finishedAt !== null ? state.finishedAt : Date.now();
                parts.push(formatSeconds((end - state.startedAt) / 1000));
            }
            state.summary.textContent = parts.join(' \u00b7 ');
        }

        function foldStepLog(state) {
            if (!state || !state.details || state.folded) { return; }
            state.folded = true;
            updateSummary(state, true);
            state.details.open = false;
        }

        function finalizeStepLog(state, keepOpenIfUnfolded) {
            if (!state || !state.details) { return; }
            if (state.finishedAt === null) { state.finishedAt = Date.now(); }
            updateSummary(state, true);
            if (!state.folded && !keepOpenIfUnfolded && state.errorCount === 0) {
                state.folded = true;
                state.details.open = false;
            }
        }

        /** Stop (button or Esc): drops the stream and frees the page. The server is not told, so it may still finish the answer. */
        function stopAnswer() {
            stoppedRun = run;
            closeStream();
            workEnd();
            setBusy(false);
            finalizeStepLog(activeRunLog, true);
            if (live) { live.removeAttribute('data-ask-live'); live.removeAttribute('data-ask-sending'); }
            finishAnswer();
            addNote('Stopped. Send a follow-up when you are ready.');
            if (field) { field.focus(); }
        }

        function addNote(text) {
            var note = document.createElement('div');
            note.className = 'text-xs text-ink-muted';
            note.setAttribute('data-ask-note', '');
            note.textContent = text;
            log.appendChild(note);
            return note;
        }

        function addTurn(question) {
            var q = document.createElement('div');
            q.className = 'rounded-sm bg-surface-2 px-3 py-2 text-ink whitespace-pre-wrap break-words';
            q.setAttribute('data-ask-question', '');
            q.textContent = question;
            live = document.createElement('div');
            live.className = 'text-ink whitespace-pre-wrap break-words';
            live.setAttribute('data-ask-answer', '');
            live.setAttribute('data-ask-sending', ''); // becomes data-ask-live once the POST is accepted
            log.appendChild(q);
            log.appendChild(live);
            window.scrollTo(0, document.body.scrollHeight);
        }

        function closeStream() {
            if (reconnectTimer !== null) {
                clearTimeout(reconnectTimer);
                reconnectTimer = null;
            }
            reconnectTries = 0;
            if (source) {
                source.close();
                source = null;
            }
        }

        // `resumeLog` is the run log of a stream that dropped: the new stream keeps its clock and replays into it.
        function stream(resumeLog) {
            closeStream();
            if (typeof EventSource === 'undefined') {
                addNote('This browser cannot stream answers.');
                if (live) { live.removeAttribute('data-ask-live'); }
                setBusy(false);
                return;
            }
            var es = new EventSource(endpoint + '/' + encodeURIComponent(sessionId) + '/events', { withCredentials: true });
            source = es;
            var reconnecting = !!resumeLog;
            var runLog = resumeLog || createRunLog(runStartedAt);
            var answered = reconnecting ? !!runLog.answered : false;
            var decided = !reconnecting; // a reconnect decides on its first frame other than `connected`
            var connSeq = null; // the last id seen on THIS connection; a repeat of it is an id-less frame (issue #444)
            activeRunLog = runLog;
            function parseSeq(id) {
                if (typeof id !== 'string' || id === '' || !/^\d+$/.test(id)) { return null; }
                return parseInt(id, 10);
            }
            function clearAnswer() {
                answered = false;
                runLog.answered = false;
                if (live) { live.textContent = ''; live.oconecoRaw = ''; }
                // the replay about to render repeats the failure frame, so its earlier note goes (issue #435)
                (runLog.errorNotes || []).forEach(function (n) { if (n.parentNode) { n.parentNode.removeChild(n); } });
                runLog.errorNotes = [];
                resetStepLog(runLog);
            }
            // One gate for every frame. A bare `error` (a dropped connection, no data) is never progress. The `connected`
            // status the server sends first on every connection is neutral. On a reconnect the first other frame decides:
            // with an id the stream continues the run (keep what is shown, skip ids already rendered; a jump past
            // last + 1 means events fell out of the server's replay buffer); without an id it is the full replay of a
            // finished run, so clear once and render it all.
            function onJson(name, handler) {
                return function (event) {
                    if (!root.isConnected) { cleanup(); return; }
                    if (!event || typeof event.data !== 'string') { return; }
                    var d;
                    try { d = JSON.parse(event.data); } catch (e) { return; } // a malformed frame is skipped
                    var neutral = name === 'status' && d && d.message === 'connected'
                        && !(typeof d.step === 'number' && d.step > 0) && !d.phase;
                    var seq = parseSeq(event.lastEventId);
                    if (!decided) {
                        if (neutral) { return; }
                        decided = true;
                        if (seq === null || runLog.lastSeq < 0) {
                            clearAnswer();
                            runLog.lastSeq = -1;
                        } else if (seq > runLog.lastSeq + 1) {
                            addNote('Part of the answer may be missing: the connection dropped and some of it could not be recovered.');
                        }
                    }
                    if (seq !== null) {
                        // A browser keeps the previous lastEventId for an id-less frame, so on a first connection a
                        // `done` or server `error` frame can look like a duplicate: never skip those (issue #435).
                        // On a resumed stream the same holds once this connection has delivered an id: a repeat of that
                        // id is the browser's stale value, not a replayed frame (issue #444).
                        var terminal = name === 'done' || name === 'error';
                        var idLess = seq === connSeq;
                        connSeq = seq;
                        if (seq <= runLog.lastSeq && !(terminal && (!reconnecting || idLess))) { return; } // already rendered before the drop
                        runLog.lastSeq = seq;
                    }
                    if (!neutral) { reconnectTries = 0; } // real progress only
                    try { handler(d); } catch (e) { /* a handler failure skips the frame */ }
                };
            }
            // A first stream replays the current answer from its first event, so it starts the live answer and step log
            // over. A reconnect keeps them and decides on its first frame (see onJson). A dropped connection is never left
            // to the browser's own reconnect: that one sends Last-Event-ID, which the server can only honour for ids.
            es.addEventListener('open', function () {
                if (!root.isConnected) { cleanup(); return; }
                if (reconnecting) { return; }
                clearAnswer();
            });
            es.addEventListener('status', onJson('status', function (d) {
                if (!d) { return; }
                updateStepContext(runLog, d);
                if (typeof d.waitingSeconds === 'number' && isFinite(d.waitingSeconds)) {
                    var target = (typeof d.model === 'string' && d.model.trim()) ? d.model.trim()
                        : (typeof d.provider === 'string' && d.provider.trim()) ? d.provider.trim()
                        : '';
                    var prefix = currentStepPrefix(runLog, d);
                    var waitBase = target ? 'waiting on ' + target : (stripLeadingStep(d.message, !!prefix) || 'waiting on model');
                    var waitText = joinPrefix(prefix, waitBase + ' ' + formatSeconds(d.waitingSeconds));
                    if (runLog.activeWaitRow && runLog.activeWaitRow.step === runLog.step) {
                        runLog.activeWaitRow.li.setAttribute('data-ask-step-kind', 'wait');
                        runLog.activeWaitRow.li.textContent = waitText;
                    } else {
                        var waitLi = appendStepRow(runLog, 'wait', waitText);
                        runLog.activeWaitRow = { li: waitLi, step: runLog.step };
                    }
                    updateSummary(runLog, false);
                    // Only step changes go to working.js's aria-live region, never ticking seconds.
                    if (work) {
                        if (typeof d.step === 'number' && isFinite(d.step) && d.step > 0 && d.step !== runLog.lastWorkingStep) {
                            workStep(target ? 'Waiting on ' + target : (d.message || 'Waiting on model'), d);
                            runLog.lastWorkingStep = d.step;
                        } else if (work.state === 'running') {
                            work.beat();
                        }
                    }
                    return;
                }
                workStep(d.message === 'connected' ? 'Thinking' : (d.message || 'Working'), d);
                if (typeof d.step === 'number' && isFinite(d.step) && d.step > 0) {
                    runLog.lastWorkingStep = d.step;
                }
                if (d.message === 'connected' && !(typeof d.step === 'number' && d.step > 0) && !d.phase) {
                    return;
                }
                var statusPrefix = currentStepPrefix(runLog, d);
                var statusBody = stripLeadingStep(d.message, !!statusPrefix);
                var statusText = joinPrefix(statusPrefix, statusBody);
                if (statusText) {
                    runLog.activeWaitRow = null;
                    var statusLi = appendStepRow(runLog, d.phase === 'model' ? 'model' : 'status', statusText);
                    if (!(typeof d.step === 'number' && isFinite(d.step) && d.step > 0)) {
                        runLog.statusCount += 1;
                    }
                    if (d.phase === 'model') {
                        runLog.activeWaitRow = { li: statusLi, step: runLog.step };
                    }
                    updateSummary(runLog, false);
                }
            }));
            es.addEventListener('tool_call', onJson('tool_call', function (d) {
                if (!d) { return; }
                updateStepContext(runLog, d);
                var name = typeof d.toolName === 'string' && d.toolName ? d.toolName : 'tool';
                workStep('Looking things up (' + name + ')', d);
                if (typeof d.step === 'number' && isFinite(d.step) && d.step > 0) {
                    runLog.lastWorkingStep = d.step;
                }
                runLog.activeWaitRow = null;
                runLog.toolCallCount += 1;
                var prefix = currentStepPrefix(runLog, d);
                var argPart = formatToolArgs(d.args);
                var label = argPart ? name + ' ' + argPart : name;
                var li = appendStepRow(runLog, 'tool', joinPrefix(prefix, label));
                runLog.pendingTools.push({ toolName: d.toolName || '', prefix: prefix, label: label, li: li });
                updateSummary(runLog, false);
            }));
            es.addEventListener('tool_result', onJson('tool_result', function (d) {
                if (!d) { return; }
                updateStepContext(runLog, d);
                if (work && work.state === 'running') { work.beat(); }
                runLog.activeWaitRow = null;
                var suffix = formatToolResult(d);
                var matchIdx = -1;
                for (var i = 0; i < runLog.pendingTools.length; i++) {
                    if (!d.toolName || runLog.pendingTools[i].toolName === d.toolName) {
                        matchIdx = i;
                        break;
                    }
                }
                if (matchIdx !== -1) {
                    var entry = runLog.pendingTools.splice(matchIdx, 1)[0];
                    if (suffix) {
                        entry.li.textContent = joinPrefix(entry.prefix, entry.label + suffix);
                    }
                } else if (d.toolName || suffix) {
                    runLog.toolCallCount += 1;
                    var prefix = currentStepPrefix(runLog, d);
                    var label = (d.toolName || 'tool') + suffix;
                    appendStepRow(runLog, 'tool', joinPrefix(prefix, label));
                }
                updateSummary(runLog, false);
            }));
            es.addEventListener('token', onJson('token', function (d) {
                if (!answered) {
                    workStep('Writing the answer', null);
                    foldStepLog(runLog);
                } else if (work) {
                    work.beat();
                }
                answered = true;
                runLog.answered = true;
                if (live && d && typeof d.content === 'string') {
                    if (window.OconecoMarkdown) { window.OconecoMarkdown.stream(live, d.content); } else { live.textContent += d.content; }
                }
            }));
            es.addEventListener('error', onJson('error', function (d) {
                if (d && d.message) {
                    updateStepContext(runLog, d);
                    runLog.activeWaitRow = null;
                    runLog.errorCount += 1;
                    var prefix = currentStepPrefix(runLog, d);
                    appendStepRow(runLog, 'error', joinPrefix(prefix, 'Error: ' + String(d.message).trim()));
                    updateSummary(runLog, false);
                    (runLog.errorNotes = runLog.errorNotes || []).push(addNote('The answer failed: ' + d.message));
                }
            }));
            es.addEventListener('done', onJson('done', function (d) {
                closeStream();
                workEnd();
                setBusy(false);
                if (d && typeof d.stepCount === 'number' && isFinite(d.stepCount) && d.stepCount > runLog.highestStep) {
                    runLog.highestStep = d.stepCount;
                }
                finalizeStepLog(runLog, d && d.status === 'ERROR');
                if (d && d.answeredAtCap) { addNote('Stopped searching at the step limit and answered from what was found.'); }
                if (!answered && d && d.status !== 'ERROR' && live && live.textContent === '') { addNote('No answer came back.'); }
                if (live) { live.removeAttribute('data-ask-live'); }
                finishAnswer();
                if (field) { field.focus(); }
            }));
            // A bare 'error' (no data) is a dropped connection. Close it and open a fresh stream after a short delay
            // (a full replay, see above), up to RECONNECT_MAX tries in a row; then give up with the friendly note.
            es.onerror = function (event) {
                if (!root.isConnected) { cleanup(); return; }
                // A server `event: error` frame (it carries data) also reaches this handler: not a dropped connection.
                if (event && typeof event.data === 'string') { return; }
                if (source !== es) { return; }
                if (reconnectTries >= RECONNECT_MAX) {
                    closeStream();
                    workEnd();
                    setBusy(false);
                    finalizeStepLog(runLog, true);
                    if (live) { live.removeAttribute('data-ask-live'); }
                    finishAnswer();
                    addNote(NETWORK_ERROR_TEXT);
                    return;
                }
                var tries = reconnectTries + 1;
                closeStream(); // also resets the counter and clears any timer, so set the counter after
                reconnectTries = tries;
                reconnectTimer = setTimeout(function () {
                    reconnectTimer = null;
                    if (!root.isConnected) { cleanup(); return; }
                    var keep = reconnectTries;
                    stream(runLog);
                    reconnectTries = keep; // stream() starts with closeStream(); a frame resets it
                }, Math.min(RECONNECT_BASE_MS * Math.pow(2, tries - 1), RECONNECT_CAP_MS));
            };
        }

        if (form) {
            form.addEventListener('submit', function (event) {
                event.preventDefault();
                var text = field ? field.value.trim() : '';
                if (text === '' || busy) {
                    return;
                }
                field.value = '';
                addTurn(text);
                var turnLive = live; // this turn's answer slot: a later turn replaces `live`
                setBusy(true);
                var thisRun = ++run;
                workStart('Thinking');
                var requestFailed = false; // true only when fetch() itself rejected (no response at all)
                fetch(endpoint + '/' + encodeURIComponent(sessionId) + '/messages', {
                    method: 'POST',
                    headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, csrfHeaders()),
                    credentials: 'same-origin',
                    body: JSON.stringify({ message: text })
                }).catch(function (e) {
                    requestFailed = true;
                    reportNetworkFailure(endpoint);
                    throw e;
                }).then(function (response) {
                    if (!response.ok) { throw new Error(failureText(response.status)); }
                    if (!root.isConnected) { cleanup(); return; } // the page was left during the POST: this copy is detached, open no stream
                    if (thisRun !== run || stoppedRun === thisRun) { turnLive.removeAttribute('data-ask-sending'); return; } // Stop was pressed during the POST: no stream
                    turnLive.removeAttribute('data-ask-sending');
                    turnLive.setAttribute('data-ask-live', ''); // accepted: a restored page may now re-attach
                    stream();
                }).catch(function (e) {
                    // No stream will ever fill this turn's answer: it must not stay marked, or a restored page
                    // would re-attach and replay the previous run under this question (oconeco-ui#391).
                    turnLive.removeAttribute('data-ask-sending');
                    turnLive.removeAttribute('data-ask-live');
                    if (live === turnLive) { live = null; }
                    if (stoppedRun !== thisRun) {
                        workEnd();
                        setBusy(false);
                    }
                    addNote(networkErrorText(e, requestFailed));
                });
            });
        }

        syncMdBtn();
        renderAnswers();
        // A live answer element means a run was accepted and in flight when this markup was written: the server said so
        // (`data-ask-running="true"`), or the page was left mid-stream and restored from htmx's history cache, which
        // keeps `data-ask-running="false"`, disabled controls and a half-written answer. Either way the stream replays
        // the answer from its first token, so start it empty and attach (a finished run is replayed in full).
        // A sending answer means the page was left while the POST was pending: nobody knows whether the server took the
        // question, so open no stream (it could replay the previous run), free the form and say so.
        if (sending) {
            sending.removeAttribute('data-ask-sending');
            sending.textContent = '';
            sending.removeAttribute('data-ask-raw');
            sending.oconecoRaw = '';
            live = null;
            setBusy(false);
            workEnd(); // the snapshot keeps the working line visible; nothing is in flight (oconeco-ui#440)
            addNote('You left this page while your question was being sent. Reload to see whether it was answered.');
            if (field) { field.focus(); }
        } else if (live) {
            // The step log the restored markup holds for this answer sits right before it; the replay builds its own.
            var prev = live.previousElementSibling;
            if (prev && prev.hasAttribute('data-ask-steps') && prev.parentNode) { prev.parentNode.removeChild(prev); }
            live.textContent = '';
            live.removeAttribute('data-ask-raw');
            live.oconecoRaw = '';
            setBusy(true);
            workStart('Thinking');
            stream();
        } else {
            setBusy(false); // a restored page may carry the disabled controls of a follow-up that was in flight
            workEnd();      // ...and a visible working line (oconeco-ui#440)
            if (field) { field.focus(); }
        }
    }

    function initAll() {
        document.querySelectorAll('[data-ask-page]').forEach(init);
    }

    // A swapped-in Ask page (UI-TPL-07, oconeco-ui#335): the load-once guard stops a repeated script run from
    // setting it up, so set up each new [data-ask-page] from htmx's load event (what htmx.onLoad listens to; this
    // form works whatever order htmx and this file load in). init() skips an element it already bound.
    document.addEventListener('htmx:load', function (event) {
        var elt = event.detail && event.detail.elt;
        if (!elt || !elt.querySelectorAll) { return; }
        if (elt.matches('[data-ask-page]')) { init(elt); }
        elt.querySelectorAll('[data-ask-page]').forEach(init);
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAll);
    } else {
        initAll();
    }
})();
