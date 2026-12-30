/**
 * Global Toast Notification System
 *
 * Usage:
 *   window.toast.success('Operation completed');
 *   window.toast.error('Something went wrong');
 *   window.toast.warning('Please check your input');
 *   window.toast.info('New updates available');
 *
 * Options:
 *   - duration: Auto-dismiss time in ms (default 4000, 0 = no auto-dismiss)
 *
 * Undo action (issue #1234, UI policy "deletes and bulk actions show a toast ... with Undo"):
 *   window.toast.show(message, type, duration, {label: 'Undo', onClick: fn})
 * renders an extra button next to the dismiss icon; `onClick` fires on click, then the toast
 * dismisses itself. `static/oconeco/js/undo-toast.js` is the one caller of this today.
 *
 * History (persisted in localStorage for 24h by default):
 *   window.toast.retentionMs         - Active TTL in ms (set to override; or set
 *                                      data-toast-retention-hours on #toast-history-btn)
 *   window.toast.getHistory()        - Returns array of retained notifications
 *   window.toast.getUnreadCount()    - Count of retained items newer than lastSeenAt
 *   window.toast.markAllSeen()       - Marks current notifications seen & updates badge
 *   window.toast.clearHistory()      - Clears history, marks seen, updates badge & open panel
 *   window.toast.removeHistoryItem(id) - Dismisses one item from history
 *   window.toast.showHistoryPanel()  - Opens the history panel & marks all seen
 *   window.toast.hideHistoryPanel()  - Closes the history panel
 */
