/**
 * text-annotate.js -- the Boost / Bury / Note selection popover (built in SAMlytics #833-#836, upstreamed from SAMlytics #838).
 *
 * No app route, class or type is named here. A page opts in with data attributes on a text container:
 *   data-annotatable            the container whose textContent IS the annotatable text (the page renders the server's normalized text)
 *   data-annotate-url           POST target for a new annotation
 *   data-annotate-notice / -doc the notice id and document key sent with it
 *   data-annotate-base          where this container's text starts in the whole document (absolute offsets, design 4.1); default 0
 *   data-annotate-engine / -query   optional; only then can a selection covering a <mark> be sent as ENGINE
 *   data-concept (on a <mark>)  the concept that mark matched: a selection covering it is ENGINE "concept" with that text as the query,
 *                               whatever the container says (so a page can mark several concepts in one text, seanoc5/SAMlytics#834)
 *   data-annotate-offsets="none"  the container holds a fragment (a Solr snippet, a candidate row), not the document: textContent offsets mean
 *                               nothing there, so no start/end is sent and the server finds the quote itself (design 4.1)
 * The popover itself is the `oconeco/text-annotate :: popover` fragment (one per page). Saved spans are painted from
 * `[data-notice-id][data-doc-key][data-anchors]` elements with the CSS Custom Highlight API (no DOM changes);
 * browsers without it just skip the painting. Keys go through keymap.js (a, m, Shift+m, plus popover-local b, u, n); a, m and Shift+m act only where claimsKey(key) says so (an annotatable root exists, plus a selection or mark for a), so a page without annotatable text ignores them.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocTextAnnotateLoaded) return;
    window.__ocTextAnnotateLoaded = true;

    var CONTEXT = 64;          // prefix/suffix length the server stores
    var MAX_QUOTE = 2000;      // server limit
    var OPEN_DELAY_MS = 150;   // after the last selection change, so a double-click word selection does not flash the popover
    var LAYER = 'text-annotate';
    var HIGHLIGHTS = { BOOST: 'ta-boost', BURY: 'ta-bury', NOTE: 'ta-note' };

    var state = { container: null, anchor: null, timer: null, pending: null };

    function popover() { return document.getElementById('text-annotate-pop'); }
    function q(sel) { var p = popover(); return p ? p.querySelector(sel) : null; }

    /** The annotatable container that holds [node], or null. */
    function containerOf(node) {
        var el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
        return el && el.closest ? el.closest('[data-annotatable]') : null;
    }

    function baseOf(container) {
        var n = parseInt(container.getAttribute('data-annotate-base'), 10);
        return isNaN(n) ? 0 : n;
    }

    /** True when [mark] lies entirely inside [range]. */
    function covers(range, mark) {
        return range.compareBoundaryPoints(Range.START_TO_START, wrap(mark)) <= 0 && range.compareBoundaryPoints(Range.END_TO_END, wrap(mark)) >= 0;
    }

    function wrap(node) {
        var r = node.ownerDocument.createRange();
        r.selectNodeContents(node);
        return r;
    }

    /**
     * The anchor of [range] inside [container], or null when the selection is empty or not wholly inside it:
     * {quote, prefix, suffix, start, end (absolute; null in a fragment container), source, engine, engineQuery, tooLong}. Whitespace at the selection's ends is trimmed off the quote.
     */
    function anchorOf(container, range) {
        if (!container || !range || range.collapsed) { return null; }
        if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) { return null; }
        var text = container.textContent;
        var pre = document.createRange();
        pre.selectNodeContents(container);
        pre.setEnd(range.startContainer, range.startOffset);
        var start = pre.toString().length;
        var end = start + range.toString().length;
        while (start < end && /\s/.test(text.charAt(start))) { start++; }
        while (end > start && /\s/.test(text.charAt(end - 1))) { end--; }
        if (end <= start) { return null; }
        var hit = null;   // the first mark the selection covers, or lies inside
        var marks = container.querySelectorAll('mark');
        for (var i = 0; i < marks.length; i++) {
            if (range.intersectsNode(marks[i]) && (covers(range, marks[i]) || marks[i].contains(range.startContainer) && marks[i].contains(range.endContainer))) { hit = marks[i]; break; }
        }
        var concept = hit ? (hit.getAttribute('data-concept') || '').trim() : '';
        var engine = concept ? 'concept' : container.getAttribute('data-annotate-engine');
        var engineQuery = concept || container.getAttribute('data-annotate-query') || '';
        var isEngine = !!(hit && engine);
        var fragment = container.getAttribute('data-annotate-offsets') === 'none';
        var base = baseOf(container);
        return {
            quote: text.slice(start, end),
            prefix: text.slice(Math.max(0, start - CONTEXT), start),
            suffix: text.slice(end, end + CONTEXT),
            start: fragment ? null : base + start,
            end: fragment ? null : base + end,
            source: isEngine ? 'ENGINE' : 'MANUAL',
            engine: isEngine ? engine : null,
            engineQuery: isEngine ? engineQuery : null,
            tooLong: end - start > MAX_QUOTE
        };
    }

    function currentSelection() {
        var sel = window.getSelection ? window.getSelection() : null;
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) { return null; }
        var range = sel.getRangeAt(0);
        var container = containerOf(range.commonAncestorContainer);
        var anchor = container && container.getAttribute('data-annotate-url') ? anchorOf(container, range) : null; // no url: read-only viewer, painting only
        return anchor ? { container: container, anchor: anchor, range: range } : null;
    }

    // ---- popover -----------------------------------------------------------------------------------------------

    /**
     * Writes a short plain message into the page's aria-live region (#annotation-toast) so screen-reader users hear the outcome after
     * the popover has closed. Callers clear it before each save, so an identical message announces again.
     */
    function announce(msg) {
        var el = document.getElementById('annotation-toast');
        if (el) { el.textContent = msg || ''; }
    }

    function clip(text) {
        var t = (text || '').replace(/\s+/g, ' ').trim();
        return t.length > 60 ? t.slice(0, 57) + '...' : t;
    }

    function savedText(pending) {
        if (!pending) { return 'Annotation saved'; }
        if (pending.action === 'NOTE') { return 'Note saved'; }
        return (pending.action === 'BURY' ? 'Buried' : 'Boosted') + " '" + clip(pending.quote) + "'";
    }

    function setStatus(msg) {
        var el = q('[data-ta-status]');
        if (el) { el.textContent = msg || ''; }
    }

    function showNoteForm(show) {
        var form = q('[data-ta-note-form]');
        if (!form) { return; }
        form.hidden = !show;
        if (show) {
            var ta = form.querySelector('textarea');
            if (ta) { ta.focus(); }
        }
    }

    function isOpen() {
        var p = popover();
        return !!p && p.hasAttribute('data-open');
    }

    function focusInside() {
        var p = popover();
        return !!p && p.contains(document.activeElement);
    }

    function place(p, rect) {
        var width = p.offsetWidth || 260;
        var left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
        p.style.top = Math.round(rect.bottom + 6) + 'px';
        p.style.left = Math.round(left) + 'px';
    }

    function open(sel, focus) {
        var p = popover();
        if (!p || !sel) { return; }
        state.container = sel.container;
        state.anchor = sel.anchor;
        var quote = q('[data-ta-quote]');
        if (quote) { quote.textContent = sel.anchor.quote.length > 120 ? sel.anchor.quote.slice(0, 117) + '...' : sel.anchor.quote; }
        var src = q('[data-ta-source]');
        if (src) { src.textContent = sel.anchor.source === 'ENGINE' ? 'A search match: you are judging the engine.' : ''; }
        showNoteForm(false);
        setStatus(sel.anchor.tooLong ? 'Too long: select at most ' + MAX_QUOTE + ' characters.' : '');
        p.querySelectorAll('[data-ta-action]').forEach(function (b) { b.disabled = sel.anchor.tooLong; });
        p.setAttribute('data-open', '');
        if (typeof p.showPopover === 'function' && !p.matches(':popover-open')) {
            try { p.showPopover(); } catch (e) { /* already open or unsupported: the data-open styling still shows it */ }
        }
        var rect = sel.range.getBoundingClientRect();
        place(p, rect);
        if (window.keymap) { window.keymap.pushLayer(LAYER, function () { close(false); }); }
        if (focus) {
            var first = p.querySelector('[data-ta-action]:not(:disabled)');
            if (first) { first.focus(); }
        }
    }

    /** Closes the popover; Esc keeps the selection, a successful save clears it. */
    function close(clearSelection) {
        var p = popover();
        if (!p) { return; }
        window.clearTimeout(state.timer);
        p.removeAttribute('data-open');
        if (typeof p.hidePopover === 'function') {
            try { if (p.matches(':popover-open')) { p.hidePopover(); } } catch (e) { /* not open */ }
        }
        if (window.keymap) { window.keymap.popLayer(LAYER); }
        if (clearSelection && window.getSelection) { window.getSelection().removeAllRanges(); }
        state.anchor = null;
        state.container = null;
    }

    function params(action, note) {
        var a = state.anchor, c = state.container;
        var v = {
            notice: c.getAttribute('data-annotate-notice') || '',
            doc: c.getAttribute('data-annotate-doc') || '',
            action: action,
            source: a.source,
            quote: a.quote,
            prefix: a.prefix,
            suffix: a.suffix
        };
        if (a.start != null && a.end != null) { v.start = a.start; v.end = a.end; }
        if (a.engine) { v.engine = a.engine; v.engineQuery = a.engineQuery; }
        if (note) { v.note = note; }
        return v;
    }

    function submit(action, note) {
        if (!state.anchor || !state.container || !window.htmx) { return; }
        if (state.anchor.tooLong) { return; }
        if (action === 'NOTE' && !(note && note.trim())) { setStatus('Write the note first.'); announce('Write the note first.'); return; }
        var url = state.container.getAttribute('data-annotate-url');
        var host = hostFor(state.container);
        setStatus('Saving...');
        announce('');
        state.pending = { action: action, quote: state.anchor.quote };
        window.htmx.ajax('POST', url, { source: popover(), target: host || popover(), swap: 'none', values: params(action, note && note.trim()) });
    }

    function hostFor(container) {
        return document.querySelector('[data-annotations-host]') || container;
    }

    function failureText(status) {
        if (status === 400) { return 'That text is not where the page says it is. Reload the document and select it again.'; }
        if (status === 403) { return 'Your role can read annotations but not add them.'; }
        if (status === 409) { return 'This notice already has the maximum number of annotations.'; }
        return 'Could not save (HTTP ' + status + '). Try again.';
    }

    function onAfterRequest(evt) {
        var p = popover();
        if (!p || !evt.detail || !evt.detail.elt || evt.detail.elt !== p) { return; }
        if (evt.detail.successful) {
            announce(savedText(state.pending));
            state.pending = null;
            close(true);
            var host = document.querySelector('[data-annotations-host]');
            if (host && window.htmx) { window.htmx.trigger(host, 'annotations-changed'); }
        } else {
            var reason = failureText(evt.detail.xhr ? evt.detail.xhr.status : 0);
            setStatus(reason);
            announce("Couldn't save: " + reason);
            state.pending = null;
        }
    }

    // ---- painting (CSS Custom Highlight API) ------------------------------------------------------------------

    /** A Range over [container]'s text from character offset [from] to [to] (relative to the container), or null. */
    function rangeAt(container, from, to) {
        var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        var pos = 0, startNode = null, startOff = 0, endNode = null, endOff = 0, node;
        while ((node = walker.nextNode())) {
            var len = node.nodeValue.length;
            if (!startNode && from < pos + len) { startNode = node; startOff = from - pos; }
            if (startNode && to <= pos + len) { endNode = node; endOff = to - pos; break; }
            pos += len;
        }
        if (!startNode || !endNode) { return null; }
        var r = document.createRange();
        r.setStart(startNode, startOff);
        r.setEnd(endNode, endOff);
        return r;
    }

    function supportsPainting() {
        return typeof window.Highlight === 'function' && window.CSS && window.CSS.highlights;
    }

    function anchorsFor(container) {
        var lists = document.querySelectorAll('[data-anchors][data-notice-id][data-doc-key]');
        for (var i = 0; i < lists.length; i++) {
            if (lists[i].getAttribute('data-notice-id') === container.getAttribute('data-annotate-notice') && lists[i].getAttribute('data-doc-key') === container.getAttribute('data-annotate-doc')) {
                try { return JSON.parse(lists[i].getAttribute('data-anchors')) || []; } catch (e) { return []; }
            }
        }
        return [];
    }

    /** Repaints every saved span of every annotatable container; safe to call any time. */
    function paint() {
        if (!supportsPainting()) { return; }
        var buckets = { BOOST: [], BURY: [], NOTE: [] };
        document.querySelectorAll('[data-annotatable]').forEach(function (container) {
            if (container.getAttribute('data-annotate-offsets') === 'none') { return; } // a fragment: saved offsets are not in its frame
            var base = baseOf(container);
            var length = container.textContent.length;
            anchorsFor(container).forEach(function (a) {
                if (a.start == null || a.end == null || a.status === 'ORPHANED' || !buckets[a.action]) { return; }
                var from = a.start - base, to = a.end - base;
                if (from < 0 || to > length || to <= from) { return; }
                var r = rangeAt(container, from, to);
                if (r) { buckets[a.action].push(r); }
            });
        });
        Object.keys(HIGHLIGHTS).forEach(function (action) {
            var h = new window.Highlight();
            buckets[action].forEach(function (r) { h.add(r); });
            window.CSS.highlights.set(HIGHLIGHTS[action], h);
        });
    }

    // ---- opening triggers --------------------------------------------------------------------------------------

    function scheduleOpen() {
        window.clearTimeout(state.timer);
        state.timer = window.setTimeout(function () {
            if (focusInside()) { return; } // typing a note: selection events from the field must not reset the form
            var sel = currentSelection();
            if (sel) { open(sel, false); } else if (isOpen() && !focusInside()) { close(false); }
        }, OPEN_DELAY_MS);
    }

    /** A click on a mark with nothing selected selects that mark's text, so the popover opens as ENGINE. */
    function onClick(evt) {
        var mark = evt.target && evt.target.closest ? evt.target.closest('mark') : null;
        var container = mark ? containerOf(mark) : null;
        if (!container) { return; }
        var sel = window.getSelection();
        if (sel && !sel.isCollapsed) { return; }
        var r = document.createRange();
        r.selectNodeContents(mark);
        sel.removeAllRanges();
        sel.addRange(r);
        scheduleOpen();
    }

    /** The `a` key: annotate the current selection, or the focused mark. True when it did. */
    function annotateFromKey() {
        var sel = currentSelection();
        if (!sel) {
            var active = document.activeElement;
            if (active && active.tagName === 'MARK' && containerOf(active)) {
                var r = document.createRange();
                r.selectNodeContents(active);
                window.getSelection().removeAllRanges();
                window.getSelection().addRange(r);
                sel = currentSelection();
            }
        }
        if (!sel) { return false; }
        open(sel, true);
        return true;
    }

    /** True when the page has an annotatable root at all; without one none of this script's keys are ours. */
    function hasRoot() {
        return !!document.querySelector('[data-annotatable]');
    }

    /** The container `m` / Shift+M walks: the one holding the focused mark or the selection, else the page's first. Null when there is none. */
    function jumpContainer() {
        var from = document.activeElement && document.activeElement.tagName === 'MARK' ? document.activeElement : null;
        var sel = window.getSelection && window.getSelection().rangeCount ? window.getSelection().getRangeAt(0) : null;
        return containerOf(from) || (sel ? containerOf(sel.commonAncestorContainer) : null) || document.querySelector('[data-annotatable]');
    }

    /**
     * Whether this script owns the key right now. `a` (the default): text is selected in an annotatable container, a mark has focus, or the
     * popover is open. `m` / `Shift+M`: the page has an annotatable root with at least one mark to move to. Every other page: false,
     * so an adopting app's own single-key shortcuts are not shadowed.
     */
    function claimsKey(key) {
        if (!hasRoot()) { return false; }
        if (key === 'm' || key === 'Shift+M') {
            var c = jumpContainer();
            return !!c && !!c.querySelector('mark');
        }
        if (isOpen()) { return true; }
        if (currentSelection()) { return true; }
        var active = document.activeElement;
        return !!(active && active.tagName === 'MARK' && containerOf(active));
    }

    /** Runs [fn] as the handler of [key] only when claimsKey(key); the event is then consumed. */
    function claimed(key, fn) {
        return function (e) {
            if (!claimsKey(key)) { return; }
            if (e && e.preventDefault) { e.preventDefault(); }
            fn(e);
        };
    }

    /** Moves focus to the next (delta 1) or previous (delta -1) mark of the container holding the selection or focus. */
    function jumpMark(delta) {
        var from = document.activeElement && document.activeElement.tagName === 'MARK' ? document.activeElement : null;
        var container = jumpContainer();
        if (!container) { return; }
        var marks = Array.prototype.slice.call(container.querySelectorAll('mark'));
        if (!marks.length) { return; }
        var idx = from ? marks.indexOf(from) : -1;
        var next = marks[idx < 0 ? (delta > 0 ? 0 : marks.length - 1) : (idx + delta + marks.length) % marks.length];
        next.setAttribute('tabindex', '-1');
        next.focus();
        if (next.scrollIntoView) { next.scrollIntoView({ block: 'nearest' }); }
    }

    // ---- wiring ------------------------------------------------------------------------------------------------

    function onPopoverClick(evt) {
        var btn = evt.target.closest ? evt.target.closest('[data-ta-action]') : null;
        if (btn && !btn.disabled) {
            var action = btn.getAttribute('data-ta-action');
            if (action === 'NOTE') { showNoteForm(true); } else { submit(action, null); }
            return;
        }
        if (evt.target.closest && evt.target.closest('[data-ta-cancel]')) { showNoteForm(false); }
    }

    function onNoteSubmit(evt) {
        evt.preventDefault();
        var ta = q('[data-ta-note-form] textarea');
        submit('NOTE', ta ? ta.value : '');
    }

    function popoverKey(action) {
        return function () {
            if (!isOpen() || !focusInside()) { return; }
            if (action === 'NOTE') { showNoteForm(true); return; }
            var btn = q('[data-ta-action="' + action + '"]');
            if (btn && !btn.disabled) { submit(action, null); }
        };
    }

    function init() {
        var p = popover();
        registerKeys();
        if (!window.__textAnnotateDocWired) {
            window.__textAnnotateDocWired = true;
            document.addEventListener('selectionchange', scheduleOpen);
            document.addEventListener('click', onClick);
            document.addEventListener('htmx:beforeCleanupElement', function (evt) {
                var el = (evt.detail && evt.detail.elt) || evt.target;
                if (state.container && el && el.contains && el.contains(state.container)) {
                    close(false);
                }
            });
        }
        if (p && !p.__taWired) {
            p.__taWired = true;
            p.addEventListener('click', onPopoverClick);
            var form = p.querySelector('[data-ta-note-form]');
            if (form) { form.addEventListener('submit', onNoteSubmit); }
            document.addEventListener('htmx:afterRequest', onAfterRequest);
        }
        paint();
    }

    function registerKeys() {
        if (!window.__textAnnotateKeys && window.keymap && typeof window.keymap.register === 'function') {
            window.__textAnnotateKeys = true;
            var scope = 'annotate text';
            window.keymap.register({ id: 'ta-annotate', scope: scope, keys: ['a'], label: 'Annotate the selected text (Boost, Bury or Note)', handler: claimed('a', function () { annotateFromKey(); }) });
            window.keymap.register({ id: 'ta-next-mark', scope: scope, keys: ['m'], label: 'Next highlighted match', handler: claimed('m', function () { jumpMark(1); }) });
            window.keymap.register({ id: 'ta-prev-mark', scope: scope, keys: ['Shift+M'], label: 'Previous highlighted match', handler: claimed('Shift+M', function () { jumpMark(-1); }) });
            window.keymap.register({ id: 'ta-boost', scope: scope, keys: ['b'], label: 'In the annotate popover: Boost', handler: popoverKey('BOOST') });
            window.keymap.register({ id: 'ta-bury', scope: scope, keys: ['u'], label: 'In the annotate popover: Bury', handler: popoverKey('BURY') });
            window.keymap.register({ id: 'ta-note', scope: scope, keys: ['n'], label: 'In the annotate popover: write a Note', handler: popoverKey('NOTE') });
            window.keymap.register({
                id: 'ta-note-save', scope: scope, keys: ['Control+Enter', 'Meta+Enter'], label: 'Save the note in the annotate popover',
                handler: function (e) { var f = q('[data-ta-note-form]'); if (isOpen() && f && !f.hidden && focusInside()) { e.preventDefault(); onNoteSubmit(e); } }
            });
        }
    }

    if (window.htmx && typeof window.htmx.onLoad === 'function') {
        window.htmx.onLoad(function () { init(); });
    } else {
        document.addEventListener('DOMContentLoaded', init);
    }

    window.textAnnotate = { anchorOf: anchorOf, rangeAt: rangeAt, paint: paint, claimsKey: claimsKey, annotateFromKey: annotateFromKey, open: open, close: close, isOpen: isOpen, init: init, hasRoot: hasRoot, currentSelection: currentSelection };
})();
