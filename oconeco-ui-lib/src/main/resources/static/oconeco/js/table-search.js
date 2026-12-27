/**
 * table-search.js -- suggestions and keys for the smart search box, oconeco/table-search (oconeco-ui#192).
 * Markup to copy and the suggest-endpoint contract: the comment at the top of templates/oconeco/table-search.html.
 *
 * What this file does NOT do: filter the table. The input sits in a form with `data-filters-form` (the
 * `box` fragment writes it; inside an oconeco/filters panel it is already in one), so filters.js applies the
 * typed text to the table (300 ms, page 1, sort kept, push-url). This file only drives the suggestion list:
 *   - `input` on [data-table-search-input] asks the app's suggest endpoint 300 ms after the last keystroke:
 *     GET <data-table-search-url>?q=<text>, an HTML fragment back. Each [role=option][data-href] in it is a
 *     suggestion (the first 8 are used). The typed words are wrapped in <mark> inside [data-suggest-title]
 *     and [data-suggest-snippet] (text only: the DOM is built with text nodes, never innerHTML from the text).
 *   - combobox ARIA on the input (aria-expanded, aria-controls, aria-activedescendant) and listbox/option
 *     roles on the list; a polite status line says how many suggestions there are.
 *
 * Keys (all through keymap.js; this file has no keydown listener, so nothing here can fire on a letter typed
 * into the box):
 *   table-search.focus   Ctrl+/          focus the page's search box (the first visible one).
 *   table-search.move    Down / Up       move through the suggestions (Down on a closed list with text reopens it).
 *   table-search.open    Enter           with a suggestion selected: open its page; otherwise do nothing here,
 *                                        so the form applies the search as it always did.
 *   table-search.leave   Escape          the open list closes through keymap.pushLayer (first Esc); with no list
 *                                        open Esc leaves the box (second Esc).
 * A click on a suggestion opens it too (Ctrl/Cmd+click in a new tab). A suggestion's data-href must be on this
 * site; anything else is ignored. No localStorage.
 */