window.toast = (function() {
    'use strict';
    // Load-once guard (oconeco-ui#335): keep the existing instance and its listeners on a re-run.
    if (window.__ocToastLoaded && window.toast) return window.toast;
    window.__ocToastLoaded = true;

    const MAX_HISTORY = 50;
    const DEFAULT_DURATION = 4000;
    const DEFAULT_RETENTION_MS = 24 * 60 * 60 * 1000;
    const HISTORY_STORAGE_KEY = 'cm.toast.history.v1';
    const LAST_SEEN_STORAGE_KEY = 'cm.toast.lastSeenAt.v1';
    const EMPTY_HISTORY_TEXT = 'No notifications in the last 24 hours.';

    // BEGIN toast-helpers (pure: tests/js/toast.test.js runs this block alone; keep it free of DOM and page globals)
    function resolveRetentionMs(customMs, attrHours, defaultMs) {
        if (typeof customMs === 'number' && isFinite(customMs) && customMs > 0) {
            return customMs;
        }
        if (attrHours !== null && attrHours !== undefined && String(attrHours).trim() !== '') {
            const parsed = Number(attrHours);
            if (isFinite(parsed) && parsed > 0) {
                return parsed * 60 * 60 * 1000;
            }
        }
        return defaultMs;
    }

    function normalizeEntry(raw, fallbackNow) {
        if (!raw || typeof raw !== 'object') return null;
        let ts = typeof raw.ts === 'number' && isFinite(raw.ts) ? raw.ts : NaN;
        if (!isFinite(ts) && raw.time !== undefined && raw.time !== null) {
            const parsed = raw.time instanceof Date ? raw.time.getTime() : Date.parse(raw.time);
            if (isFinite(parsed)) ts = parsed;
        }
        if (!isFinite(ts)) ts = fallbackNow;
        return {
            id: String(raw.id || ('toast-' + ts)),
            message: String(raw.message == null ? '' : raw.message),
            type: String(raw.type || 'info'),
            ts: ts,
            time: new Date(ts)
        };
    }

    function pruneEntries(entries, now, retentionMs, maxHistory) {
        const cutoff = now - retentionMs;
        const kept = [];
        for (let i = 0; i < entries.length && kept.length < maxHistory; i++) {
            const entry = entries[i];
            if (entry && typeof entry.ts === 'number' && entry.ts >= cutoff) {
                kept.push(entry);
            }
        }
        return kept;
    }

    function countUnreadEntries(entries, lastSeenAt) {
        const seen = typeof lastSeenAt === 'number' && isFinite(lastSeenAt) ? lastSeenAt : 0;
        let count = 0;
        for (let i = 0; i < entries.length; i++) {
            if (entries[i] && entries[i].ts > seen) {
                count++;
            }
        }
        return count;
    }

    function formatRelative(ts, now) {
        const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
        if (diffSec < 60) return 'Just now';
        const diffMin = Math.floor(diffSec / 60);
        if (diffMin < 60) return diffMin + 'm ago';
        const diffHr = Math.floor(diffMin / 60);
        if (diffHr < 24) return diffHr + 'h ago';
        const diffDay = Math.floor(diffHr / 24);
        return diffDay + 'd ago';
    }
    // END toast-helpers

    let customRetentionMs = null;
    let idSeq = 0;
    let history = loadHistory();
    let lastSeenAt = loadLastSeenAt();

    // Toast type configurations (theme tokens only)
    const TYPES = {
        success: {
            icon: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>',
            bgClass: 'bg-ok',
            textClass: 'text-surface',
            borderClass: 'border-ok'
        },
        error: {
            icon: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>',
            bgClass: 'bg-bad',
            textClass: 'text-surface',
            borderClass: 'border-bad'
        },
        warning: {
            icon: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>',
            bgClass: 'bg-warn',
            textClass: 'text-surface',
            borderClass: 'border-warn'
        },
        info: {
            icon: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
            bgClass: 'bg-accent',
            textClass: 'text-accent-ink',
            borderClass: 'border-accent'
        }
    };

    function storageGet(store, key) {
        try {
            return store ? store.getItem(key) : null;
        } catch (e) {
            return null;
        }
    }

    function storageSet(store, key, value) {
        try {
            if (store) store.setItem(key, value);
        } catch (e) {
            // Ignore storage failures (private mode / quota).
        }
    }

    function storageRemove(store, key) {
        try {
            if (store) store.removeItem(key);
        } catch (e) {
            // Ignore storage failures.
        }
    }

    function getLocalStorage() {
        try {
            return typeof window !== 'undefined' ? window.localStorage : null;
        } catch (e) {
            return null;
        }
    }

    function getSessionStorage() {
        try {
            return typeof window !== 'undefined' ? window.sessionStorage : null;
        } catch (e) {
            return null;
        }
    }

    function getHistoryButton() {
        return typeof document !== 'undefined' ? document.getElementById('toast-history-btn') : null;
    }

    function getRetentionMs() {
        const btn = getHistoryButton();
        const attrHours = btn ? btn.getAttribute('data-toast-retention-hours') : null;
        return resolveRetentionMs(customRetentionMs, attrHours, DEFAULT_RETENTION_MS);
    }

    function loadLastSeenAt() {
        const raw = storageGet(getLocalStorage(), LAST_SEEN_STORAGE_KEY);
        if (!raw) return 0;
        const parsed = Number(raw);
        return isFinite(parsed) && parsed > 0 ? parsed : 0;
    }

    function saveLastSeenAt() {
        storageSet(getLocalStorage(), LAST_SEEN_STORAGE_KEY, String(lastSeenAt));
    }

    function loadHistory() {
        const now = Date.now();
        const ls = getLocalStorage();
        let raw = storageGet(ls, HISTORY_STORAGE_KEY);
        let migratedFromSession = false;
        if (!raw) {
            const ss = getSessionStorage();
            const legacy = storageGet(ss, HISTORY_STORAGE_KEY);
            if (legacy) {
                raw = legacy;
                migratedFromSession = true;
                storageRemove(ss, HISTORY_STORAGE_KEY);
            }
        }
        if (!raw) return [];
        try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            const normalized = [];
            for (let i = 0; i < parsed.length; i++) {
                const entry = normalizeEntry(parsed[i], now);
                if (entry) normalized.push(entry);
            }
            const pruned = pruneEntries(normalized, now, getRetentionMs(), MAX_HISTORY);
            if (migratedFromSession || pruned.length !== parsed.length) {
                storageSet(ls, HISTORY_STORAGE_KEY, serializeHistory(pruned));
            }
            return pruned;
        } catch (e) {
            return [];
        }
    }

    function serializeHistory(list) {
        return JSON.stringify(list.slice(0, MAX_HISTORY).map(function(entry) {
            return {
                id: entry.id,
                message: entry.message,
                type: entry.type,
                ts: entry.ts
            };
        }));
    }

    function saveHistory() {
        storageSet(getLocalStorage(), HISTORY_STORAGE_KEY, serializeHistory(history));
    }

    function pruneHistory(now) {
        const tsNow = typeof now === 'number' ? now : Date.now();
        const pruned = pruneEntries(history, tsNow, getRetentionMs(), MAX_HISTORY);
        if (pruned.length !== history.length) {
            history = pruned;
            saveHistory();
        }
        return history;
    }

    function getUnreadCount() {
        pruneHistory();
        return countUnreadEntries(history, lastSeenAt);
    }

    function markAllSeen(now) {
        const tsNow = typeof now === 'number' ? now : Date.now();
        const newestTs = history.length > 0 ? history[0].ts : 0;
        lastSeenAt = Math.max(tsNow, newestTs);
        saveLastSeenAt();
        updateUnreadBadge();
    }

    function updateUnreadBadge() {
        const btn = getHistoryButton();
        if (!btn) return;
        const count = getUnreadCount();
        btn.dataset.toastUnreadCount = String(count);

        let badge = btn.querySelector('[data-toast-unread-badge]');
        if (!badge) {
            badge = document.createElement('span');
            badge.setAttribute('data-toast-unread-badge', '');
            badge.className = 'ml-1 inline-flex items-center justify-center min-w-[1.125rem] h-[1.125rem] px-1 rounded-full text-[10px] font-semibold leading-none bg-accent text-accent-ink';
            badge.hidden = true;
            btn.appendChild(badge);
        }

        if (count > 0) {
            badge.textContent = count > 99 ? '99+' : String(count);
            badge.hidden = false;
            badge.setAttribute('aria-label', count + ' unread ' + (count === 1 ? 'notification' : 'notifications'));
        } else {
            badge.textContent = '';
            badge.hidden = true;
            badge.removeAttribute('aria-label');
        }
    }

    /**
     * Get or create the toast container
     */
    function getContainer() {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            container.className = 'fixed bottom-4 right-4 z-50 flex flex-col-reverse gap-2 max-w-sm pointer-events-none';
            document.body.appendChild(container);
        }
        return container;
    }

    /**
     * Show a toast notification. [action], if given ({label, onClick}), renders an extra button
     * between the message and the dismiss icon; clicking it calls onClick, then dismisses.
     */
    function show(message, type, duration, action) {
        type = type || 'info';
        duration = duration !== undefined ? duration : DEFAULT_DURATION;

        const config = TYPES[type] || TYPES.info;
        const container = getContainer();
        const now = Date.now();
        const id = 'toast-' + now + '-' + (++idSeq);

        // Prune expired items, record new entry, cap & persist
        pruneHistory(now);
        const entry = {
            id: id,
            message: String(message == null ? '' : message),
            type: type,
            ts: now,
            time: new Date(now)
        };
        history.unshift(entry);
        if (history.length > MAX_HISTORY) {
            history.length = MAX_HISTORY;
        }
        saveHistory();

        // If the history panel is currently open, refresh it & keep it seen; otherwise update unread badge
        const openPanel = document.getElementById('toast-history-panel');
        if (openPanel) {
            markAllSeen(now);
            renderHistoryPanelContents(openPanel);
        } else {
            updateUnreadBadge();
        }

        // Create toast element
        const toast = document.createElement('div');
        toast.id = id;
        toast.className = 'pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg text-sm border toast-enter ' + config.textClass + ' ' + config.bgClass + ' ' + config.borderClass;
        const parts = [
            '<div class="flex-shrink-0">' + config.icon + '</div>',
            '<div class="flex-1 font-medium">' + escapeHtml(entry.message) + '</div>'
        ];
        const hasAction = action && action.label && typeof action.onClick === 'function';
        if (hasAction) {
            parts.push('<button type="button" class="flex-shrink-0 font-semibold underline hover:no-underline" data-toast-action>' + escapeHtml(action.label) + '</button>');
        }
        parts.push(
            '<button type="button" class="flex-shrink-0 p-1 rounded hover:bg-surface/20 transition-colors" onclick="window.toast.dismiss(\'' + id + '\')">',
            '  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>',
            '</button>'
        );
        toast.innerHTML = parts.join('');

        container.appendChild(toast);

        if (hasAction) {
            const actionButton = toast.querySelector('[data-toast-action]');
            if (actionButton) {
                actionButton.addEventListener('click', function() {
                    action.onClick();
                    dismiss(id);
                });
            }
        }

        // Auto-dismiss
        if (duration > 0) {
            setTimeout(function() {
                dismiss(id);
            }, duration);
        }

        return id;
    }

    /**
     * Dismiss a toast by ID
     */
    function dismiss(id) {
        const toast = document.getElementById(id);
        if (!toast) return;

        toast.classList.remove('toast-enter');
        toast.classList.add('toast-exit');

        setTimeout(function() {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }

    /**
     * Escape HTML for safe display
     */
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Format time for display (relative + HH:mm)
     */
    function formatTime(date, now) {
        const ts = date instanceof Date ? date.getTime() : Number(date);
        const rel = formatRelative(ts, typeof now === 'number' ? now : Date.now());
        const clock = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return rel + ' · ' + clock;
    }

    function clearHistory() {
        history = [];
        saveHistory();
        markAllSeen();
        const panel = document.getElementById('toast-history-panel');
        if (panel) {
            renderHistoryPanelContents(panel);
        }
    }

    function removeHistoryItem(id) {
        const next = history.filter(function(entry) { return entry.id !== id; });
        if (next.length === history.length) return;
        history = next;
        saveHistory();
        updateUnreadBadge();
        const panel = document.getElementById('toast-history-panel');
        if (panel) {
            renderHistoryPanelContents(panel);
        }
    }

    function renderHistoryPanelContents(panel) {
        const body = panel.querySelector('[data-toast-history-body]');
        const clearBtn = panel.querySelector('[data-toast-clear]');
        if (!body) return;

        const now = Date.now();
        pruneHistory(now);

        if (clearBtn) {
            clearBtn.disabled = history.length === 0;
        }

        body.innerHTML = '';
        if (history.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'p-8 text-center text-ink-muted text-sm';
            empty.setAttribute('data-toast-empty', '');
            empty.textContent = EMPTY_HISTORY_TEXT;
            body.appendChild(empty);
            return;
        }

        history.forEach(function(entry) {
            const config = TYPES[entry.type] || TYPES.info;
            const item = document.createElement('div');
            item.className = 'px-4 py-3 border-b border-hairline hover:bg-surface-2 flex items-start gap-3';
            item.setAttribute('data-toast-history-item', entry.id);

            const fullTime = new Date(entry.ts).toLocaleString();
            item.innerHTML = [
                '<div class="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ' + config.textClass + ' ' + config.bgClass + '">',
                config.icon.replace('w-5 h-5', 'w-4 h-4'),
                '</div>',
                '<div class="flex-1 min-w-0">',
                '  <p class="text-sm text-ink break-words">' + escapeHtml(entry.message) + '</p>',
                '  <p class="text-xs text-ink-muted mt-0.5" title="' + escapeHtml(fullTime) + '">' + escapeHtml(formatTime(entry.time, now)) + '</p>',
                '</div>',
                '<button type="button" data-toast-remove aria-label="Dismiss notification" class="flex-shrink-0 p-1 text-ink-muted hover:text-ink rounded hover:bg-band">',
                '  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>',
                '</button>'
            ].join('');

            const removeBtn = item.querySelector('[data-toast-remove]');
            if (removeBtn) {
                removeBtn.addEventListener('click', function() {
                    removeHistoryItem(entry.id);
                });
            }
            body.appendChild(item);
        });
    }

    /**
     * Show the history panel
     */
    function showHistoryPanel() {
        // Remove existing panel if any
        hideHistoryPanel();

        const now = Date.now();
        pruneHistory(now);
        markAllSeen(now);

        const panel = document.createElement('div');
        panel.id = 'toast-history-panel';
        panel.className = 'fixed inset-0 z-50 flex items-end justify-start p-4';
        panel.onclick = function(e) {
            if (e.target === panel) hideHistoryPanel();
        };

        const content = document.createElement('div');
        content.className = 'bg-surface rounded-lg shadow-2xl border border-line w-80 max-h-96 flex flex-col animate-slide-up';

        // Header
        const header = document.createElement('div');
        header.className = 'px-4 py-3 border-b border-line flex items-center justify-between gap-2 bg-surface-2 rounded-t-lg';
        header.innerHTML = [
            '<h3 class="font-semibold text-ink flex items-center gap-2">',
            '  <svg class="w-5 h-5 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>',
            '  Notifications',
            '</h3>',
            '<div class="flex items-center gap-1">',
            '  <button type="button" data-toast-clear class="px-2 py-1 text-xs font-medium text-ink-muted hover:text-ink rounded hover:bg-band disabled:opacity-40 disabled:cursor-not-allowed">Clear</button>',
            '  <button type="button" data-toast-close aria-label="Close notifications" class="p-1 text-ink-muted hover:text-ink rounded hover:bg-band">',
            '    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>',
            '  </button>',
            '</div>'
        ].join('');
        const clearBtn = header.querySelector('[data-toast-clear]');
        if (clearBtn) {
            clearBtn.addEventListener('click', clearHistory);
        }
        const closeBtn = header.querySelector('[data-toast-close]');
        if (closeBtn) {
            closeBtn.addEventListener('click', hideHistoryPanel);
        }
        content.appendChild(header);

        // Body
        const body = document.createElement('div');
        body.className = 'flex-1 overflow-y-auto';
        body.setAttribute('data-toast-history-body', '');
        content.appendChild(body);

        panel.appendChild(content);
        document.body.appendChild(panel);
        renderHistoryPanelContents(panel);

        // Escape closes via the shared keymap.js layer stack (issue #1067).
        window.keymap?.pushLayer('toast-history-panel', hideHistoryPanel);
    }

    /**
     * Hide the history panel
     */
    function hideHistoryPanel() {
        const panel = document.getElementById('toast-history-panel');
        if (panel) {
            panel.remove();
        }
        window.keymap?.popLayer('toast-history-panel');
    }

    function syncFromDom() {
        pruneHistory();
        updateUnreadBadge();
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', syncFromDom);
        } else {
            syncFromDom();
        }
        document.addEventListener('htmx:afterSettle', updateUnreadBadge);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('storage', function(event) {
            if (event.key === HISTORY_STORAGE_KEY || event.key === LAST_SEEN_STORAGE_KEY) {
                history = loadHistory();
                lastSeenAt = loadLastSeenAt();
                updateUnreadBadge();
                const panel = document.getElementById('toast-history-panel');
                if (panel) {
                    renderHistoryPanelContents(panel);
                }
            }
        });
    }

    // Public API
    const api = {
        show: show,
        success: function(message, duration) { return show(message, 'success', duration); },
        error: function(message, duration) { return show(message, 'error', duration); },
        warning: function(message, duration) { return show(message, 'warning', duration); },
        info: function(message, duration) { return show(message, 'info', duration); },
        dismiss: dismiss,
        getHistory: function() {
            pruneHistory();
            return history.slice();
        },
        getUnreadCount: getUnreadCount,
        markAllSeen: markAllSeen,
        clearHistory: clearHistory,
        removeHistoryItem: removeHistoryItem,
        updateUnreadBadge: updateUnreadBadge,
        showHistoryPanel: showHistoryPanel,
        hideHistoryPanel: hideHistoryPanel
    };

    Object.defineProperty(api, 'retentionMs', {
        enumerable: true,
        get: function() {
            return getRetentionMs();
        },
        set: function(value) {
            customRetentionMs = (typeof value === 'number' && isFinite(value) && value > 0) ? value : null;
            pruneHistory();
            updateUnreadBadge();
            const panel = document.getElementById('toast-history-panel');
            if (panel) {
                renderHistoryPanelContents(panel);
            }
        }
    });

    return api;
})();
