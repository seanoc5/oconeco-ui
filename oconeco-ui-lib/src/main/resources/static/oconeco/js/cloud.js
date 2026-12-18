/**
 * cloud.js -- the one word/concept cloud renderer for every OconEco app (oconeco-ui#85).
 *
 *   OconecoCloud.render(box, rows, options)            -> Promise<svg|null>
 *   OconecoCloud.fetchAndRender(box, url, options)     -> Promise<svg|null>   (options.toRows maps the JSON)
 *   OconecoCloud.onFirstOpen(panelId, fn)              run fn once when a panel is (or already is) open
 *
 * rows: [{text, weight, ...}]. weight sizes the word; any other fields ride along and are handed back
 * to onClick / classOf / datasetFor. Keep an app's own count on `count` (shown in the tooltip), never
 * on `weight` for d3-cloud's sake: d3-cloud overwrites a word's `weight` with its font weight, so this
 * file copies rows into private word objects and never lets d3 touch the caller's rows.
 *
 * options (all optional):
 *   view         'cloud' (default) or 'chips' (a wrapped pill list, no d3)
 *   chipStyle    'well' (default: faint --page well with crisp --surface pills + --hairline border) or
 *                'tinted' (transparent/white container with --accent-soft / --surface-2 pills)
 *   padding      10    (view 'cloud') px clearance between placed words so multi-word phrases stay distinct
 *   height       160   px height of the cloud's coordinate space
 *   minPx/maxPx  font size of the lightest / heaviest word (sqrt scale). Defaults: cloud 11/33, chips 12/26. Used by view 'cloud'
 *                and by chips with tiers:false; chips with tiers (the default) ignore them.
 *   tiers        [12, 15, 19]  chips only (oconeco-ui#168): sizes of the bottom / middle / top third of the
 *                words BY RANK (not by count value), then each third is split again by rank: bottom step muted
 *                ink, middle regular, top semibold. 9+ words show 9 distinct looks; equal counts share a look.
 *                Pass tiers:false for the continuous sqrt scale on chips; view 'cloud' always uses it.
 *   showCount    false  chips only: a small muted "(count)" after each word (the tooltip stays either way)
 *   maxWords     50    heaviest N rows are drawn
 *   label        'Term cloud'      svg aria-label (chips: the list's aria-label)
 *   emptyMessage 'Nothing to show yet.'
 *   loadingMessage / errorMessage  (fetchAndRender) 'Loading...' / 'Could not load.'
 *   onClick(row) makes every word keyboard-operable: chips become native <button>s; svg words get
 *                tabindex=0 + role=button, with Enter/Space through keymap.js (no keymap.js: chips)
 *   classOf(row) extra class(es) on each word; datasetFor(row) -> {name: value} becomes data-name="value"
 *   onRendered(svg|list)
 *   toRows(json) (fetchAndRender)   fetchInit (fetchAndRender; passed to fetch, e.g. headers)
 *
 * Needs no panel and no framework: a plain <script src=".../cloud.js"> is enough. d3-cloud is loaded
 * lazily on the first 'cloud' render from vendor/d3-cloud/ next to this file's own folder (override with
 * OconecoCloud.d3Url or data-d3-src on the script tag, or load d3.layout.cloud yourself first). If it
 * cannot be had, the words are drawn as chips instead: layout is skipped, nothing throws.
 * Fill comes from CSS var --oc-cloud-fill (falls back to --accent); the font is the page's.
 */
