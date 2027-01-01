/**
 * hover-card.js -- primary-field hover card (issue #1094, UI policy section 5).
 *
 * Wires up any `[data-hover-card-trigger]` element (a table row's primary-field link,
 * pointing at the id of a `oconeco/hover-card :: card(meta)` sitting beside it): opens
 * the card after ~400ms of hover, or immediately when the trigger has keyboard focus and the
 * user presses 'i' (registered through window.keymap, not a stray keydown listener). Leaving
 * the trigger closes the card after a short grace period, canceled if the pointer or focus
 * moved onto the card itself instead (its own copy button must be reachable by mouse or Tab).
 * Escape closes it via the keymap layer stack. Visibility is driven by the `hidden` class
 * rather than relying solely on the `popover` attribute's own UA stylesheet, since this repo's
 * HtmlUnit-based functional tests implement neither showPopover()/hidePopover() nor
 * :popover-open -- showPopover()/hidePopover() are still called when present, so a real
 * browser gets native top-layer rendering and outside-click light-dismiss on top. positionCard()
 * resets the `[popover]` UA stylesheet's `inset`/`margin` before setting top/left, since those
 * defaults would otherwise center the card instead of pinning it under the trigger; a `toggle`
 * listener resyncs the `hidden` class (and keymap layer) if a real browser's own light-dismiss
 * or Escape closes the popover without going through this module's own closeCard().
 *
 * Cut-off cells (one-line rows, UI policy §5): a `[data-hover-card-clip]` trigger is a table cell's
 * one-line clip box, pointing at its table's one shared `[data-hover-card-clip-card]`. It opens
 * like any other trigger (hover ~400ms, or `i` with the row focused), but only when the box's text
 * is really cut off, and the card is filled with that text, capped at CLIP_MAX_CHARS. A cell that
 * holds its own id-card trigger (the primary field's link) leaves the hover to that card while the
 * pointer is on it.
 *
 * The copy button best-effort writes the id to the clipboard (async Clipboard API, falling
 * back to a hidden-textarea execCommand('copy') where neither is available) and always shows a
 * visible "Copied" confirmation regardless of whether the underlying write actually succeeded --
 * that confirmation is also what proves the button works in a test environment with no
 * clipboard access of its own.
 */
