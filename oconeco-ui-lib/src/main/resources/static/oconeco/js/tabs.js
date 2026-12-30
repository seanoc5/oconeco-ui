/**
 * tabs.js -- shared client behaviour for `oconeco/tabs` (issue #314, UI-GEN-13, oconeco-ui#334).
 *
 * Responsibilities:
 *   1. Widget-scoped roving-tabindex keyboard navigation on `[role="tablist"][data-oconeco-tabs]`:
 *      ArrowLeft / ArrowRight (wrapping) and Home / End move roving focus (`tabindex="0"` on one tab,
 *      `"-1"` on siblings), skipping `hidden` and `disabled` / `aria-disabled="true"` tabs.
 *      Client-switched button tabs activate immediately on arrow keys; HTMX (`hx-get`) button tabs
 *      (and any legacy `<a role="tab" href>` inside a tablist) move focus on arrow keys and activate
 *      on Enter / Space so arrowing past a tab never fires intermediate HTTP requests or unloads the
 *      page. Full-page link strips render as `<nav data-oconeco-tabs>` with plain `<a>` links and
 *      `aria-current="page"` (no `role="tab"`, `aria-selected`, or roving `tabindex`) and keep
 *      native Tab / Enter link navigation.
 *   2. Shareable URL query parameter (`data-tab-param`, default `tab`):
 *      On load (and Back/Forward `popstate` / `htmx:historyRestore`), the URL query param always
 *      overrides the server-rendered saved preference for that page view without overwriting the
 *      viewer's saved server preference (policy P7). For `[role="tablist"][data-oconeco-tabs]` this
 *      activates the matching tab; for `nav[data-oconeco-tabs]` it moves `aria-current="page"` and
 *      the active/inactive fill and badge classes to the matching link (without adding tab roles or
 *      persisting, and leaving the strip untouched when the URL has no matching key).
 *   3. Tab activation, nav highlight, & server-side persistence:
 *      Clicking (or keyboard-selecting) a button tab updates `aria-selected`, swaps the `UI-GEN-13`
 *      active fill (`bg-accent text-accent-ink font-semibold`) and full-ink inactive classes
 *      (`text-ink`), reveals the controlled `[role="tabpanel"]` (and dispatches `oconeco:tab-show`
 *      on it for lazy HTMX content), updates `?tab=<key>` via `history.replaceState`, and persists
 *      the choice to `data-tab-save-url` (form POST) or `oconeco-panel-prefs-url` (JSON PUT when
 *      `data-tab-save-panel-id` is set). Clicking a link in `nav[data-oconeco-tabs]` persists the
 *      choice and dispatches `oconeco:tab-change` without hijacking native navigation (preserving
 *      Ctrl/Cmd/Shift/middle-click). `OconecoTabs.activate(stripOrId, key, options)` activates a
 *      button tab or moves the highlight (`aria-current="page"` + active classes) on a nav strip
 *      without navigating. Never uses `localStorage`.
 */