(function () {
    'use strict';
    if (window.oconecoTableSearchLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoTableSearchLoaded = true;

    var DELAY_MS = 300;
    var MAX_SUGGESTIONS = 8;
    var INPUT = '[data-table-search-input]';

    var states = new WeakMap(); // input -> {timer, seq, controller, options, active, open, query}

    function stateOf(input) {
        var s = states.get(input);
        if (!s) {
            s = { timer: null, seq: 0, controller: null, options: [], active: -1, open: false, query: null };
            states.set(input, s);
        }
        return s;
    }

    function partsOf(input) {
        var box = input.closest('[data-table-search]');
        return {
            box: box,
            list: box && box.querySelector('[data-table-search-list]'),
            status: box && box.querySelector('[data-table-search-status]'),
            url: box && box.getAttribute('data-table-search-url')
        };
    }

    function focusedInput() {
        var el = document.activeElement;
        return el && el.matches && el.matches(INPUT) ? el : null;
    }

    function layerId(input) {
        return 'table-search:' + (input.id || 'input');
    }

    // ---- list state -----------------------------------------------------------------------------
    function setActive(input, index) {
        var s = stateOf(input);
        s.options.forEach(function (opt, i) { opt.setAttribute('aria-selected', i === index ? 'true' : 'false'); });
        s.active = index;
        if (index >= 0 && s.options[index]) {
            input.setAttribute('aria-activedescendant', s.options[index].id);
            if (s.options[index].scrollIntoView) s.options[index].scrollIntoView({ block: 'nearest' });
        } else {
            input.removeAttribute('aria-activedescendant');
        }
    }

    function close(input) {
        var s = stateOf(input);
        var p = partsOf(input);
        clearTimeout(s.timer);
        s.timer = null;
        s.seq++; // a response still in flight is stale now
        if (s.controller) { s.controller.abort(); s.controller = null; }
        if (p.list) p.list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        s.options.forEach(function (opt) { opt.setAttribute('aria-selected', 'false'); });
        s.active = -1;
        if (s.open && window.keymap) window.keymap.popLayer(layerId(input));
        s.open = false;
    }

    function open(input) {
        var s = stateOf(input);
        var p = partsOf(input);
        if (!p.list) return;
        p.list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        if (!s.open && window.keymap) window.keymap.pushLayer(layerId(input), function () { close(input); });
        s.open = true;
    }

    // Wraps every typed word found in the element's text in <mark>, building nodes (no innerHTML).
    function highlight(el, terms) {
        if (!terms.length) return;
        var text = el.textContent;
        var re = new RegExp('(' + terms.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
        var pieces = text.split(re);
        if (pieces.length < 2) return;
        el.textContent = '';
        pieces.forEach(function (piece, i) {
            if (piece === '') return;
            if (i % 2 === 1) {
                var mark = document.createElement('mark');
                mark.className = 'rounded-sm bg-accent/20 text-inherit';
                mark.textContent = piece;
                el.appendChild(mark);
            } else {
                el.appendChild(document.createTextNode(piece));
            }
        });
    }

    function render(input, html, query) {
        var s = stateOf(input);
        var p = partsOf(input);
        var tpl = document.createElement('template'); // inert: scripts and images in the response never run
        tpl.innerHTML = html;
        var found = Array.prototype.slice.call(tpl.content.querySelectorAll('[role="option"]'), 0, MAX_SUGGESTIONS);
        var terms = query.trim().split(/\s+/).filter(Boolean).sort(function (a, b) { return b.length - a.length; });
        p.list.textContent = '';
        s.options = found.map(function (node, i) {
            var opt = document.importNode(node, true);
            opt.id = (input.id || 'table-search') + '-opt-' + i;
            opt.setAttribute('aria-selected', 'false');
            Array.prototype.forEach.call(opt.querySelectorAll('[data-suggest-title], [data-suggest-snippet]'), function (el) {
                highlight(el, terms);
            });
            p.list.appendChild(opt);
            return opt;
        });
        s.active = -1;
        s.listQuery = query;
        input.removeAttribute('aria-activedescendant');
        if (p.status) p.status.textContent = s.options.length ? s.options.length + (s.options.length === 1 ? ' suggestion' : ' suggestions') : 'No suggestions';
        if (s.options.length) open(input);
        else close(input);
    }

    function sameSiteUrl(raw) {
        try {
            var url = new URL(raw, window.location.href);
            return url.origin === window.location.origin ? url : null;
        } catch (e) {
            return null;
        }
    }

    function fetchSuggestions(input) {
        var s = stateOf(input);
        var p = partsOf(input);
        clearTimeout(s.timer);
        s.timer = null;
        var query = input.value;
        var endpoint = p.url ? sameSiteUrl(p.url) : null;
        if (!endpoint || query.trim() === '') { close(input); return; }
        endpoint.searchParams.set('q', query);
        if (s.controller) s.controller.abort();
        var controller = window.AbortController ? new AbortController() : null;
        s.controller = controller;
        var seq = ++s.seq;
        s.query = query;
        fetch(endpoint.href, {
            credentials: 'same-origin',
            headers: { 'Accept': 'text/html', 'HX-Request': 'true' },
            signal: controller ? controller.signal : undefined
        }).then(function (response) {
            return response.ok ? response.text() : '';
        }).then(function (html) {
            // Newer keystroke, Esc or blur since this went out: drop it.
            if (seq !== s.seq || input.value !== query) return;
            s.controller = null;
            render(input, html, query);
        }).catch(function () { /* aborted or offline: the table filter still works */ });
    }

    function go(option, newTab) {
        var url = option && sameSiteUrl(option.getAttribute('data-href'));
        if (!url) return false;
        if (newTab) window.open(url.href, '_blank', 'noopener');
        else window.location.assign(url.href);
        return true;
    }

    // ---- events (delegated; none of them is a keydown) --------------------------------------------
    document.addEventListener('input', function (event) {
        var input = event.target;
        if (!input.matches || !input.matches(INPUT)) return;
        var s = stateOf(input);
        clearTimeout(s.timer);
        if (input.value.trim() === '') { close(input); return; }
        // The list on screen answers the OLD text: nothing in it may stay selected, or Enter before the
        // refresh would open that stale suggestion instead of searching what is now in the box.
        if (s.options.length) setActive(input, -1);
        s.timer = setTimeout(function () { fetchSuggestions(input); }, DELAY_MS);
    });

    document.addEventListener('focusout', function (event) {
        var input = event.target;
        if (!input.matches || !input.matches(INPUT)) return;
        var box = input.closest('[data-table-search]');
        if (box && event.relatedTarget && box.contains(event.relatedTarget)) return;
        close(input);
    });

    // Keep focus in the box while a suggestion is pressed, so the click lands before any blur.
    document.addEventListener('mousedown', function (event) {
        if (event.target.closest && event.target.closest('[data-table-search-list] [role="option"]')) event.preventDefault();
    });

    document.addEventListener('click', function (event) {
        var option = event.target.closest && event.target.closest('[data-table-search-list] [role="option"]');
        if (!option) return;
        if (go(option, event.ctrlKey || event.metaKey)) event.preventDefault();
    });

    document.addEventListener('htmx:historyRestore', function () {
        document.querySelectorAll(INPUT).forEach(close);
    });

    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (!el) return;
        if (el.matches && el.matches(INPUT)) close(el);
        if (el.querySelectorAll) el.querySelectorAll(INPUT).forEach(close);
    });

    // ---- keys, through keymap.js --------------------------------------------------------------------
    function firstVisibleInput() {
        var all = document.querySelectorAll(INPUT);
        for (var i = 0; i < all.length; i++) {
            if (all[i].getClientRects().length > 0) return all[i];
        }
        return null;
    }

    if (window.keymap) {
        window.keymap.register({
            id: 'table-search.focus', scope: 'table', keys: ['$mod+/'], label: 'Focus the page\'s search box',
            handler: function (event) {
                var input = firstVisibleInput();
                if (!input) return;
                event.preventDefault();
                input.focus();
                input.select();
            }
        });

        window.keymap.register({
            id: 'table-search.move', scope: 'table', keys: ['ArrowDown', 'ArrowUp'], label: 'Move through the search suggestions',
            allowWhileTyping: true,
            handler: function (event) {
                var input = focusedInput();
                if (!input) return;
                var s = stateOf(input);
                if (!s.open) {
                    if (event.key === 'ArrowDown' && input.value.trim() !== '') {
                        event.preventDefault();
                        fetchSuggestions(input);
                    }
                    return;
                }
                event.preventDefault();
                // Positions -1 (none: back to the typed text) .. n-1, going round.
                var count = s.options.length + 1;
                var next = (s.active + 1 + (event.key === 'ArrowDown' ? 1 : -1) + count) % count - 1;
                setActive(input, next);
            }
        });

        window.keymap.register({
            id: 'table-search.open', scope: 'table', keys: ['Enter'], label: 'Open the selected search suggestion',
            allowWhileTyping: true,
            handler: function (event) {
                var input = focusedInput();
                if (!input) return;
                var s = stateOf(input);
                // Nothing selected (or Enter before the list opened): the form applies the search, so drop any
                // pending or in-flight suggestion request, or the list would pop open over the filtered table.
                // A list built for different text than the box now holds is stale too: never open from it.
                if (!s.open || s.active < 0 || s.listQuery !== input.value) { close(input); return; }
                if (go(s.options[s.active], false)) event.preventDefault();
            }
        });

        // The first Esc closes the open list (a keymap layer, which also marks the event handled); this is the second.
        window.keymap.register({
            id: 'table-search.leave', scope: 'table', keys: ['Escape'], label: 'Leave the search box',
            allowWhileTyping: true,
            handler: function (event) {
                if (event.defaultPrevented) return;
                var input = focusedInput();
                if (input && !stateOf(input).open) input.blur();
            }
        });
    }
})();
