/**
 * Issue #1208: bridges the shared job card's one-shot `HX-Trigger: job-finished` response header
 * (set by JobStatusView.toastTriggerHeader for a terminal job the current viewer started) to the
 * existing window.toast API. Global like vote-feedback.js/toast.js, since any page with a live
 * job card (corpus detail, /admin/jobs) can receive this event.
 */
(function() {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocJobToastLoaded) return;
    window.__ocJobToastLoaded = true;

    document.body.addEventListener('job-finished', function(event) {
        if (!window.toast) return;
        const detail = event.detail || {};
        const variant = window.toast[detail.variant] ? detail.variant : 'info';
        window.toast[variant](detail.message || 'A job finished');
    });
})();