(function () {
    'use strict';

    // fand-app loads this script inside <main>, which htmx swaps (and re-evaluates) on every history
    // restore; a second run would stack a second document click listener and historyRestore handler.
    if (window.__ocoHoverCardLoaded) return;
    window.__ocoHoverCardLoaded = true;

    var OPEN_DELAY_MS = 400;
    var CLOSE_GRACE_MS = 150;
    var COPIED_FEEDBACK_MS = 1500;
    var CLIP_MAX_CHARS = 400;
    var openTimers = new WeakMap(); // trigger -> pending open setTimeout id
    var closeTimers = new WeakMap(); // trigger -> pending close setTimeout id
    var clickDelegationBound = false;

    function cardFor(trigger) {
        var targetId = trigger.getAttribute('data-hover-card-trigger');
        return targetId ? document.getElementById(targetId) : null;
    }

    function isClipTrigger(trigger) {
        return trigger.hasAttribute('data-hover-card-clip');
    }

    // True when the clip box is taller than its one line (a <br/> or stacked blocks in the cell),
    // or it or anything inside it is wider than the space it is shown in. Inline elements report
    // clientWidth 0, so only boxes are compared.
    function isClipped(box) {
        if (box.clientHeight > 0 && box.scrollHeight > box.clientHeight + 1) {
            return true;
        }
        var els = [box].concat(Array.prototype.slice.call(box.querySelectorAll('*')));
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
                return true;
            }
        }
        return false;
    }

    // BEGIN clip-text
    function clipText(box) {
        // Leave out any id card or screen-reader-only text that sits inside the cell.
        var copy = box.cloneNode(true);
        copy.querySelectorAll('[popover], .sr-only, .hidden').forEach(function (el) { el.remove(); });
        // Lines the cell stacked (<br/>, blocks) read as separate parts, not run together.
        copy.querySelectorAll('br').forEach(function (el) { el.replaceWith(' \u00b7 '); });
        copy.querySelectorAll('div, p, li, dt, dd, pre, blockquote, .block, .flex-col > *').forEach(function (el) { el.prepend(' '); el.append(' '); });
        var text = (copy.textContent || '').replace(/\s+/g, ' ').trim();
        return text.length > CLIP_MAX_CHARS ? text.slice(0, CLIP_MAX_CHARS).trimEnd() + '\u2026' : text;
    }
    // END clip-text

    function nestedTriggerHovered(trigger) {
        try {
            return !!trigger.querySelector('[data-hover-card-trigger]:hover');
        } catch (e) {
            return false;
        }
    }

    function layerId(card) {
        return 'hover-card.' + card.id;
    }

    function positionCard(card, trigger) {
        var rect = trigger.getBoundingClientRect();
        var margin = 8;
        var top = rect.bottom + margin;
        var left = rect.left;
        // The UA stylesheet for an open `[popover]` sets `inset: 0; margin: auto`, which --
        // combined with this card's explicit width -- centers it between (top, left) and the
        // viewport's bottom-right corner instead of pinning it under the trigger. Reset all of
        // that first so the explicit top/left below are the only offsets left in play.
        card.style.inset = 'auto';
        card.style.margin = '0';
        card.style.top = top + 'px';
        card.style.left = left + 'px';
        // offsetWidth only reflects the card's real size once it's no longer `hidden`.
        var maxLeft = window.innerWidth - card.offsetWidth - margin;
        if (maxLeft > 0 && left > maxLeft) {
            card.style.left = maxLeft + 'px';
        } else if (left < margin) {
            card.style.left = margin + 'px';
        }
    }

    // Tracks the one trigger and card currently open, so an htmx swap that removes either (an
    // inline-edit PATCH or a polling outerHTML table swap) can close and pop its keymap layer even
    // when HTMX has already inserted a hidden replacement card with the same id before running
    // `htmx:beforeCleanupElement` (oconeco-ui#303). At most one card is ever open at a time.
    var openTrigger = null;
    var openCardEl = null;

    function openCard(trigger) {
        if (!trigger || trigger.isConnected === false) {
            return;
        }
        var card = cardFor(trigger);
        if (!card) {
            return;
        }
        if (isClipTrigger(trigger)) {
            if (!isClipped(trigger) || nestedTriggerHovered(trigger)) {
                return;
            }
            // One card per table: move it from whichever cell had it.
            if (!card.classList.contains('hidden')) {
                if (openTrigger === trigger) {
                    return;
                }
                if (openTrigger) {
                    closeCard(openTrigger);
                }
            }
            card.textContent = clipText(trigger);
        } else if (!card.classList.contains('hidden')) {
            return;
        } else if (openTrigger && openTrigger !== trigger) {
            closeCard(openTrigger);
        }
        card.classList.remove('hidden');
        openTrigger = trigger;
        openCardEl = card;
        positionCard(card, trigger);
        if (typeof card.showPopover === 'function') {
            try {
                card.showPopover();
            } catch (e) {
                // Unsupported, or already in the top layer -- the `hidden` class is the real signal.
            }
        }
        if (window.keymap) {
            window.keymap.pushLayer(layerId(card), function () {
                closeCard(trigger);
            });
        }
    }

    function closeCard(trigger) {
        var card = (trigger === openTrigger && openCardEl) ? openCardEl : cardFor(trigger);
        if (!card || card.classList.contains('hidden')) {
            if (openTrigger === trigger) {
                if (openCardEl && window.keymap) {
                    window.keymap.popLayer(layerId(openCardEl));
                }
                openTrigger = null;
                openCardEl = null;
            }
            return;
        }
        // A shared clip card belongs to whichever cell opened it last.
        if (isClipTrigger(trigger) && openTrigger !== trigger) {
            return;
        }
        if (openTrigger === trigger) {
            openTrigger = null;
            openCardEl = null;
        }
        card.classList.add('hidden');
        if (typeof card.hidePopover === 'function') {
            try {
                card.hidePopover();
            } catch (e) {
                // Unsupported, or already closed.
            }
        }
        if (window.keymap) {
            window.keymap.popLayer(layerId(card));
        }
    }

    // `data-hover-card-opening` is on the trigger for exactly the open delay (oconeco-ui#486): the compact
    // job status's poll filter reads it instead of `:hover`, which touch browsers keep after a tap and which
    // survives Escape under a still mouse. Once the card is open the filter reads the card itself.
    function clearOpenTimer(trigger) {
        var timer = openTimers.get(trigger);
        if (timer) {
            window.clearTimeout(timer);
            openTimers.delete(trigger);
        }
        trigger.removeAttribute('data-hover-card-opening');
    }

    function clearCloseTimer(trigger) {
        var timer = closeTimers.get(trigger);
        if (timer) {
            window.clearTimeout(timer);
            closeTimers.delete(trigger);
        }
    }

    function scheduleOpen(trigger) {
        clearOpenTimer(trigger);
        trigger.setAttribute('data-hover-card-opening', '');
        openTimers.set(trigger, window.setTimeout(function () {
            openTimers.delete(trigger);
            openCard(trigger); // the card is now open (or refused): the filter reads the card, not the attribute
            trigger.removeAttribute('data-hover-card-opening');
        }, OPEN_DELAY_MS));
    }

    // Rule (issue #382): mouseleave always means the pointer is gone (clears pointer and focus, so the
    // card closes after the grace period even if the clicked trigger still has focus); focusout clears
    // only focus, so a press on the card's own text cannot close a card the pointer is still over.
    //
    // A short grace period, re-checked against the live "is the pointer or focus still over the
    // trigger or its card" flags rather than the event's own relatedTarget: self-review on PR
    // #1105 found the original version closed the card on the trigger's own mouseleave/focusout
    // unconditionally, so a mouse user moving onto the card itself, or a keyboard user tabbing
    // into its copy button, could never reach it. relatedTarget would normally distinguish
    // "left to the card" from "left entirely" in one step, but this repo's HtmlUnit-based
    // functional tests implement neither MouseEvent's nor FocusEvent's relatedTarget at all, so
    // this instead waits one tick and re-checks the flag that the trigger/card's own
    // mouseenter/focusin listeners set -- which also means a real Tab transition (focusout then
    // focusin, both synchronous) clears the flag before the grace timer ever runs.
    function scheduleClose(trigger, state) {
        clearCloseTimer(trigger);
        closeTimers.set(trigger, window.setTimeout(function () {
            closeTimers.delete(trigger);
            if (!state.pointer && !state.focus) {
                closeCard(trigger);
            }
        }, CLOSE_GRACE_MS));
    }

    function copyToClipboard(value) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(value).catch(function () { /* best effort */ });
            return;
        }
        if (typeof document.execCommand === 'function') {
            var textarea = document.createElement('textarea');
            textarea.value = value;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
            } catch (e) {
                // Best effort -- no clipboard access in this environment.
            }
            document.body.removeChild(textarea);
        }
    }

    function showCopiedFeedback(button) {
        if (button.dataset.copyLabel === undefined) {
            button.dataset.copyLabel = button.textContent;
        }
        button.textContent = 'Copied';
        button.setAttribute('data-copied', 'true');
        window.setTimeout(function () {
            button.textContent = button.dataset.copyLabel;
            button.removeAttribute('data-copied');
        }, COPIED_FEEDBACK_MS);
    }

    function handleDocumentClick(event) {
        var button = event.target.closest && event.target.closest('[data-hover-card-copy]');
        if (!button) {
            return;
        }
        event.preventDefault();
        var value = button.getAttribute('data-hover-card-copy');
        if (!value) {
            return;
        }
        copyToClipboard(value);
        showCopiedFeedback(button);
    }

    function bindTrigger(trigger) {
        if (trigger.dataset.hoverCardBound) {
            return;
        }
        trigger.dataset.hoverCardBound = 'true';
        var card = cardFor(trigger);
        var state = { pointer: false, focus: false };

        var onEnter = function (event) {
            state[event && event.type === 'focusin' ? 'focus' : 'pointer'] = true;
            clearCloseTimer(trigger);
        };
        var onTriggerMouseEnter = function (event) {
            onEnter(event);
            scheduleOpen(trigger);
        };
        var onLeave = function (event) {
            // The pointer leaving always means "away", whatever has focus (a clicked trigger keeps
            // focus): it clears both flags and cancels a pending open. Only focusout clears just focus.
            if (event && event.type === 'focusout') {
                state.focus = false;
            } else {
                state.pointer = false;
                state.focus = false;
            }
            if (!state.pointer && !state.focus) {
                clearOpenTimer(trigger);
            }
            scheduleClose(trigger, state);
        };

        trigger.addEventListener('mouseenter', onTriggerMouseEnter);
        trigger.addEventListener('mouseleave', onLeave);
        trigger.addEventListener('focusin', onEnter);
        trigger.addEventListener('focusout', onLeave);
        if (card && isClipTrigger(trigger)) {
            // The shared clip card is plain text with nothing to reach inside it, so it gets no
            // per-cell enter/leave listeners; only one toggle resync per card.
            if (!card.dataset.hoverCardClipBound) {
                card.dataset.hoverCardClipBound = 'true';
                card.addEventListener('toggle', function (event) {
                    if (event.newState === 'closed' && openTrigger && cardFor(openTrigger) === card) {
                        closeCard(openTrigger);
                    }
                });
            }
        } else if (card) {
            card.addEventListener('mouseenter', onEnter);
            card.addEventListener('mouseleave', onLeave);
            card.addEventListener('focusin', onEnter);
            card.addEventListener('focusout', onLeave);
            // A real browser's native outside-click or Escape light-dismiss closes the popover
            // without going through closeCard(), leaving the `hidden` class and the keymap
            // layer stack out of sync with it. The Popover API fires `toggle` on both ends of
            // that transition; closeCard() is idempotent (it no-ops once `hidden` is already
            // set), so routing this through it just resyncs our own state and is a no-op when
            // closeCard() itself was what triggered the native close in the first place.
            card.addEventListener('toggle', function (event) {
                if (event.newState === 'closed') {
                    closeCard(trigger);
                }
            });
        }
    }

    // A trigger carrying `data-hover-card-opening` with no open timer behind it is stale: htmx's history
    // snapshot copied the flag during the open delay, and nothing will ever clear it, so the compact job
    // status's polling would stay paused (oconeco-ui#486). Only this script sets the flag, and always with a timer.
    function bindOne(trigger) {
        if (trigger.hasAttribute('data-hover-card-opening') && !openTimers.has(trigger)) {
            trigger.removeAttribute('data-hover-card-opening');
        }
        bindTrigger(trigger);
    }

    function bindAll(root) {
        var scope = root || document;
        if (scope.matches && scope.matches('[data-hover-card-trigger]')) {
            bindOne(scope);
        }
        if (scope.querySelectorAll) {
            scope.querySelectorAll('[data-hover-card-trigger]').forEach(bindOne);
        }
    }

    if (!clickDelegationBound) {
        clickDelegationBound = true;
        document.addEventListener('click', handleDocumentClick);
        // htmx fires this right before removing an element from the DOM (e.g. an inline-edit
        // PATCH re-rendering its row). If that element is or contains the one trigger whose
        // card is currently open, close it properly first -- otherwise the card is torn out of
        // the DOM with its keymap layer still pushed, and a later Escape press calls a handler
        // whose trigger/card no longer exist instead of reaching whatever's really on top.
        document.addEventListener('htmx:beforeCleanupElement', function (event) {
            var el = (event.detail && event.detail.elt) || event.target;
            if (!el || !el.contains) return;
            if (openTrigger && (el.contains(openTrigger) || (openCardEl && el.contains(openCardEl)))) {
                clearOpenTimer(openTrigger);
                clearCloseTimer(openTrigger);
                closeCard(openTrigger);
            }
        });
    }

    // Same Back-restore gap as table-expand.js: htmx's history snapshot keeps the
    // data-hover-card-bound attribute but not the listeners, so clear it and rebind.
    // Skipped on a cache-miss restore (detail.cacheMiss): the fresh page was already bound by
    // htmx.onLoad, so rebinding would double-bind (see table-expand.js).
    document.addEventListener('htmx:historyRestore', function (event) {
        if (event.detail && event.detail.cacheMiss) return;
        // A snapshot taken while a card was open keeps it without `hidden`, though a restored page shows
        // nothing (no top layer): the poll filter would stay paused and openCard() would refuse it (#493).
        // The state we tracked belonged to the page that was left, so drop it with its keymap layer.
        if (openCardEl && window.keymap) {
            window.keymap.popLayer(layerId(openCardEl));
        }
        openTrigger = null;
        openCardEl = null;
        document.querySelectorAll('[data-hover-card-trigger]').forEach(function (trigger) {
            var card = cardFor(trigger);
            if (card) {
                card.classList.add('hidden');
                card.style.removeProperty('inset');
                card.style.removeProperty('margin');
                card.style.removeProperty('top');
                card.style.removeProperty('left');
            }
        });
        document.querySelectorAll('[data-hover-card-bound]').forEach(function (el) {
            delete el.dataset.hoverCardBound;
            el.removeAttribute('data-hover-card-opening'); // snapshot taken during the open delay: no timer behind it (#486)
        });
        bindAll(document);
    });

    if (window.htmx) {
        window.htmx.onLoad(function (el) { bindAll(el); });
    } else {
        document.addEventListener('DOMContentLoaded', function () { bindAll(document); });
    }

    if (window.keymap) {
        window.keymap.register({
            id: 'hover-card.open',
            scope: 'table',
            keys: ['i'],
            label: 'Show details or the full text of cut-off cells for the focused row',
            handler: function (event) {
                var active = document.activeElement;
                if (active && active.hasAttribute && active.hasAttribute('data-hover-card-trigger')) {
                    event.preventDefault();
                    openCard(active);
                    return;
                }
                // A focused row in a one-line table: show its first cut-off cell.
                var row = active && active.closest ? active.closest('tr') : null;
                if (!row) {
                    return;
                }
                var boxes = row.querySelectorAll('[data-hover-card-clip]');
                for (var i = 0; i < boxes.length; i++) {
                    if (isClipped(boxes[i])) {
                        event.preventDefault();
                        openCard(boxes[i]);
                        return;
                    }
                }
            }
        });
    }
})();