(function () {
    'use strict';

    if (window.__oconecoTabsLoaded) return;
    window.__oconecoTabsLoaded = true;

    var ACTIVE_CLASSES = ['bg-accent', 'text-accent-ink', 'font-semibold'];
    var INACTIVE_CLASSES = ['text-ink', 'hover:bg-surface', 'hover:bg-band'];
    var STRIP_SELECTOR = '[role="tablist"][data-oconeco-tabs], nav[data-oconeco-tabs]';

    function isNavStrip(strip) {
        return !!(strip && (strip.tagName || '').toUpperCase() === 'NAV'
            && strip.hasAttribute('data-oconeco-tabs')
            && strip.getAttribute('role') !== 'tablist');
    }

    function directChildMatch(parent, selector, filterFn) {
        if (!parent || !parent.children) return null;
        for (var i = 0; i < parent.children.length; i++) {
            var child = parent.children[i];
            if (child.matches && child.matches(selector) && (!filterFn || filterFn(child))) {
                return child;
            }
        }
        return null;
    }

    // Mixed strips render <div id="${id}" role="tablist"> and <nav id="${id}-nav"> as direct
    // siblings inside <div id="${id}-bar"> (carrying data-tabs-group="${id}" when rendered by
    // oconeco/tabs.html). Pair only direct siblings matching either data-tabs-group or the
    // id / ${id}-nav convention so separate strips on one page never affect each other.
    function siblingNav(strip) {
        if (!strip || isNavStrip(strip) || !strip.parentElement) return null;
        var group = strip.getAttribute('data-tabs-group');
        if (group) {
            return directChildMatch(strip.parentElement, 'nav[data-oconeco-tabs]', function (el) {
                return el !== strip && isNavStrip(el) && el.getAttribute('data-tabs-group') === group;
            });
        }
        if (strip.id) {
            var expectedId = strip.id + '-nav';
            return directChildMatch(strip.parentElement, 'nav[data-oconeco-tabs]', function (el) {
                return el !== strip && isNavStrip(el) && el.id === expectedId;
            });
        }
        return null;
    }

    function siblingTablist(nav) {
        if (!nav || !isNavStrip(nav) || !nav.parentElement) return null;
        var group = nav.getAttribute('data-tabs-group');
        if (group) {
            return directChildMatch(nav.parentElement, '[role="tablist"][data-oconeco-tabs]', function (el) {
                return el !== nav && !isNavStrip(el) && el.getAttribute('data-tabs-group') === group;
            });
        }
        if (nav.id && nav.id.length > 4 && nav.id.slice(-4) === '-nav') {
            var expectedId = nav.id.slice(0, -4);
            return directChildMatch(nav.parentElement, '[role="tablist"][data-oconeco-tabs]', function (el) {
                return el !== nav && !isNavStrip(el) && el.id === expectedId;
            });
        }
        return null;
    }

    function ownTabs(strip) {
        if (!strip || !strip.querySelectorAll) return [];
        return Array.prototype.slice.call(strip.querySelectorAll('[role="tab"]')).filter(function (tab) {
            return tab.closest('[role="tablist"]') === strip;
        });
    }

    function ownNavLinks(nav) {
        if (!nav || !nav.querySelectorAll) return [];
        return Array.prototype.slice.call(nav.querySelectorAll('a[data-tab-key]')).filter(function (link) {
            return link.closest('nav[data-oconeco-tabs]') === nav;
        });
    }

    function isDisabled(tab) {
        return !!tab.disabled || tab.getAttribute('aria-disabled') === 'true';
    }

    function isHidden(tab) {
        return !!tab.hidden || tab.hasAttribute('hidden') || tab.classList.contains('hidden');
    }

    function selectableTabs(strip) {
        return ownTabs(strip).filter(function (tab) {
            return !isDisabled(tab) && !isHidden(tab);
        });
    }

    function selectableNavLinks(nav) {
        return ownNavLinks(nav).filter(function (link) {
            return !isDisabled(link) && !isHidden(link);
        });
    }

    function isHtmxTab(tab) {
        return tab.hasAttribute('hx-get');
    }

    function isLinkTab(tab) {
        return (tab.tagName || '').toUpperCase() === 'A' && tab.hasAttribute('href') && !isHtmxTab(tab);
    }

    function tabKey(tab) {
        return tab ? (tab.getAttribute('data-tab-key') || '') : '';
    }

    function findTabByKey(strip, key) {
        if (!key) return null;
        var list = selectableTabs(strip);
        for (var i = 0; i < list.length; i++) {
            if (tabKey(list[i]) === key) return list[i];
        }
        return null;
    }

    function findNavLinkByKey(nav, key) {
        if (!key) return null;
        var list = selectableNavLinks(nav);
        for (var i = 0; i < list.length; i++) {
            if (tabKey(list[i]) === key) return list[i];
        }
        return null;
    }

    function currentNavLink(nav) {
        var list = selectableNavLinks(nav);
        for (var i = 0; i < list.length; i++) {
            if (list[i].getAttribute('aria-current') === 'page') return list[i];
        }
        return null;
    }

    function selectedTab(strip) {
        var list = selectableTabs(strip);
        for (var i = 0; i < list.length; i++) {
            if (list[i].getAttribute('aria-selected') === 'true') return list[i];
        }
        return null;
    }

    function rovingOwnerTab(strip) {
        var sel = selectedTab(strip);
        if (sel) return sel;
        var tabs = selectableTabs(strip);
        for (var i = 0; i < tabs.length; i++) {
            if (tabs[i].getAttribute('tabindex') === '0') return tabs[i];
        }
        return tabs[0] || null;
    }

    function syncRovingTabindex(strip, focusOwner) {
        var owner = focusOwner;
        if (!owner || isDisabled(owner) || isHidden(owner)) {
            owner = rovingOwnerTab(strip);
        }
        ownTabs(strip).forEach(function (tab) {
            tab.setAttribute('tabindex', tab === owner ? '0' : '-1');
        });
    }

    function syncTabClasses(strip, activeTab) {
        var variant = strip.getAttribute('data-tabs-variant') || 'bar';
        var inactiveHover = variant === 'segmented' ? 'hover:bg-band' : 'hover:bg-surface';

        ownTabs(strip).forEach(function (tab) {
            if (isDisabled(tab)) {
                tab.setAttribute('aria-selected', 'false');
                ACTIVE_CLASSES.forEach(function (c) { tab.classList.remove(c); });
                return;
            }
            var selected = tab === activeTab;
            tab.setAttribute('aria-selected', selected ? 'true' : 'false');
            if (selected) {
                INACTIVE_CLASSES.forEach(function (c) { tab.classList.remove(c); });
                ACTIVE_CLASSES.forEach(function (c) { tab.classList.add(c); });
            } else {
                ACTIVE_CLASSES.forEach(function (c) { tab.classList.remove(c); });
                tab.classList.remove('hover:bg-surface', 'hover:bg-band');
                tab.classList.add('text-ink', inactiveHover);
            }
            tab.querySelectorAll('[data-tab-badge]').forEach(function (badge) {
                badge.classList.toggle('text-accent-ink', selected);
                badge.classList.toggle('text-ink-muted', !selected);
            });
        });
    }

    function syncNavClasses(nav, activeLink) {
        var variant = nav.getAttribute('data-tabs-variant') || 'bar';
        var inactiveHover = variant === 'segmented' ? 'hover:bg-band' : 'hover:bg-surface';

        ownNavLinks(nav).forEach(function (link) {
            if (isDisabled(link)) {
                link.removeAttribute('aria-current');
                ACTIVE_CLASSES.forEach(function (c) { link.classList.remove(c); });
                return;
            }
            var current = link === activeLink;
            if (current) {
                link.setAttribute('aria-current', 'page');
                INACTIVE_CLASSES.forEach(function (c) { link.classList.remove(c); });
                ACTIVE_CLASSES.forEach(function (c) { link.classList.add(c); });
            } else {
                link.removeAttribute('aria-current');
                ACTIVE_CLASSES.forEach(function (c) { link.classList.remove(c); });
                link.classList.remove('hover:bg-surface', 'hover:bg-band');
                link.classList.add('text-ink', inactiveHover);
            }
            link.querySelectorAll('[data-tab-badge]').forEach(function (badge) {
                badge.classList.toggle('text-accent-ink', current);
                badge.classList.toggle('text-ink-muted', !current);
            });
        });
    }

    function panelFor(strip, tab) {
        if (!tab) return null;
        var panelId = tab.getAttribute('aria-controls');
        if (panelId) {
            return document.getElementById(panelId);
        }
        var key = tabKey(tab);
        if (!key) return null;
        var escKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key.replace(/"/g, '\\"');
        var escStrip = strip.id && (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(strip.id) : strip.id.replace(/"/g, '\\"'));
        if (escStrip) {
            var scoped = document.querySelector('[data-tab-strip="' + escStrip + '"][data-tab-panel="' + escKey + '"]');
            if (scoped) return scoped;
        }
        return document.querySelector('[data-tab-panel="' + escKey + '"]');
    }

    function syncPanels(strip, activeTab) {
        var activePanel = panelFor(strip, activeTab);
        var wasHidden = activePanel ? (activePanel.hidden || activePanel.classList.contains('hidden')) : false;

        ownTabs(strip).forEach(function (tab) {
            var panel = panelFor(strip, tab);
            if (panel && panel !== activePanel) {
                panel.hidden = true;
            }
        });

        if (activePanel) {
            activePanel.hidden = false;
            activePanel.classList.remove('hidden');
            if (wasHidden) {
                activePanel.dispatchEvent(new CustomEvent('oconeco:tab-show', {
                    bubbles: true,
                    detail: { stripId: strip.id || '', tab: tabKey(activeTab) }
                }));
            }
        }
    }

    function readUrlParam(strip) {
        var param = strip.getAttribute('data-tab-param');
        if (!param) return null;
        try {
            return new URLSearchParams(window.location.search).get(param);
        } catch (e) {
            return null;
        }
    }

    function writeUrlParam(strip, key) {
        var param = strip.getAttribute('data-tab-param');
        if (!param || !key || !window.history || typeof window.history.replaceState !== 'function') return;
        try {
            var u = new URL(window.location.href);
            if (u.searchParams.get(param) === key) return;
            u.searchParams.set(param, key);
            window.history.replaceState(window.history.state, '', u.toString());
        } catch (e) {
            // Ignore environments where URL/replaceState is restricted.
        }
    }

    function csrfHeaders(contentType) {
        var headers = {};
        if (contentType) headers['Content-Type'] = contentType;
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        if (tokenEl && headerEl && headerEl.getAttribute('content')) {
            headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content') || '';
        }
        return headers;
    }

    function persistTab(strip, key) {
        if (!key || typeof window.fetch !== 'function') return;
        var panelId = strip.getAttribute('data-tab-save-panel-id');
        var saveUrl = strip.getAttribute('data-tab-save-url');
        var saveParam = strip.getAttribute('data-tab-save-param') || 'tab';

        if (panelId) {
            var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
            var putUrl = saveUrl || (meta && meta.content) || '';
            if (!putUrl) return;
            var payload = { panelId: panelId };
            payload[saveParam] = key;
            window.fetch(putUrl, {
                method: 'PUT',
                credentials: 'same-origin',
                keepalive: true,
                headers: csrfHeaders('application/json'),
                body: JSON.stringify(payload)
            }).catch(function () { /* best-effort view preference save */ });
            return;
        }

        if (!saveUrl) return;
        var headers = csrfHeaders('application/x-www-form-urlencoded');
        headers['HX-Request'] = 'true';
        var params = new URLSearchParams();
        params.set(saveParam, key);
        window.fetch(saveUrl, {
            method: 'POST',
            credentials: 'same-origin',
            keepalive: true,
            headers: headers,
            body: params.toString()
        }).catch(function () { /* best-effort view preference save */ });
    }

    function activateTab(strip, targetTab, options) {
        if (!strip || !targetTab || isDisabled(targetTab) || isHidden(targetTab)) return false;
        var opts = options || {};
        var nav = siblingNav(strip);
        var prevTab = selectedTab(strip);
        var prevLink = nav ? currentNavLink(nav) : null;
        var prevKey = tabKey(prevTab) || tabKey(prevLink);
        var nextKey = tabKey(targetTab);
        var changed = prevTab !== targetTab || !!prevLink;

        syncTabClasses(strip, targetTab);
        syncRovingTabindex(strip, targetTab);
        if (nav) {
            syncNavClasses(nav, null);
        }
        syncPanels(strip, targetTab);

        if (opts.updateUrl) {
            writeUrlParam(strip, nextKey);
        }
        if (opts.persist) {
            persistTab(strip, nextKey);
        }
        if (opts.triggerHtmx && changed && isHtmxTab(targetTab) && window.htmx && typeof window.htmx.ajax === 'function') {
            var hxUrl = targetTab.getAttribute('hx-get');
            var hxTarget = targetTab.getAttribute('hx-target');
            var hxSwap = targetTab.getAttribute('hx-swap') || 'innerHTML';
            if (hxUrl && hxTarget) {
                window.htmx.ajax('GET', hxUrl, { source: targetTab, target: hxTarget, swap: hxSwap });
            }
        }
        if (changed || opts.emitAlways) {
            strip.dispatchEvent(new CustomEvent('oconeco:tab-change', {
                bubbles: true,
                detail: {
                    stripId: strip.id || '',
                    tab: nextKey,
                    previousTab: prevKey,
                    source: opts.source || 'api'
                }
            }));
        }
        return true;
    }

    function activateNavLink(nav, targetLink, options) {
        if (!nav || !targetLink || isDisabled(targetLink) || isHidden(targetLink)) return false;
        var opts = options || {};
        var tablist = siblingTablist(nav);
        var prevLink = currentNavLink(nav);
        var prevTab = tablist ? selectedTab(tablist) : null;
        var prevKey = tabKey(prevLink) || tabKey(prevTab);
        var nextKey = tabKey(targetLink);
        var changed = prevLink !== targetLink || !!prevTab;

        syncNavClasses(nav, targetLink);
        if (tablist) {
            syncTabClasses(tablist, null);
            syncRovingTabindex(tablist, null);
            // Hide the previously selected button tab's panel (#369).
            syncPanels(tablist, null);
        }

        var urlSource = (nav.hasAttribute('data-tab-param') || !tablist) ? nav : tablist;
        var saveSource = (nav.hasAttribute('data-tab-save-url') || nav.hasAttribute('data-tab-save-panel-id') || !tablist) ? nav : tablist;
        if (opts.updateUrl) {
            writeUrlParam(urlSource, nextKey);
        }
        if (opts.persist) {
            persistTab(saveSource, nextKey);
        }
        if (changed || opts.emitAlways) {
            var eventTarget = tablist || nav;
            eventTarget.dispatchEvent(new CustomEvent('oconeco:tab-change', {
                bubbles: true,
                detail: {
                    stripId: eventTarget.id || '',
                    tab: nextKey,
                    previousTab: prevKey,
                    source: opts.source || 'api'
                }
            }));
        }
        return true;
    }

    function syncNavStripOnLoad(nav) {
        var urlKey = readUrlParam(nav);
        var urlLink = findNavLinkByKey(nav, urlKey);
        if (!urlLink) return;
        // Policy P7: URL query param overrides server-rendered nav highlight without persisting
        // or adding role="tab" / aria-selected / roving tabindex.
        syncNavClasses(nav, urlLink);
    }

    function syncMixedStripOnLoad(tablist, nav) {
        var urlKey = readUrlParam(tablist);
        if (urlKey === null) {
            urlKey = readUrlParam(nav);
        }
        var urlTab = findTabByKey(tablist, urlKey);
        if (urlTab) {
            var alreadySelected = urlTab.getAttribute('aria-selected') === 'true';
            if (isLinkTab(urlTab)) {
                syncTabClasses(tablist, urlTab);
                syncRovingTabindex(tablist, urlTab);
                syncNavClasses(nav, null);
            } else {
                activateTab(tablist, urlTab, {
                    updateUrl: false,
                    persist: false,
                    triggerHtmx: !alreadySelected,
                    source: 'url'
                });
            }
            return;
        }
        var urlLink = findNavLinkByKey(nav, urlKey);
        if (urlLink) {
            // Policy P7: URL query param overrides server-rendered button tab or nav highlight
            // without persisting or adding tab roles to links, while keeping one enabled tab reachable.
            syncNavClasses(nav, urlLink);
            syncTabClasses(tablist, null);
            syncRovingTabindex(tablist, null);
            // No button tab is current any more, so none of their panels may stay visible (#369).
            syncPanels(tablist, null);
            return;
        }
        // URL key absent or matches neither half: preserve current highlight (at most one active)
        // and guarantee the tablist keeps exactly one enabled visible tab with tabindex="0".
        var activeTab = selectedTab(tablist);
        var activeLink = currentNavLink(nav);
        if (activeTab) {
            syncTabClasses(tablist, activeTab);
            syncRovingTabindex(tablist, activeTab);
            if (activeLink) {
                syncNavClasses(nav, null);
            }
            if (!isLinkTab(activeTab)) {
                syncPanels(tablist, activeTab);
            }
        } else {
            syncTabClasses(tablist, null);
            syncRovingTabindex(tablist, null);
            if (activeLink) {
                syncNavClasses(nav, activeLink);
            }
        }
    }

    function syncStripOnLoad(strip) {
        var urlKey = readUrlParam(strip);
        var urlTab = findTabByKey(strip, urlKey);
        if (urlTab) {
            // Policy P7: URL query param always overrides the server-saved preference on load,
            // without overwriting the viewer's saved preference on the server.
            var alreadySelected = urlTab.getAttribute('aria-selected') === 'true';
            if (isLinkTab(urlTab)) {
                syncTabClasses(strip, urlTab);
                syncRovingTabindex(strip, urlTab);
            } else {
                activateTab(strip, urlTab, {
                    updateUrl: false,
                    persist: false,
                    triggerHtmx: !alreadySelected,
                    source: 'url'
                });
            }
            return;
        }
        var active = selectedTab(strip);
        syncTabClasses(strip, active);
        syncRovingTabindex(strip, active);
        if (active && !isLinkTab(active)) {
            syncPanels(strip, active);
        }
    }

    function syncStrip(strip, seen) {
        if (!strip) return;
        if (seen && seen.indexOf(strip) !== -1) return;
        if (isNavStrip(strip)) {
            var tablist = siblingTablist(strip);
            if (tablist) {
                if (seen) { seen.push(tablist); seen.push(strip); }
                syncMixedStripOnLoad(tablist, strip);
                return;
            }
            if (seen) seen.push(strip);
            syncNavStripOnLoad(strip);
        } else {
            var nav = siblingNav(strip);
            if (nav) {
                if (seen) { seen.push(strip); seen.push(nav); }
                syncMixedStripOnLoad(strip, nav);
                return;
            }
            if (seen) seen.push(strip);
            syncStripOnLoad(strip);
        }
    }

    function syncAll(root) {
        var scope = root || document;
        var seen = [];
        if (scope.matches && scope.matches(STRIP_SELECTOR)) {
            syncStrip(scope, seen);
        }
        if (scope.querySelectorAll) {
            scope.querySelectorAll(STRIP_SELECTOR).forEach(function (strip) {
                syncStrip(strip, seen);
            });
        }
    }

    function autoActivatesOnArrow(strip, tab) {
        var mode = strip.getAttribute('data-tabs-activation');
        if (mode === 'manual') return false;
        if (mode === 'auto') return true;
        return !isLinkTab(tab) && !isHtmxTab(tab);
    }

    function handleKeydown(event) {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        var tab = event.target && event.target.closest ? event.target.closest('[role="tab"]') : null;
        if (!tab) return;
        var strip = tab.closest('[role="tablist"][data-oconeco-tabs]');
        if (!strip || tab.closest('[role="tablist"]') !== strip) return;

        if (event.key === ' ' || event.key === 'Enter') {
            if (isDisabled(tab)) {
                event.preventDefault();
                return;
            }
            // Native <a href> responds to Enter, not Space; support Space across all tab roles (WAI-ARIA).
            if (event.key === ' ' && isLinkTab(tab)) {
                event.preventDefault();
                tab.click();
            }
            return;
        }

        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
            return;
        }

        var tabs = selectableTabs(strip);
        if (!tabs.length) return;
        var idx = tabs.indexOf(tab);
        var next;
        if (event.key === 'ArrowRight') {
            next = tabs[(idx >= 0 ? idx + 1 : 0) % tabs.length];
        } else if (event.key === 'ArrowLeft') {
            next = tabs[idx > 0 ? idx - 1 : tabs.length - 1];
        } else if (event.key === 'Home') {
            next = tabs[0];
        } else {
            next = tabs[tabs.length - 1];
        }

        event.preventDefault();
        syncRovingTabindex(strip, next);
        next.focus();
        if (autoActivatesOnArrow(strip, next)) {
            activateTab(strip, next, { updateUrl: true, persist: true, triggerHtmx: true, source: 'keyboard' });
        }
    }

    function handleClick(event) {
        var target = event.target;
        if (!target || !target.closest) return;

        // Full-page navigation link strip (<nav data-oconeco-tabs>, oconeco-ui#334): persist
        // preference and emit oconeco:tab-change without hijacking native navigation semantics.
        var navLink = target.closest('nav[data-oconeco-tabs] a[data-tab-key]');
        if (navLink) {
            var nav = navLink.closest('nav[data-oconeco-tabs]');
            if (isDisabled(navLink)) {
                event.preventDefault();
                return;
            }
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }
            var navKey = tabKey(navLink);
            var tablist = siblingTablist(nav);
            var currentLink = currentNavLink(nav);
            var prevKey = tabKey(currentLink) || (tablist ? tabKey(selectedTab(tablist)) : '');
            var eventTarget = tablist || nav;
            var saveSource = (nav.hasAttribute('data-tab-save-url') || nav.hasAttribute('data-tab-save-panel-id') || !tablist) ? nav : tablist;
            persistTab(saveSource, navKey);
            eventTarget.dispatchEvent(new CustomEvent('oconeco:tab-change', {
                bubbles: true,
                detail: { stripId: eventTarget.id || '', tab: navKey, previousTab: prevKey, source: 'click' }
            }));
            return;
        }

        var tab = target.closest('[role="tab"]');
        if (!tab) return;
        var strip = tab.closest('[role="tablist"][data-oconeco-tabs]');
        if (!strip || tab.closest('[role="tablist"]') !== strip) return;

        if (isDisabled(tab)) {
            event.preventDefault();
            return;
        }

        if (isLinkTab(tab)) {
            // Preserve browser Ctrl/Cmd/Shift/middle-click open-in-new-tab without mutating current page prefs.
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }
            var linkKey = tabKey(tab);
            var prevKey = tabKey(selectedTab(strip));
            persistTab(strip, linkKey);
            strip.dispatchEvent(new CustomEvent('oconeco:tab-change', {
                bubbles: true,
                detail: { stripId: strip.id || '', tab: linkKey, previousTab: prevKey, source: 'click' }
            }));
            return;
        }

        activateTab(strip, tab, { updateUrl: true, persist: true, source: 'click' });
    }

    document.addEventListener('keydown', handleKeydown); // keymap-exempt: roving-tabindex ArrowLeft/ArrowRight/Home/End/Space inside focused role="tablist"
    document.addEventListener('click', handleClick);

    window.addEventListener('popstate', function () {
        syncAll(document);
    });

    document.addEventListener('htmx:historyRestore', function () {
        syncAll(document);
    });

    if (window.htmx) {
        window.htmx.onLoad(function (el) { syncAll(el); });
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { syncAll(document); });
    } else {
        syncAll(document);
    }

    window.OconecoTabs = {
        activate: function (stripOrId, key, options) {
            var strip = typeof stripOrId === 'string' ? document.getElementById(stripOrId) : stripOrId;
            if (!strip) return false;
            var opts = options || {};
            if (isNavStrip(strip)) {
                var targetLink = findNavLinkByKey(strip, key);
                if (targetLink) {
                    return activateNavLink(strip, targetLink, {
                        updateUrl: opts.updateUrl !== false,
                        persist: !!opts.persist,
                        emitAlways: !!opts.emitAlways,
                        source: opts.source || 'api'
                    });
                }
                var pairedTablist = siblingTablist(strip);
                var pairedTab = pairedTablist ? findTabByKey(pairedTablist, key) : null;
                if (!pairedTab) return false;
                return activateTab(pairedTablist, pairedTab, {
                    updateUrl: opts.updateUrl !== false,
                    persist: !!opts.persist,
                    triggerHtmx: opts.triggerHtmx !== false,
                    emitAlways: !!opts.emitAlways,
                    source: opts.source || 'api'
                });
            }
            var target = findTabByKey(strip, key);
            if (target) {
                return activateTab(strip, target, {
                    updateUrl: opts.updateUrl !== false,
                    persist: !!opts.persist,
                    triggerHtmx: opts.triggerHtmx !== false,
                    emitAlways: !!opts.emitAlways,
                    source: opts.source || 'api'
                });
            }
            var pairedNav = siblingNav(strip);
            var pairedLink = pairedNav ? findNavLinkByKey(pairedNav, key) : null;
            if (!pairedLink) return false;
            return activateNavLink(pairedNav, pairedLink, {
                updateUrl: opts.updateUrl !== false,
                persist: !!opts.persist,
                emitAlways: !!opts.emitAlways,
                source: opts.source || 'api'
            });
        },
        sync: syncAll
    };
})();
