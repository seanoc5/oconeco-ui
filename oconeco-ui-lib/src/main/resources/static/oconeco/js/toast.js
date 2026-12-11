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
 * History:
 *   window.toast.getHistory() - Returns array of recent notifications
 *   window.toast.showHistoryPanel() - Opens the history panel
 */
window.toast = (function() {
    'use strict';

    const MAX_HISTORY = 50;
    const DEFAULT_DURATION = 4000;
    const HISTORY_SESSION_KEY = 'cm.toast.history.v1';
    const history = loadHistory();

    // Toast type configurations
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
        const id = 'toast-' + Date.now();

        // Add to history
        const entry = {
            id: id,
            message: message,
            type: type,
            time: new Date()
        };
        history.unshift(entry);
        if (history.length > MAX_HISTORY) {
            history.pop();
        }
        saveHistory();

        // Create toast element
        const toast = document.createElement('div');
        toast.id = id;
        toast.className = 'pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg text-sm border toast-enter ' + config.textClass + ' ' + config.bgClass + ' ' + config.borderClass;
        const parts = [
            '<div class="flex-shrink-0">' + config.icon + '</div>',
            '<div class="flex-1 font-medium">' + escapeHtml(message) + '</div>'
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
     * Format time for display
     */
    function formatTime(date) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    /**
     * Show the history panel
     */
    function showHistoryPanel() {
        // Remove existing panel if any
        hideHistoryPanel();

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
        header.className = 'px-4 py-3 border-b border-line flex items-center justify-between bg-surface-2 rounded-t-lg';
        header.innerHTML = [
            '<h3 class="font-semibold text-ink flex items-center gap-2">',
            '  <svg class="w-5 h-5 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>',
            '  Notifications',
            '</h3>',
            '<button type="button" onclick="window.toast.hideHistoryPanel()" class="p-1 text-ink-muted hover:text-ink rounded hover:bg-band">',
            '  <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>',
            '</button>'
        ].join('');
        content.appendChild(header);

        // Body
        const body = document.createElement('div');
        body.className = 'flex-1 overflow-y-auto';

        if (history.length === 0) {
            body.innerHTML = '<div class="p-8 text-center text-ink-muted text-sm">No notifications yet</div>';
        } else {
            history.forEach(function(entry) {
                const config = TYPES[entry.type] || TYPES.info;
                const item = document.createElement('div');
                item.className = 'px-4 py-3 border-b border-hairline hover:bg-surface-2 flex items-start gap-3';
                item.innerHTML = [
                    '<div class="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ' + config.textClass + ' ' + config.bgClass + '">',
                    config.icon.replace('w-5 h-5', 'w-4 h-4'),
                    '</div>',
                    '<div class="flex-1 min-w-0">',
                    '  <p class="text-sm text-ink">' + escapeHtml(entry.message) + '</p>',
                    '  <p class="text-xs text-ink-muted mt-0.5">' + formatTime(entry.time) + '</p>',
                    '</div>'
                ].join('');
                body.appendChild(item);
            });
        }
        content.appendChild(body);

        panel.appendChild(content);
        document.body.appendChild(panel);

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

    function loadHistory() {
        try {
            const raw = sessionStorage.getItem(HISTORY_SESSION_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            return parsed.slice(0, MAX_HISTORY).map(function(entry) {
                return {
                    id: entry.id,
                    message: entry.message,
                    type: entry.type,
                    time: new Date(entry.time || entry.ts || Date.now())
                };
            });
        } catch (e) {
            return [];
        }
    }

    function saveHistory() {
        try {
            sessionStorage.setItem(HISTORY_SESSION_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
        } catch (e) {
            // Ignore storage failures (private mode/quota).
        }
    }

    // Public API
    return {
        show: show,
        success: function(message, duration) { return show(message, 'success', duration); },
        error: function(message, duration) { return show(message, 'error', duration); },
        warning: function(message, duration) { return show(message, 'warning', duration); },
        info: function(message, duration) { return show(message, 'info', duration); },
        dismiss: dismiss,
        getHistory: function() { return history.slice(); },
        showHistoryPanel: showHistoryPanel,
        hideHistoryPanel: hideHistoryPanel
    };
})();
