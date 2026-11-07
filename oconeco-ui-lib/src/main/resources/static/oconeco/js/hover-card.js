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
    var openTimers = new WeakMap(); // trigger -> pending open setTimeout id
    var closeTimers = new WeakMap(); // trigger -> pending close setTimeout id
    var clickDelegationBound = false;

    function cardFor(trigger) {
        var targetId = trigger.getAttribute('data-hover-card-trigger');
        return targetId ? document.getElementById(targetId) : null;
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

    // Tracks the one trigger whose card is currently open, so an htmx swap that removes it (an
    // inline-edit PATCH re-rendering its row) can be caught and closed properly -- see the
    // `htmx:beforeCleanupElement` listener below. At most one card is ever open at a time.
    var openTrigger = null;

    function openCard(trigger) {
        var card = cardFor(trigger);
        if (!card || !card.classList.contains('hidden')) {
            return;
        }
        card.classList.remove('hidden');
        openTrigger = trigger;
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
        var card = cardFor(trigger);
        if (!card || card.classList.contains('hidden')) {
            return;
        }
        if (openTrigger === trigger) {
            openTrigger = null;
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

    function clearOpenTimer(trigger) {
        var timer = openTimers.get(trigger);
        if (timer) {
            window.clearTimeout(timer);
            openTimers.delete(trigger);
        }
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
        openTimers.set(trigger, window.setTimeout(function () {
            openTimers.delete(trigger);
            openCard(trigger);
        }, OPEN_DELAY_MS));
    }

    // A short grace period, re-checked against the live "is the pointer or focus still over the
    // trigger or its card" flag rather than the event's own relatedTarget: self-review on PR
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
            if (!state.over) {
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
        var state = { over: false };

        var onEnter = function () {
            state.over = true;
            clearCloseTimer(trigger);
        };
        var onTriggerMouseEnter = function () {
            onEnter();
            scheduleOpen(trigger);
        };
        var onLeave = function () {
            state.over = false;
            clearOpenTimer(trigger);
            scheduleClose(trigger, state);
        };

        trigger.addEventListener('mouseenter', onTriggerMouseEnter);
        trigger.addEventListener('mouseleave', onLeave);
        trigger.addEventListener('focusin', onEnter);
        trigger.addEventListener('focusout', onLeave);
        if (card) {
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

    function bindAll(root) {
        var scope = root || document;
        if (scope.matches && scope.matches('[data-hover-card-trigger]')) {
            bindTrigger(scope);
        }
        if (scope.querySelectorAll) {
            scope.querySelectorAll('[data-hover-card-trigger]').forEach(bindTrigger);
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
            if (openTrigger && event.target.contains && event.target.contains(openTrigger)) {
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
        document.querySelectorAll('[data-hover-card-bound]').forEach(function (el) {
            delete el.dataset.hoverCardBound;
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
            label: 'Show id, uuid and created/updated for the focused row',
            handler: function (event) {
                var trigger = document.activeElement;
                if (!trigger || !trigger.hasAttribute || !trigger.hasAttribute('data-hover-card-trigger')) {
                    return;
                }
                event.preventDefault();
                openCard(trigger);
            }
        });
    }
})();
