/**
 * keymap.js -- single keyboard-shortcut registry (issue #1067, epic #1071 UI policy phase 1).
 *
 * Every global or page-level shortcut registers here instead of adding its own
 * `document.addEventListener('keydown', ...)`. This is the one file that installs a
 * document/window-level keydown listener for shortcuts; a page-specific widget that owns
 * arrow-key/row navigation scoped to itself (a tree, a combobox, an editable table row --
 * the "table cursor keys" work deferred to phase 2 with ui/table) keeps its own listener and
 * is exempt, listed in this issue's PR body.
 *
 * API:
 *   window.keymap.register({id, scope, keys, label, handler, passive})
 *     - id: stable string, unique. Re-registering the same id replaces it.
 *     - scope: a grouping label for the `?` overlay ('global', 'table', 'editing', or a
 *       page-specific name like 'concepts'). Purely cosmetic -- it does not gate dispatch.
 *     - keys: array of tinykeys key-sequence strings, e.g. ['$mod+K'], ['/'], ['g 1'].
 *     - label: shown in the `?` overlay.
 *     - handler(event, matchedSequence): called when one of `keys` matches. Omit for a
 *       `passive: true` entry, which only documents a pre-existing exempt listener in the
 *       overlay and installs nothing.
 *     - typingGuard: true keeps a binding quiet while focus is in a text field even though its keys
 *       would not be guarded by shape alone (an unmodified named key such as 'F2' or 'ArrowDown').
 *     - allowWhileTyping: true lets a binding fire inside a text field even when the key would
 *       otherwise be guarded (single-character shape, or another binding's typingGuard on the same
 *       key): for a widget that owns the key in its own field. The guard is per binding.
 *     - Registration is refused (logged, returns false) for a reserved combination:
 *       Ctrl/Cmd+W/T/N/Tab/L/Q, any modifier+digit, or Alt+letter.
 *   window.keymap.unregister(id)
 *   window.keymap.pushLayer(id, onEscape) / popLayer(id)
 *     - A modal, menu or popover that isn't a native <dialog> pushes a layer when it opens
 *       and pops it (idempotent) whenever it closes, however it closes. The single built-in
 *       Escape binding below pops and calls the topmost layer's `onEscape`; with no layer
 *       open, Escape does nothing (it never navigates).
 *   window.keymap.formatKeySeq(seq) -- "$mod+K" -> "Ctrl+K", for any caller that renders a chord.
 *   window.keymap.beginCapture(onChordStaged, onCommit, onCancel) / endCapture()
 *     - Settings → Keyboard's (issue #1204) press-to-bind widget: the one other place besides
 *       this file that needs a raw keydown. `beginCapture` installs ITS OWN capturing-phase
 *       window listener (so it still counts as "this file's one listener" for the
 *       `keydown_outside_keymap` lint ratchet) and calls `onChordStaged(chord)` on every
 *       non-modifier keydown, letting the caller re-press to change its mind before committing.
 *       A bare Enter calls `onCommit()` (the caller reads back whatever it last staged); a bare
 *       Escape calls `onCancel()` instead and ends capture. Because Enter/Escape are reserved for
 *       commit/cancel here, rebinding an action onto either from this widget isn't supported --
 *       `resetBinding` is the way back to a default that happens to be one of them (e.g.
 *       `table-expand.open`'s "Enter").
 *
 * Built-in rule: an unmodified single-character key sequence (e.g. '/', 'g 1'), or one whose
 * only modifier is Shift (e.g. 'Shift+?' -- Shift is how a US keyboard types '?' at all, not
 * a real chord), never fires while focus is in an input/textarea/select or a contenteditable;
 * a sequence with a real modifier (e.g. '$mod+K') always fires.
 *
 * **Server-visible action registry (issue #1204):** Settings → Keyboard needs to list every
 * registered action even though most of them only exist once their owning page's own script
 * runs `register()` -- the issue offered two ways to make that possible and asked this file to
 * document the pick. Chosen: a hand-maintained Kotlin manifest,
 * `com.oconeco.corpusminder.web.keymap.KeymapActionCatalog`, is the single source of truth for
 * the settings table, kept in sync with the matching `register()` call below/in each page's own
 * JS by hand -- NOT a shared JS module this file's registrations declare themselves into. That
 * catalog's own KDoc explains which existing `register()` calls it deliberately leaves out (every
 * `passive: true` entry, plus `concepts.section-*`) and why.
 *
 * **Overrides (issue #1204):** `register()` applies this user's saved override (if any) to
 * `binding.keys` before storing it -- so every call site, including one that runs after this
 * file loads (an HTMX-swapped page's own script re-registering on load), picks up the override
 * automatically with no extra call. The overrides themselves come from a `<meta
 * name="keymap-overrides">` tag `layouts/main.html` renders server-side
 * (`GlobalModelAttributeAdvice.keymapOverridesJson`, `{actionId: [keys]|[]}`, `[]` meaning
 * unbound) and are read synchronously below, before either built-in `register()` call runs --
 * an async fetch here would let the very first paint flash the shipped default before the real
 * value arrived.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocKeymapLoaded) return;
    window.__ocKeymapLoaded = true;

    if (!window.tinykeys || typeof window.tinykeys.tinykeys !== 'function') {
        console.error('keymap: tinykeys is not loaded; shortcuts are disabled');
        // Every method a caller might reach for needs a stub here, not just the ones this file
        // itself calls -- showOverlay/toggleOverlay were missing (self-review, issue #1068),
        // which threw from the profile menu's "Keyboard shortcuts" item and from
        // fragments/search-results-split.html's own `window.keymap && window.keymap.toggleOverlay()`
        // guard, since that guard only checks window.keymap exists, not which methods it has.
        window.keymap = {
            register: function () { return false; },
            unregister: function () {},
            pushLayer: function () {},
            popLayer: function () {},
            showOverlay: function () {},
            toggleOverlay: function () {},
            formatKeySeq: function (seq) { return seq; },
            isTypingTarget: function () { return false; },
            keepsArrowKeys: function () { return false; },
            beginCapture: function () {},
            endCapture: function () {}
        };
        return;
    }

    var RESERVED_LETTERS = ['w', 't', 'n', 'tab', 'l', 'q'];
    var SCOPE_LABELS = {
        global: 'Global',
        table: 'Table',
        editing: 'Editing'
    };

    var overrides = (function () {
        var meta = document.querySelector('meta[name="keymap-overrides"]');
        if (!meta) {
            return {};
        }
        try {
            var parsed = JSON.parse(meta.getAttribute('content') || '{}');
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (e) {
            console.error('keymap: could not parse keymap-overrides meta tag', e);
            return {};
        }
    })();

    // Where the overlay's "Customize shortcuts" link points. An app with no Settings -> Keyboard
    // page renders `<meta name="keymap-customize-url" content="">` to drop the link; with no tag at
    // all the link keeps pointing at corpusminder's /settings/keyboard.
    function customizeUrl() {
        var meta = document.querySelector('meta[name="keymap-customize-url"]');
        return meta ? (meta.getAttribute('content') || '') : '/settings/keyboard';
    }

    function effectiveKeysFor(id, defaultKeys) {
        return Object.prototype.hasOwnProperty.call(overrides, id) ? overrides[id] : defaultKeys;
    }

    var registry = new Map(); // id -> binding
    var layers = []; // [{id, onEscape}]
    var unsubscribe = null;
    var overlayEl = null;
    var overlayOpen = false;
    var overlayReturnFocus = null;
    var captureKeydownHandler = null;

    function parseStep(step) {
        var parts = step.split('+');
        var key = parts.pop();
        return { mods: parts, key: key };
    }

    function isReservedStep(step) {
        var parsed = parseStep(step);
        if (parsed.mods.length === 0) {
            return false;
        }
        var key = parsed.key.toLowerCase();
        var hasCtrlOrMod = parsed.mods.indexOf('Control') !== -1 || parsed.mods.indexOf('Meta') !== -1 || parsed.mods.indexOf('$mod') !== -1;
        var hasAlt = parsed.mods.indexOf('Alt') !== -1;
        if (hasCtrlOrMod && RESERVED_LETTERS.indexOf(key) !== -1) {
            return true;
        }
        if (/^[0-9]$/.test(parsed.key)) {
            return true; // any modifier + digit
        }
        if (hasAlt && /^[a-z]$/i.test(parsed.key)) {
            return true;
        }
        return false;
    }

    function findReservedStep(keys) {
        for (var i = 0; i < keys.length; i++) {
            var steps = keys[i].trim().split(/\s+/);
            for (var j = 0; j < steps.length; j++) {
                if (isReservedStep(steps[j])) {
                    return steps[j];
                }
            }
        }
        return null;
    }

    function isUnmoddedSingleCharSeq(seq) {
        var steps = seq.trim().split(/\s+/);
        for (var i = 0; i < steps.length; i++) {
            var parsed = parseStep(steps[i]);
            // Shift alone doesn't count as a "real" modifier here: it's how a US keyboard
            // types a symbol like '?' in the first place, not a chord a typing user wouldn't
            // otherwise produce -- so 'Shift+?' still needs the typing-target guard below.
            var realMods = parsed.mods.filter(function (mod) { return mod !== 'Shift'; });
            if (realMods.length > 0 || parsed.key.length !== 1) {
                return false;
            }
        }
        return true;
    }

    function isTypingTarget(target) {
        if (!target) {
            return false;
        }
        var tag = (target.tagName || '').toLowerCase();
        if (tag === 'input') {
            // Inputs that take no typed text (a focused checkbox stays focused after a click)
            // must not swallow page shortcuts; Space/Enter still toggle natively.
            return !NON_TEXT_INPUT_TYPES.has((target.type || '').toLowerCase());
        }
        return tag === 'textarea' || tag === 'select' || !!target.isContentEditable;
    }

    // Controls that use the arrow keys natively although they take no typed text: a radio group
    // moves/selects with Up/Down, a slider changes value. Page-level arrow shortcuts must leave
    // these alone (keyboard accessibility); letter shortcuts like 'j' are unaffected.
    function keepsArrowKeys(target) {
        if (!target || (target.tagName || '').toLowerCase() !== 'input') {
            return false;
        }
        var type = (target.type || '').toLowerCase();
        return type === 'radio' || type === 'range';
    }

    var NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file']);

    function rebuildDispatcher() {
        if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
        }
        var bySeq = new Map();
        registry.forEach(function (binding) {
            if (binding.passive || !binding.handler) {
                return;
            }
            binding.keys.forEach(function (seq) {
                if (!bySeq.has(seq)) {
                    bySeq.set(seq, []);
                }
                bySeq.get(seq).push(binding);
            });
        });
        if (bySeq.size === 0) {
            return;
        }
        var map = {};
        bySeq.forEach(function (bindings, seq) {
            var byShape = isUnmoddedSingleCharSeq(seq);
            map[seq] = function (event) {
                var typing = isTypingTarget(event.target);
                bindings.forEach(function (binding) {
                    // Guarded per binding: a widget that owns the key inside its own field (a combobox's
                    // arrows and Enter) sets allowWhileTyping and still fires there, while a sibling on the
                    // same key that is guarded stays quiet.
                    if (typing && (byShape || binding.typingGuard) && !binding.allowWhileTyping) {
                        return;
                    }
                    binding.handler(event, seq);
                });
            };
        });
        unsubscribe = window.tinykeys.tinykeys(window, map);
    }

    function register(binding) {
        if (!binding || !binding.id || !Array.isArray(binding.keys) || binding.keys.length === 0) {
            console.error('keymap: invalid binding', binding);
            return false;
        }
        if (!binding.passive && typeof binding.handler !== 'function') {
            console.error('keymap: binding "' + binding.id + '" needs a handler (or passive: true)');
            return false;
        }
        // Effective keys = this user's saved override, if any, else the caller's own default --
        // applied here so every call site (including one that runs after this file has already
        // loaded, e.g. an HTMX-swapped page re-registering on load) picks up the override with no
        // extra work. An empty override array means "unbound": a real, intentional state, not a
        // validation failure, so it skips the reserved-combo check below (nothing to dispatch).
        var effectiveKeys = effectiveKeysFor(binding.id, binding.keys);
        if (effectiveKeys.length > 0) {
            var reserved = findReservedStep(effectiveKeys);
            if (reserved) {
                console.error('keymap: refusing reserved key combination "' + reserved + '" for binding "' + binding.id + '"');
                return false;
            }
        }
        registry.set(binding.id, {
            id: binding.id,
            scope: binding.scope || 'global',
            keys: effectiveKeys.slice(),
            label: binding.label || binding.id,
            handler: binding.passive ? null : binding.handler,
            passive: !!binding.passive,
            typingGuard: !!binding.typingGuard,
            allowWhileTyping: !!binding.allowWhileTyping
        });
        rebuildDispatcher();
        syncHintElements();
        return true;
    }

    function unregister(id) {
        if (registry.delete(id)) {
            rebuildDispatcher();
        }
    }

    /**
     * Keeps every static `<kbd data-keymap-hint="actionId">` in sync with that action's effective
     * binding (issue #1204 AC: "the `?` overlay and `<kbd>` hints must show the user's effective
     * bindings, not raw defaults") -- called on every register()/unregister() so a hint is always
     * live, and on DOMContentLoaded so a hint element rendered after this file already ran (an
     * HTMX swap) still gets filled in the first time it appears.
     */
    function syncHintElements() {
        document.querySelectorAll('[data-keymap-hint]').forEach(function (el) {
            var binding = registry.get(el.getAttribute('data-keymap-hint'));
            if (!binding) {
                return;
            }
            el.textContent = binding.keys.length ? formatKeySeq(binding.keys[0]) : 'Unbound';
        });
    }

    function pushLayer(id, onEscape) {
        layers = layers.filter(function (layer) { return layer.id !== id; });
        layers.push({ id: id, onEscape: onEscape });
    }

    function popLayer(id) {
        layers = layers.filter(function (layer) { return layer.id !== id; });
    }

    function formatKeySeq(seq) {
        return seq.trim().split(/\s+/).map(function (step) {
            return step.split('+').map(function (part) {
                if (part === '$mod') return 'Ctrl';
                if (part === 'Control') return 'Ctrl';
                if (part === 'Meta') return 'Cmd';
                if (part.length === 1) return part.toUpperCase();
                return part;
            }).join('+');
        }).join(' then ');
    }

    function scopeLabel(scope) {
        return SCOPE_LABELS[scope] || (scope.charAt(0).toUpperCase() + scope.slice(1));
    }

    function buildOverlay() {
        var overlay = document.createElement('dialog');
        overlay.id = 'keymap-help-overlay';
        overlay.setAttribute('aria-labelledby', 'keymap-help-title');
        overlay.className = 'p-0 m-auto mt-24 w-full max-w-lg bg-surface text-ink rounded-xl shadow-2xl border border-line-strong backdrop:bg-black/40';
        overlay.innerHTML =
            '<div class="max-h-[70vh] flex flex-col overflow-hidden rounded-xl">' +
            '  <div class="flex items-center justify-between gap-2 px-4 py-3 border-b border-hairline">' +
            '    <h2 id="keymap-help-title" class="text-base font-bold text-ink">Keyboard shortcuts</h2>' +
            '    <button id="keymap-help-close" type="button" aria-label="Close" class="text-ink-muted hover:text-ink p-1 rounded hover:bg-row-hover">' +
            '      <svg class="w-4 h-4" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>' +
            '    </button>' +
            '  </div>' +
            '  <div id="keymap-help-body" class="flex-1 overflow-y-auto px-4 py-3 space-y-4 text-sm"></div>' +
            (customizeUrl() ?
            '  <div class="px-4 py-2.5 border-t border-hairline text-right">' +
            '    <a href="' + customizeUrl().replace(/"/g, '&quot;') + '" class="text-xs text-accent hover:underline">Customize shortcuts &rarr;</a>' +
            '  </div>' : '') +
            '</div>';
        overlay.addEventListener('click', function (event) {
            if (event.target !== overlay) {
                return;
            }
            var rect = overlay.getBoundingClientRect();
            var inside = rect.width > 0 && rect.height > 0 &&
                event.clientX >= rect.left && event.clientX <= rect.right &&
                event.clientY >= rect.top && event.clientY <= rect.bottom;
            if (!inside) {
                hideOverlay();
            }
        });
        // Handle Escape inside the modal <dialog> before it reaches window's keymap.escape
        // listener so closing this help dialog never also pops an outer layer (e.g. an expanded
        // table row, oconeco-ui#331/#334).
        overlay.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                hideOverlay();
            }
        });
        overlay.addEventListener('cancel', function (event) {
            event.preventDefault();
            hideOverlay();
        });
        overlay.addEventListener('close', function () {
            if (overlayOpen) {
                finishHideOverlay();
            }
        });
        document.body.appendChild(overlay);
        overlay.querySelector('#keymap-help-close').addEventListener('click', hideOverlay);
        return overlay;
    }

    function renderOverlayContent() {
        var body = overlayEl.querySelector('#keymap-help-body');
        var groups = new Map();
        registry.forEach(function (binding) {
            if (!groups.has(binding.scope)) {
                groups.set(binding.scope, []);
            }
            groups.get(binding.scope).push(binding);
        });
        var scopes = Array.from(groups.keys()).sort(function (a, b) {
            if (a === 'global') return -1;
            if (b === 'global') return 1;
            return a.localeCompare(b);
        });
        var html = '';
        scopes.forEach(function (scope) {
            html += '<div><h3 class="text-xs font-semibold uppercase tracking-wide text-ink-muted mb-1.5">' + scopeLabel(scope) + '</h3><dl class="space-y-1">';
            groups.get(scope).forEach(function (binding) {
                var keysHtml = binding.keys.length
                    ? binding.keys.map(function (seq) {
                        return '<kbd class="text-xs border border-line rounded px-1.5 py-0.5 text-ink bg-surface-2">' + formatKeySeq(seq) + '</kbd>';
                    }).join('')
                    : '<span class="text-xs text-ink-muted">Unbound</span>';
                html += '<div class="flex items-center justify-between gap-3">' +
                    '<dt class="text-ink">' + binding.label + '</dt>' +
                    '<dd class="flex gap-1">' + keysHtml + '</dd>' +
                    '</div>';
            });
            html += '</dl></div>';
        });
        body.innerHTML = html || '<p class="text-ink-muted">No shortcuts are active on this page.</p>';
    }

    function ensureOverlay() {
        if (!overlayEl) {
            overlayEl = buildOverlay();
        }
        return overlayEl;
    }

    function showOverlay() {
        ensureOverlay();
        renderOverlayContent();
        // Record return-focus target before showModal() moves focus into the dialog.
        if (!overlayReturnFocus) {
            overlayReturnFocus = document.activeElement;
        }
        if (!overlayEl.open) {
            if (typeof overlayEl.showModal === 'function') {
                try {
                    overlayEl.showModal();
                } catch (e) {
                    overlayEl.setAttribute('open', '');
                }
            } else {
                overlayEl.setAttribute('open', '');
            }
        }
        overlayOpen = true;
        pushLayer('keymap.overlay', hideOverlay);
        var closeBtn = overlayEl.querySelector('#keymap-help-close');
        if (closeBtn && !overlayEl.contains(document.activeElement)) {
            closeBtn.focus();
        }
    }

    function finishHideOverlay() {
        var wasOpen = overlayOpen;
        overlayOpen = false;
        popLayer('keymap.overlay');
        var back = overlayReturnFocus;
        overlayReturnFocus = null;
        if (wasOpen && back && back !== document.body && document.contains(back) && typeof back.focus === 'function') {
            back.focus();
        }
    }

    function hideOverlay() {
        if (overlayEl) {
            if (typeof overlayEl.close === 'function' && overlayEl.open) {
                try {
                    overlayEl.close();
                } catch (e) {
                    overlayEl.removeAttribute('open');
                }
            } else {
                overlayEl.removeAttribute('open');
            }
        }
        finishHideOverlay();
    }

    function toggleOverlay() {
        if (overlayOpen) {
            hideOverlay();
        } else {
            showOverlay();
        }
    }

    function isModifierOnlyKey(key) {
        return key === 'Control' || key === 'Meta' || key === 'Alt' || key === 'Shift';
    }

    function chordFromEvent(event) {
        var mods = [];
        if (event.ctrlKey || event.metaKey) {
            mods.push('$mod');
        }
        if (event.altKey) {
            mods.push('Alt');
        }
        if (event.shiftKey) {
            mods.push('Shift');
        }
        var key = event.key === ' ' ? 'Space' : event.key;
        // A single letter typed alongside a real modifier (Ctrl/Meta/Alt -- not Shift alone) is
        // conventionally spelled uppercase across this codebase's own registrations (e.g.
        // "$mod+K"), since event.key itself is lowercase unless Shift was also held. Canonicalize
        // here so a captured chord compares equal to an existing default/other override with the
        // same physical combo -- self-review on issue #1204 caught "$mod+k" (captured) silently
        // failing to clash against "$mod+K" (nav.command-palette's default).
        var hasRealModifier = mods.indexOf('$mod') !== -1 || mods.indexOf('Alt') !== -1;
        if (hasRealModifier && key.length === 1 && /[a-zA-Z]/.test(key)) {
            key = key.toUpperCase();
        }
        return mods.concat([key]).join('+');
    }

    /** See this file's header KDoc for the staged-chord/commit/cancel contract. */
    function beginCapture(onChordStaged, onCommit, onCancel) {
        endCapture();
        captureKeydownHandler = function (event) {
            if (isModifierOnlyKey(event.key)) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Escape') {
                endCapture();
                onCancel();
                return;
            }
            if (event.key === 'Enter') {
                endCapture();
                onCommit();
                return;
            }
            onChordStaged(chordFromEvent(event));
        };
        window.addEventListener('keydown', captureKeydownHandler, true);
    }

    function endCapture() {
        if (captureKeydownHandler) {
            window.removeEventListener('keydown', captureKeydownHandler, true);
            captureKeydownHandler = null;
        }
    }

    window.keymap = {
        register: register,
        unregister: unregister,
        pushLayer: pushLayer,
        popLayer: popLayer,
        showOverlay: showOverlay,
        toggleOverlay: toggleOverlay,
        formatKeySeq: formatKeySeq,
        isTypingTarget: isTypingTarget,
        keepsArrowKeys: keepsArrowKeys,
        beginCapture: beginCapture,
        endCapture: endCapture
    };

    document.addEventListener('DOMContentLoaded', syncHintElements);
    // A hint swapped in later (UI-TPL-07, oconeco-ui#335): a repeated script run returns at the guard, so fill hints on htmx's load event.
    document.addEventListener('htmx:load', syncHintElements);
    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (overlayReturnFocus && el && el.contains && el.contains(overlayReturnFocus)) {
            overlayReturnFocus = null;
        }
    });

    register({
        id: 'keymap.overlay',
        scope: 'global',
        // '?' on a US keyboard is physically Shift+/; tinykeys requires every held modifier
        // to be named in the binding, so the bare '?' never matched (self-review, issue #1067).
        keys: ['Shift+?'],
        label: 'Show this shortcut list',
        handler: function (event) {
            event.preventDefault();
            toggleOverlay();
        }
    });

    register({
        id: 'keymap.escape',
        scope: 'global',
        keys: ['Escape'],
        label: 'Close the open dialog, menu or overlay',
        handler: function (event) {
            // If an inner widget (inline field editor, omnibar, suggestion list) already handled
            // Escape and called preventDefault(), do not also pop an outer layer on the same
            // keypress (oconeco-ui#331).
            if (event.defaultPrevented || layers.length === 0) {
                return;
            }
            var top = layers.pop();
            event.preventDefault();
            top.onEscape(event);
        }
    });
})();
