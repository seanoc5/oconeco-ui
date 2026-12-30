/* oconeco/working (oconeco-ui#204): the "working" indicator for anything that waits on an agent or an LLM
 * (Ask, Discover RAG/Chat, agent sessions). One line: an animated glyph in the accent colour, the current
 * step in ink, `n of N` when known, elapsed seconds and a Stop button when the call can be cancelled.
 *
 * Not for polled jobs with item counts and ETA: those use oconeco/job-progress (JobProgress view model,
 * server-rendered, polled). This one is driven by events in the browser (an SSE stream, a fetch), so it
 * has no totals to show beyond an optional step count.
 *
 * Markup comes from the fragment `oconeco/working :: indicator(id)` or, when JS builds the page (the Ask
 * panel), from OconecoWorking.build(el); both produce the same DOM, and mount() adopts either.
 *
 *   var w = OconecoWorking.mount(el, { onStop: function () { ... } });   // onStop => Stop button + Esc
 *   w.start('Starting');            // show, reset the clock
 *   w.step('Reading 6 documents', { n: 2, of: 5 });   // a new step; also counts as activity
 *   w.beat();                       // activity without a new step (a token arrived): clears a stall
 *   w.done('Done');  w.cancel();  w.fail('The answer failed');  w.hide();
 *
 * Stall: when no step() or beat() arrives for `stallMs` (20 s) the line reads "Reading 6 documents · still
 * waiting on the model (2 of 5), 34 s" (seconds since the last event) in the --warn tone, so stuck is
 * distinguishable from slow. With no step set it reads "still waiting on the model, 34 s".
 * prefers-reduced-motion: the glyph stays still; the seconds keep counting.
 * Accessibility: only the step text sits in the role="status" aria-live="polite" region, so a screen reader
 * hears step changes and the one-time stall notice, never the ticking seconds (those are aria-hidden).
 * Colours: theme tokens only (working.css). Test hook: options.now (default Date.now) for fake clocks.
 */
