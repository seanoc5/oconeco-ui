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
 *   GET  {endpoint}/{id}/events     SSE: status, tool_call, token {content}, error {message}, done {status, answeredAtCap}
 * Attaching to a running session must REPLAY the current answer from its first token: the page starts the live
 * answer empty and appends whatever arrives, so a stream that only sent new tokens would drop the start.
 *
 * Waiting is shown with the shared working indicator (oconeco/working, js/working.js, oconeco-ui#204), the same line the
 * side panel uses: same step wording, n of N when the server sends it, seconds, the stall notice, and Stop. Without
 * working.js on the page the answer still streams; there is just no progress line.
 *
 * Plain script, no framework; a markup-only page without htmx still works. Styling classes are the lib's tokens.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocAskPageLoaded) return;
    window.__ocAskPageLoaded = true;

    var DEFAULT_ENDPOINT = '/api/agent/sessions';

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

    // Not an attribute: htmx's history cache stores HTML, so a restored page would look bound with no listeners (oconeco-ui#335).
    var bound = new WeakSet();

    function init(root) {
        if (bound.has(root)) {
            return;
        }
        bound.add(root);
        root.setAttribute('data-ask-bound', '');
        var sessionId = root.getAttribute('data-ask-session');
        var endpoint = root.getAttribute('data-ask-endpoint') || DEFAULT_ENDPOINT;
        var log = root.querySelector('[data-ask-log]');
        var form = root.querySelector('[data-ask-form]');
        var field = form ? form.querySelector('input[type="text"], textarea') : null;
        var sendBtn = form ? form.querySelector('button[type="submit"]') : null;
        var live = root.querySelector('[data-ask-live]');
        var source = null;
        var busy = false;
        var run = 0;        // bumped by every follow-up; a late POST response for an older one opens no stream
        var stoppedRun = 0; // the run Stop was pressed on
        var mdBtn = root.querySelector('[data-ask-markdown]');
        var workEl = root.querySelector('[data-working]');
        var work = workEl && window.OconecoWorking ? window.OconecoWorking.mount(workEl, { onStop: stopAnswer }) : null;
        if (!sessionId || !log) {
            return;
        }

        // Markdown on/off (oconeco-ui#249): the saved choice arrives as <meta name="oconeco-ask-markdown" content="on|off">
        // (absent = on) and is saved back on the heuresis panel as `askMarkdown`, the same place as `askIn`.
        function markdownOn() {
            var m = document.querySelector('meta[name="oconeco-ask-markdown"]');
            return !(m && m.content === 'off');
        }

        function showAnswer(el, raw) {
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
                if (el.hasAttribute('data-ask-live')) { return; } // still streaming: rendered when it finishes
                if (el.oconecoRaw === undefined) { el.oconecoRaw = el.textContent; }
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
            if (work) { work.start(text); }
        }

        /** A new step, or the same step again (any event is a sign of life). `d.step` / `d.maxSteps` give n of N when sent. */
        function workStep(text, d) {
            if (!work) { return; }
            var count = d && typeof d.step === 'number' ? { n: d.step, of: typeof d.maxSteps === 'number' ? d.maxSteps : 0 } : null;
            if (work.state !== 'running') {
                work.start(text);
            } else {
                work.step(text, count);
            }
        }

        function workEnd() {
            if (work) { work.hide(); }
        }

        /** Stop (button or Esc): drops the stream and frees the page. The server is not told, so it may still finish the answer. */
        function stopAnswer() {
            stoppedRun = run;
            closeStream();
            workEnd();
            setBusy(false);
            if (live) { live.removeAttribute('data-ask-live'); }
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
        }

        function addTurn(question) {
            var q = document.createElement('div');
            q.className = 'rounded-sm bg-surface-2 px-3 py-2 text-ink whitespace-pre-wrap break-words';
            q.setAttribute('data-ask-question', '');
            q.textContent = question;
            live = document.createElement('div');
            live.className = 'text-ink whitespace-pre-wrap break-words';
            live.setAttribute('data-ask-answer', '');
            live.setAttribute('data-ask-live', '');
            log.appendChild(q);
            log.appendChild(live);
            window.scrollTo(0, document.body.scrollHeight);
        }

        function closeStream() {
            if (source) {
                source.close();
                source = null;
            }
        }

        function stream() {
            closeStream();
            if (typeof EventSource === 'undefined') {
                addNote('This browser cannot stream answers.');
                setBusy(false);
                return;
            }
            var es = new EventSource(endpoint + '/' + encodeURIComponent(sessionId) + '/events', { withCredentials: true });
            source = es;
            var answered = false;
            function onJson(handler) {
                return function (event) {
                    try { handler(JSON.parse(event.data)); } catch (e) { /* a malformed frame is skipped */ }
                };
            }
            // Every (re)connect replays the current answer from its first token, so start the live answer over:
            // an automatic reconnect after a network blip would otherwise append the replay to the text already shown.
            es.addEventListener('open', function () { if (live) { live.textContent = ''; live.oconecoRaw = ''; } });
            es.addEventListener('status', onJson(function (d) { workStep(d.message === 'connected' ? 'Thinking' : d.message, d); }));
            es.addEventListener('tool_call', onJson(function (d) { workStep('Looking things up (' + d.toolName + ')', d); }));
            es.addEventListener('token', onJson(function (d) {
                if (!answered) {
                    workStep('Writing the answer', null);
                } else if (work) {
                    work.beat();
                }
                answered = true;
                if (live) {
                    if (window.OconecoMarkdown) { window.OconecoMarkdown.stream(live, d.content); } else { live.textContent += d.content; }
                }
            }));
            es.addEventListener('error', onJson(function (d) {
                if (d && d.message) { addNote('The answer failed: ' + d.message); }
            }));
            es.addEventListener('done', onJson(function (d) {
                closeStream();
                workEnd();
                setBusy(false);
                if (d && d.answeredAtCap) { addNote('Stopped searching at the step limit and answered from what was found.'); }
                if (!answered && d && d.status !== 'ERROR' && live && live.textContent === '') { addNote('No answer came back.'); }
                if (live) { live.removeAttribute('data-ask-live'); }
                finishAnswer();
                if (field) { field.focus(); }
            }));
            // A bare 'error' (no data) is a dropped connection; EventSource would reconnect forever.
            es.onerror = function () {
                if (source === es && es.readyState === 2) {
                    closeStream();
                    workEnd();
                    setBusy(false);
                    if (live) { live.removeAttribute('data-ask-live'); }
                    finishAnswer();
                    addNote('The connection dropped. Send a follow-up to try again.');
                }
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
                setBusy(true);
                var thisRun = ++run;
                workStart('Thinking');
                fetch(endpoint + '/' + encodeURIComponent(sessionId) + '/messages', {
                    method: 'POST',
                    headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, csrfHeaders()),
                    credentials: 'same-origin',
                    body: JSON.stringify({ message: text })
                }).then(function (response) {
                    if (!response.ok) { throw new Error(failureText(response.status)); }
                    if (thisRun !== run || stoppedRun === thisRun) { return; } // Stop was pressed during the POST: no stream
                    stream();
                }).catch(function (e) {
                    if (stoppedRun !== thisRun) {
                        workEnd();
                        setBusy(false);
                    }
                    addNote(e && e.message ? e.message : 'Ask is unavailable right now.');
                });
            });
        }

        syncMdBtn();
        renderAnswers();
        if (root.getAttribute('data-ask-running') === 'true' && live) {
            live.textContent = ''; // the stream replays this answer from its first token
            setBusy(true);
            workStart('Thinking');
            stream();
        } else if (field) {
            field.focus();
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
