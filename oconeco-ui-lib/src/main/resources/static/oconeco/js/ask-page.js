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
 * Plain script, no framework; a markup-only page without htmx still works. Styling classes are the lib's tokens.
 */
(function () {
    'use strict';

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

    function init(root) {
        if (root.hasAttribute('data-ask-bound')) {
            return;
        }
        root.setAttribute('data-ask-bound', '');
        var sessionId = root.getAttribute('data-ask-session');
        var endpoint = root.getAttribute('data-ask-endpoint') || DEFAULT_ENDPOINT;
        var log = root.querySelector('[data-ask-log]');
        var statusEl = root.querySelector('[data-ask-status]');
        var form = root.querySelector('[data-ask-form]');
        var field = form ? form.querySelector('input[type="text"], textarea') : null;
        var sendBtn = form ? form.querySelector('button[type="submit"]') : null;
        var live = root.querySelector('[data-ask-live]');
        var source = null;
        var busy = false;
        if (!sessionId || !log) {
            return;
        }

        function setBusy(on) {
            busy = on;
            root.setAttribute('aria-busy', on ? 'true' : 'false');
            if (field) { field.disabled = on; }
            if (sendBtn) { sendBtn.disabled = on; }
        }

        function setStatus(text) {
            if (statusEl) { statusEl.textContent = text || ''; }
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
            es.addEventListener('open', function () { if (live) { live.textContent = ''; } });
            es.addEventListener('status', onJson(function (d) { setStatus(d.message === 'connected' ? 'Thinking…' : d.message); }));
            es.addEventListener('tool_call', onJson(function (d) { setStatus('Looking things up (' + d.toolName + ')…'); }));
            es.addEventListener('token', onJson(function (d) {
                answered = true;
                setStatus('');
                if (live) { live.textContent += d.content; }
            }));
            es.addEventListener('error', onJson(function (d) {
                if (d && d.message) { addNote('The answer failed: ' + d.message); }
            }));
            es.addEventListener('done', onJson(function (d) {
                closeStream();
                setStatus('');
                setBusy(false);
                if (d && d.answeredAtCap) { addNote('Stopped searching at the step limit and answered from what was found.'); }
                if (!answered && d && d.status !== 'ERROR' && live && live.textContent === '') { addNote('No answer came back.'); }
                if (live) { live.removeAttribute('data-ask-live'); }
                if (field) { field.focus(); }
            }));
            // A bare 'error' (no data) is a dropped connection; EventSource would reconnect forever.
            es.onerror = function () {
                if (source === es && es.readyState === 2) {
                    closeStream();
                    setStatus('');
                    setBusy(false);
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
                setStatus('Thinking…');
                fetch(endpoint + '/' + encodeURIComponent(sessionId) + '/messages', {
                    method: 'POST',
                    headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, csrfHeaders()),
                    credentials: 'same-origin',
                    body: JSON.stringify({ message: text })
                }).then(function (response) {
                    if (!response.ok) { throw new Error(failureText(response.status)); }
                    stream();
                }).catch(function (e) {
                    setStatus('');
                    setBusy(false);
                    addNote(e && e.message ? e.message : 'Ask is unavailable right now.');
                });
            });
        }

        if (root.getAttribute('data-ask-running') === 'true' && live) {
            live.textContent = ''; // the stream replays this answer from its first token
            setBusy(true);
            setStatus('Thinking…');
            stream();
        } else if (field) {
            field.focus();
        }
    }

    function initAll() {
        document.querySelectorAll('[data-ask-page]').forEach(init);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAll);
    } else {
        initAll();
    }
})();