(function (global) {
    'use strict';

    if (global.__ocoWorkingLoaded) { return; }
    global.__ocoWorkingLoaded = true;

    var GLYPHS = ['·', '✢', '✳', '✶', '✻', '✽'];
    var GLYPH_MS = 140;
    var STALL_MS = 20000;
    var TICK_MS = 1000;

    function el(tag, cls, attrs) {
        var e = document.createElement(tag);
        if (cls) { e.className = cls; }
        if (attrs) { Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); }
        return e;
    }

    /** Fills `root` with the indicator's DOM (the same shape the Thymeleaf fragment renders). */
    function build(root) {
        root.classList.add('oc-working');
        root.setAttribute('data-working', '');
        root.setAttribute('data-state', 'idle');
        root.hidden = true;
        root.textContent = '';
        root.appendChild(el('span', 'oc-working__glyph', { 'data-working-glyph': '', 'aria-hidden': 'true' })).textContent = GLYPHS[GLYPHS.length - 2];
        var line = root.appendChild(el('span', 'oc-working__line'));
        var status = line.appendChild(el('span', 'oc-working__step', { 'data-working-step': '', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }));
        status.appendChild(el('span', '', { 'data-working-text': '' }));
        status.appendChild(el('span', 'oc-working__n', { 'data-working-n': '' }));
        line.appendChild(el('span', 'oc-working__quiet', { 'data-working-quiet': '', 'aria-hidden': 'true' }));
        root.appendChild(el('span', 'oc-working__elapsed', { 'data-working-elapsed': '', 'aria-hidden': 'true' }));
        var stop = root.appendChild(el('button', 'oc-working__stop', { type: 'button', 'data-working-stop': '' }));
        stop.hidden = true;
        stop.textContent = 'Stop';
        return root;
    }

    /** "12 s", "1 min 05 s". */
    function formatSeconds(total) {
        total = Math.max(0, Math.floor(total));
        if (total < 60) { return total + ' s'; }
        var s = total % 60;
        return Math.floor(total / 60) + ' min ' + (s < 10 ? '0' : '') + s + ' s';
    }

    var mountedByRoot = typeof WeakMap === 'function' ? new WeakMap() : null;

    function destroyInSubtree(el) {
        if (!mountedByRoot || !el) { return; }
        var own = mountedByRoot.get(el);
        if (own) { own.destroy(); }
        if (el.querySelectorAll) {
            el.querySelectorAll('[data-working]').forEach(function (node) {
                var inst = mountedByRoot.get(node);
                if (inst) { inst.destroy(); }
            });
        }
    }

    if (!global.__ocoWorkingCleanupBound && typeof document !== 'undefined') {
        global.__ocoWorkingCleanupBound = true;
        document.addEventListener('htmx:beforeCleanupElement', function (event) {
            var el = (event.detail && event.detail.elt) || event.target;
            destroyInSubtree(el);
        });
    }

    function mount(root, options) {
        options = options || {};
        if (mountedByRoot && mountedByRoot.has(root)) {
            mountedByRoot.get(root).destroy();
        }
        if (!root.hasAttribute('data-working') || !root.querySelector('[data-working-step]')) {
            build(root);
        }
        var glyphEl = root.querySelector('[data-working-glyph]');
        var textEl = root.querySelector('[data-working-text]');
        var nEl = root.querySelector('[data-working-n]');
        var quietEl = root.querySelector('[data-working-quiet]');
        var elapsedEl = root.querySelector('[data-working-elapsed]');
        var stopBtn = root.querySelector('[data-working-stop]');
        var now = options.now || Date.now;
        var stallMs = options.stallMs || STALL_MS;
        var stallText = options.stallText || 'still waiting on the model';
        var onStop = typeof options.onStop === 'function' ? options.onStop : null;
        var reduced = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;

        var startedAt = 0;
        var lastEventAt = 0;
        var step = '';
        var glyphIx = 0;
        var tickTimer = null;
        var glyphTimer = null;
        var stalled = false;
        var state = 'idle';

        function setState(s) {
            state = s;
            root.setAttribute('data-state', s);
            root.setAttribute('aria-busy', s === 'running' ? 'true' : 'false');
        }
        function stopTimers() {
            if (tickTimer !== null) { clearInterval(tickTimer); tickTimer = null; }
            if (glyphTimer !== null) { clearInterval(glyphTimer); glyphTimer = null; }
        }
        function animate() {
            return !(reduced && reduced.matches);
        }
        function paintGlyph() {
            glyphEl.textContent = GLYPHS[glyphIx % GLYPHS.length];
        }
        function startGlyph() {
            if (glyphTimer !== null) { clearInterval(glyphTimer); glyphTimer = null; }
            glyphIx = GLYPHS.length - 2; // static glyph for reduced motion: the big star
            paintGlyph();
            if (animate()) {
                glyphIx = 0;
                glyphTimer = setInterval(function () { glyphIx += 1; paintGlyph(); }, GLYPH_MS);
            }
        }
        function paintText() {
            // a step in progress stays visible beside the stall notice (n of N follows from nEl, never repeated here)
            textEl.textContent = stalled ? (step ? step + ' · ' + stallText : stallText) : step;
        }
        function paint() {
            var t = now();
            elapsedEl.textContent = formatSeconds((t - startedAt) / 1000);
            var quiet = t - lastEventAt >= stallMs;
            if (state === 'running' && quiet !== stalled) {
                stalled = quiet;
                root.toggleAttribute('data-stalled', stalled);
                paintText(); // announced once, on entering or leaving the stall
            }
            // the ticking seconds live outside the live region, so they are never announced
            quietEl.textContent = state === 'running' && stalled ? ', ' + formatSeconds((t - lastEventAt) / 1000) : '';
        }
        function setStep(text, count) {
            step = text || '';
            nEl.textContent = count && count.n ? ' (' + count.n + (count.of ? ' of ' + count.of : '') + ')' : '';
            paintText();
        }
        function stopStep() {
            // leaves a run with its final text (done / cancelled / failed) and no timers
            stopTimers();
            stalled = false;
            root.removeAttribute('data-stalled');
            quietEl.textContent = '';
            stopBtn.hidden = true;
        }

        var destroyed = false;
        var onStopClick = function () { api.stop(); };
        var onEscKeydown = options.escScope ? function (event) {
            if (event.key === 'Escape' && api.canStop()) {
                event.preventDefault();
                event.stopPropagation();
                api.stop();
            }
        } : null;
        var onReducedChange = (reduced && reduced.addEventListener) ? function () {
            if (state === 'running') { startGlyph(); }
        } : null;

        var api = {
            get state() { return state; },
            start: function (text, count) {
                if (destroyed) { return; }
                stopTimers();
                startedAt = now();
                lastEventAt = startedAt;
                stalled = false;
                root.removeAttribute('data-stalled');
                root.hidden = false;
                setState('running');
                setStep(text, count);
                stopBtn.hidden = !onStop;
                startGlyph();
                paint();
                tickTimer = setInterval(paint, TICK_MS);
            },
            step: function (text, count) {
                if (state !== 'running') { return; }
                lastEventAt = now();
                setStep(text, count);
                paint();
            },
            beat: function () {
                if (state !== 'running') { return; }
                lastEventAt = now();
                paint();
            },
            done: function (text) { finish('done', text || 'Done'); },
            cancel: function (text) { finish('cancelled', text || 'Stopped'); },
            fail: function (text) { finish('failed', text || 'Failed'); },
            hide: function () {
                stopStep();
                setState('idle');
                root.hidden = true;
            },
            /** Stop pressed (button or Esc): tells the caller, which cancels the call and then calls cancel(). */
            stop: function () {
                if (state === 'running' && onStop) { onStop(); return true; }
                return false;
            },
            canStop: function () { return state === 'running' && !!onStop; },
            destroy: function () {
                if (destroyed) { return; }
                destroyed = true;
                stopTimers();
                stopBtn.removeEventListener('click', onStopClick);
                if (options.escScope && onEscKeydown) {
                    options.escScope.removeEventListener('keydown', onEscKeydown);
                }
                if (reduced && onReducedChange && reduced.removeEventListener) {
                    reduced.removeEventListener('change', onReducedChange);
                }
                if (mountedByRoot && mountedByRoot.get(root) === api) {
                    mountedByRoot.delete(root);
                }
            }
        };

        function finish(final, text) {
            if (state !== 'running') { return; }
            paint();
            stopStep();
            setState(final);
            step = text;
            nEl.textContent = '';
            textEl.textContent = text;
            glyphEl.textContent = final === 'done' ? '✓' : final === 'cancelled' ? '■' : '!';
        }

        stopBtn.addEventListener('click', onStopClick);
        if (options.escScope && onEscKeydown) {
            options.escScope.addEventListener('keydown', onEscKeydown);
        }
        if (reduced && onReducedChange) {
            reduced.addEventListener('change', onReducedChange);
        }
        if (mountedByRoot) {
            mountedByRoot.set(root, api);
        }
        return api;
    }

    global.OconecoWorking = { build: build, mount: mount, formatSeconds: formatSeconds, GLYPHS: GLYPHS, STALL_MS: STALL_MS };
})(window);