(function () {
    'use strict';
    if (window.OconecoCloud) return; // fand-app re-runs scripts inside a swapped <main>

    var script = document.currentScript;
    var api = { d3Url: null };
    if (script) {
        api.d3Url = script.getAttribute('data-d3-src')
            || (script.src ? script.src.replace(/js\/cloud\.js(\?.*)?$/, 'vendor/d3-cloud/d3.layout.cloud.js') : null);
    }
    if (!api.d3Url) api.d3Url = '/oconeco/vendor/d3-cloud/d3.layout.cloud.js';

    var SVGNS = 'http://www.w3.org/2000/svg';
    var TIER_SIZES = [12, 15, 19];                // chips default font px, smallest tier first (>= 12: readable floor)
    var CHIP_RANGE = { minPx: 12, maxPx: 26 };    // chips with tiers:false: continuous scale default
    var TOP_SHARE = 0.75;                         // continuous scale: words at >= this share of the range go bold
    var DEFAULTS = {
        view: 'cloud', chipStyle: 'well', padding: 10, height: 160, minPx: 11, maxPx: 33, maxWords: 50,
        label: 'Term cloud', emptyMessage: 'Nothing to show yet.',
        loadingMessage: 'Loading...', errorMessage: 'Could not load.'
    };

    // Per-box state: the newest render's token. A layout (or fetch) that finishes under an older token
    // is dropped, never painted.
    var states = new WeakMap();
    function stateOf(box) {
        var s = states.get(box);
        if (!s) { s = { token: 0 }; states.set(box, s); }
        return s;
    }

    function injectStyle() {
        if (document.querySelector('style[data-oconeco-cloud]')) return;
        var st = document.createElement('style');
        st.setAttribute('data-oconeco-cloud', '');
        st.textContent =
            '.oc-cloud{display:block;width:100%;height:auto;font-family:inherit;background:var(--oc-cloud-well,var(--page,var(--canvas,var(--surface-2,#f3f4f6))));border:1px solid var(--oc-cloud-well-border,var(--hairline,var(--line,#cbd5e1)));border-radius:.375rem}' +
            '.oc-cloud[data-cloud-style=tinted]{background:transparent;border-color:transparent}' +
            '.oc-cloud-pill{fill:var(--oc-cloud-chip-bg,var(--surface,#ffffff));stroke:var(--oc-cloud-chip-border,var(--hairline,var(--line,#cbd5e1)));stroke-width:1}' +
            '.oc-cloud-pill.oc-cloud-pill-top{stroke:var(--oc-cloud-chip-top-border,var(--line,#94a3b8))}' +
            '.oc-cloud[data-cloud-style=tinted] .oc-cloud-pill{fill:var(--accent-soft,var(--surface-2,#eef2ff))}' +
            '.oc-cloud-pill[data-clickable=true]{cursor:pointer}' +
            '.oc-cloud text{fill:var(--oc-cloud-fill,var(--accent,#4338ca));font-family:inherit}' +
            '.oc-cloud text[role=button],button.oc-cloud-chip{cursor:pointer}' +
            '.oc-cloud text[role=button]:hover{text-decoration:underline}' +
            '.oc-cloud text[role=button]:focus,.oc-cloud text[role=button]:focus-visible{outline:2px solid var(--oc-cloud-fill,var(--accent,#4338ca));outline-offset:2px;text-decoration:underline}' +
            '.oc-cloud-chips{display:flex;flex-wrap:wrap;align-items:center;gap:.375rem .45rem;margin:0;padding:.5rem;list-style:none;background:var(--oc-cloud-well,var(--page,var(--canvas,var(--surface-2,#f3f4f6))));border:1px solid var(--oc-cloud-well-border,var(--hairline,var(--line,#cbd5e1)));border-radius:.375rem}' +
            '.oc-cloud-chips[data-cloud-style=tinted]{background:transparent;border-color:transparent;padding:.125rem 0}' +
            '.oc-cloud-chips>li{display:inline-flex;max-width:100%}' +
            'button.oc-cloud-chip{appearance:none;font:inherit;margin:0}' +
            '.oc-cloud-chip{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:.2em;padding:.15em .52em;border-radius:.375rem;background:var(--oc-cloud-chip-bg,var(--surface,#ffffff));border:1px solid var(--oc-cloud-chip-border,var(--hairline,var(--line,#cbd5e1)));color:var(--oc-cloud-fill,var(--accent,#4338ca));line-height:1.25;max-width:100%;text-align:left;transition:background-color 120ms ease,border-color 120ms ease}' +
            '.oc-cloud-chip.oc-cloud-top{font-weight:600;border-color:var(--oc-cloud-chip-top-border,var(--line,#94a3b8))}' +
            '.oc-cloud-count{font-size:.7rem;font-weight:400;color:var(--ink-muted,inherit);margin-left:.1em}' +
            '.oc-cloud-chip.oc-cloud-low{color:var(--ink-muted,inherit)}' + // token, not opacity: 4.5:1 holds per theme
            '.oc-cloud-chips[data-cloud-style=tinted] .oc-cloud-chip{background:var(--accent-soft,var(--surface-2,#eef2ff))}' +
            '.oc-cloud-chips[data-cloud-style=tinted] .oc-cloud-chip.oc-cloud-low{background:var(--surface-2,var(--page,#f3f4f6))}' +
            'button.oc-cloud-chip:hover{background:var(--row-hover,var(--accent-soft,#eef2ff));border-color:var(--oc-cloud-fill,var(--accent,#4338ca));text-decoration:underline}' +
            'button.oc-cloud-chip:focus-visible{outline:2px solid var(--oc-cloud-fill,var(--accent,#4338ca));outline-offset:2px;border-color:var(--oc-cloud-fill,var(--accent,#4338ca))}' +
            '.oc-cloud-msg{margin:0;font-size:.875em;opacity:.75}' +
            '@media (forced-colors:active){.oc-cloud,.oc-cloud-chips{background:Canvas;border-color:CanvasText}.oc-cloud-chip{background:Canvas;color:CanvasText;border-color:ButtonText}.oc-cloud-pill{fill:Canvas;stroke:CanvasText}}';
        (document.head || document.documentElement).appendChild(st);
    }

    function clear(box) {
        while (box.firstChild) box.removeChild(box.firstChild);
    }

    function message(box, text, cls) {
        clear(box);
        var p = document.createElement('p');
        p.className = 'oc-cloud-msg' + (cls ? ' ' + cls : '');
        p.textContent = text;
        box.appendChild(p);
        return p;
    }

    function validTiers(t) {
        if (!Array.isArray(t) || t.length !== 3) return null;
        var n = t.map(Number);
        return n.every(function (x) { return x > 0 && isFinite(x); }) ? n : null;
    }

    function cfg(options) {
        var o = {};
        Object.keys(DEFAULTS).forEach(function (k) { o[k] = DEFAULTS[k]; });
        var given = options || {};
        if (given.view === 'chips') { o.minPx = CHIP_RANGE.minPx; o.maxPx = CHIP_RANGE.maxPx; } // used with tiers:false
        Object.keys(given).forEach(function (k) { if (given[k] !== undefined) o[k] = given[k]; });
        o.tiers = o.view === 'chips' && given.tiers !== false ? (validTiers(given.tiers) || TIER_SIZES) : false;
        var lo = Math.max(1, Number(o.minPx) || 1), hi = Math.max(lo, Number(o.maxPx) || lo);
        o.minPx = lo; o.maxPx = hi;
        o.chipStyle = o.chipStyle === 'tinted' ? 'tinted' : 'well';
        o.padding = Math.max(2, Number(o.padding) || DEFAULTS.padding);
        return o;
    }

    // Heaviest maxWords rows as private word objects; the caller's rows are never mutated.
    function prepare(rows, o) {
        var list = (rows || []).filter(function (r) { return r && r.text != null && r.text !== ''; })
            .map(function (r) { return { row: r, w: Math.max(0, Number(r.weight) || 0) }; });
        list.sort(function (a, b) { return b.w - a.w; });
        list = list.slice(0, Math.max(0, o.maxWords));
        if (o.tiers) return tiered(list, o.tiers);
        var max = list.length ? list[0].w : 0;
        return list.map(function (e) {
            var t = max > 0 ? Math.sqrt(e.w / max) : 1;
            return { text: String(e.row.text), size: Math.round(o.minPx + (o.maxPx - o.minPx) * t), top: t >= TOP_SHARE, row: e.row };
        });
    }

    // Tiers by RANK, not count value (counts are skewed: value thirds would put nearly every word in the
    // bottom tier). list is sorted heaviest first. Equal counts share the rank of the first of them, so
    // they always land in the same tier and step. Rank r of n -> tier floor(3r/n) (0 = top third); inside
    // that tier the same split gives step 0 = top (semibold), 1 = regular, 2 = bottom (muted ink).
    function tiered(list, sizes) {
        var n = list.length, first = 0;
        return list.map(function (e, i) {
            if (i > 0 && e.w !== list[i - 1].w) first = i;
            var tier = Math.floor(first * 3 / n);
            var start = Math.ceil(tier * n / 3), len = Math.ceil((tier + 1) * n / 3) - start;
            var step = Math.min(2, Math.floor((first - start) * 3 / len));
            return { text: String(e.row.text), size: sizes[2 - tier], top: step === 0, low: step === 2, row: e.row };
        });
    }

    function tip(row) {
        var n = row.count != null ? row.count : row.weight;
        return String(row.text) + (n != null ? ' (' + n + ')' : '');
    }

    function decorate(el, row, o) {
        if (o.classOf) {
            var c = o.classOf(row);
            if (c) String(c).split(/\s+/).filter(Boolean).forEach(function (k) { el.classList.add(k); });
        }
        if (o.datasetFor) {
            var d = o.datasetFor(row);
            if (d) Object.keys(d).forEach(function (k) {
                if (d[k] != null) el.setAttribute('data-' + k, d[k]);
            });
        }
        if (o.onClick) {
            if (el.namespaceURI === SVGNS) { // an HTML chip is a native <button>; an svg word needs the ARIA
                el.setAttribute('tabindex', '0');
                el.setAttribute('role', 'button');
            }
            el.addEventListener('click', function () { o.onClick(row); });
        }
    }

    // Enter/Space on a focused svg word go through keymap.js, not a listener of this file's own
    // (corpusminder's keydown_outside_keymap lint ratchet). One binding serves every cloud on the page;
    // it acts only when focus is on a clickable svg word and leaves every other Enter/Space alone.
    // Returns false when keymap.js is missing or refuses: the caller then draws chips (native buttons).
    var keysReady = null;
    function ensureKeys() {
        if (keysReady !== null) return keysReady;
        keysReady = !!(window.keymap && typeof window.keymap.register === 'function') && window.keymap.register({
            id: 'oc-cloud.activate', scope: 'cloud', keys: ['Enter', 'Space'],
            label: 'Open the focused cloud word',
            handler: function (e) {
                var el = document.activeElement;
                if (!el || el.namespaceURI !== SVGNS || el.getAttribute('role') !== 'button' || !el.closest('svg.oc-cloud')) return;
                e.preventDefault();
                el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            }
        }) !== false;
        return keysReady;
    }

    function drawChips(box, words, o) {
        clear(box);
        var ul = document.createElement('ul');
        ul.className = 'oc-cloud-chips';
        ul.setAttribute('aria-label', o.label);
        if (o.chipStyle === 'tinted') ul.setAttribute('data-cloud-style', 'tinted');
        words.forEach(function (w) {
            var li = document.createElement('li');
            // Clickable words are native buttons: Enter and Space work with no key listener at all.
            var el = li;
            if (o.onClick) {
                el = document.createElement('button');
                el.type = 'button';
                li.appendChild(el);
            }
            el.className = 'oc-cloud-chip' + (w.top ? ' oc-cloud-top' : '') + (w.low ? ' oc-cloud-low' : '');
            el.style.fontSize = w.size + 'px';
            el.textContent = w.text;
            if (o.showCount) {
                var n = w.row.count != null ? w.row.count : w.row.weight;
                if (n != null) {
                    var c = document.createElement('span');
                    c.className = 'oc-cloud-count';
                    c.textContent = '(' + n + ')';
                    el.appendChild(c);
                }
            }
            el.title = tip(w.row);
            decorate(el, w.row, o);
            ul.appendChild(li);
        });
        box.appendChild(ul);
        return ul;
    }

    function drawCloud(box, placed, width, o) {
        clear(box);
        var svg = document.createElementNS(SVGNS, 'svg');
        svg.setAttribute('class', 'oc-cloud');
        svg.setAttribute('role', 'group');
        svg.setAttribute('aria-label', o.label);
        if (o.chipStyle === 'tinted') svg.setAttribute('data-cloud-style', 'tinted');
        svg.setAttribute('viewBox', '-8 -6 ' + (width + 16) + ' ' + (o.height + 12));
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        var g = document.createElementNS(SVGNS, 'g');
        g.setAttribute('transform', 'translate(' + width / 2 + ',' + o.height / 2 + ')');
        var texts = [];
        placed.forEach(function (w) {
            var t = document.createElementNS(SVGNS, 'text');
            t.setAttribute('text-anchor', 'middle');
            t.setAttribute('font-size', w.size);
            if (w.top) t.setAttribute('font-weight', '600');
            t.setAttribute('transform', 'translate(' + w.x + ',' + w.y + ')rotate(' + (w.rotate || 0) + ')');
            t.textContent = w.text;
            var title = document.createElementNS(SVGNS, 'title');
            title.textContent = tip(w.row);
            t.appendChild(title);
            decorate(t, w.row, o);
            g.appendChild(t);
            texts.push(t);
        });
        svg.appendChild(g);
        box.appendChild(svg);
        // Draw pill boxes behind all text in one back layer so no pill ever paints over a neighbouring word.
        var firstText = texts[0] || null;
        placed.forEach(function (w, idx) {
            var t = texts[idx];
            try {
                if (typeof t.getBBox !== 'function') return;
                var bb = t.getBBox();
                if (!bb || !(bb.width > 0) || !(bb.height > 0)) return;
                var padX = 5, padY = 0.5;
                var r = document.createElementNS(SVGNS, 'rect');
                r.setAttribute('class', 'oc-cloud-pill' + (w.top ? ' oc-cloud-pill-top' : ''));
                r.setAttribute('x', (bb.x - padX).toFixed(1));
                r.setAttribute('y', (bb.y - padY).toFixed(1));
                r.setAttribute('width', (bb.width + padX * 2).toFixed(1));
                r.setAttribute('height', (bb.height + padY * 2).toFixed(1));
                r.setAttribute('rx', '5');
                r.setAttribute('ry', '5');
                r.setAttribute('transform', t.getAttribute('transform') || '');
                if (o.onClick) {
                    r.setAttribute('data-clickable', 'true');
                    r.addEventListener('click', function () { o.onClick(w.row); });
                }
                g.insertBefore(r, firstText);
            } catch (_) {
                // Hidden/detached SVG or jsdom without getBBox: keep plain text without throwing.
            }
        });
        return svg;
    }

    // Resolves true when window.d3.layout.cloud exists (loading the vendored copy once if needed).
    var d3Promise = null;
    function ensureD3() {
        function have() { return !!(window.d3 && window.d3.layout && window.d3.layout.cloud); }
        if (have()) return Promise.resolve(true);
        if (!d3Promise) {
            d3Promise = new Promise(function (resolve) {
                var s = document.createElement('script');
                s.src = api.d3Url;
                s.onload = function () { resolve(have()); };
                s.onerror = function () { d3Promise = null; resolve(false); };
                (document.head || document.documentElement).appendChild(s);
            });
        }
        return d3Promise;
    }

    api.render = function (box, rows, options) {
        injectStyle();
        var o = cfg(options);
        var st = stateOf(box);
        var token = ++st.token;
        box.removeAttribute('aria-busy');

        var words = prepare(rows, o);
        if (!words.length) {
            message(box, o.emptyMessage, 'oc-cloud-empty');
            if (o.onRendered) o.onRendered(null);
            return Promise.resolve(null);
        }
        if (o.view === 'chips') {
            var list = drawChips(box, words, o);
            if (o.onRendered) o.onRendered(list);
            return Promise.resolve(list);
        }

        return ensureD3().then(function (ok) {
            if (token !== st.token) return null; // a newer render took over while d3 loaded
            // No layout engine, or clickable words with no keymap.js to give them Enter/Space: show chips.
            if (!ok || (o.onClick && !ensureKeys())) {
                var fallback = drawChips(box, words, o);
                if (o.onRendered) o.onRendered(fallback);
                return fallback;
            }
            var width = Math.max(box.clientWidth || 0, 320);
            var font = window.getComputedStyle(box).fontFamily || 'sans-serif';
            // A superseded layout is not stopped (a stopped d3-cloud never fires 'end', which would leave
            // this promise pending); it finishes and the token check below drops it.
            return new Promise(function (resolve) {
                var layout = window.d3.layout.cloud()
                    .size([width, o.height])
                    .words(words)
                    .padding(o.padding)
                    .rotate(0)
                    .font(font)
                    .fontSize(function (d) { return d.size; })
                    .on('end', function (placed) {
                        if (token !== st.token) { resolve(null); return; } // stale layout: do not paint
                        var svg = drawCloud(box, placed, width, o);
                        if (o.onRendered) o.onRendered(svg);
                        resolve(svg);
                    });
                layout.start();
            });
        });
    };

    api.fetchAndRender = function (box, url, options) {
        injectStyle();
        var o = cfg(options);
        var st = stateOf(box);
        var token = ++st.token; // a newer render/fetch makes this response stale
        box.setAttribute('aria-busy', 'true');
        message(box, o.loadingMessage, 'oc-cloud-loading');
        return fetch(url, o.fetchInit || { credentials: 'same-origin', headers: { Accept: 'application/json' } })
            .then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.json();
            })
            .then(function (json) {
                if (token !== st.token) return null;
                var rows = o.toRows ? o.toRows(json) : json;
                return api.render(box, rows, options);
            })
            .catch(function () {
                if (token !== st.token) return null;
                box.removeAttribute('aria-busy');
                message(box, o.errorMessage, 'oc-cloud-error');
                return null;
            });
    };

    // Runs fn() once: now if the panel with this id is open, else on its first oconeco:panel-toggle
    // (open) event from panel.js. Lets a collapsed cloud panel load its data only when first looked at.
    api.onFirstOpen = function (panelId, fn) {
        var section = document.getElementById(panelId);
        var btn = section && section.querySelector('[data-panel-toggle]');
        if (btn && btn.getAttribute('aria-expanded') === 'true') { fn(); return; }
        function onToggle(e) {
            if (!e.detail || e.detail.panelId !== panelId || !e.detail.open) return;
            document.removeEventListener('oconeco:panel-toggle', onToggle);
            fn();
        }
        document.addEventListener('oconeco:panel-toggle', onToggle);
    };

    window.OconecoCloud = api;
})();
