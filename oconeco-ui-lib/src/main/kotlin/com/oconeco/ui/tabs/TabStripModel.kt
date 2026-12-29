package com.oconeco.ui.tabs

/**
 * Visual container style for an `oconeco/tabs` strip (`UI-GEN-13`, issue #314):
 * - [BAR]: section / card-top strip on `--band` (`bg-band border-line-strong`), e.g. `corpusminder-spring` forum main tabs.
 * - [SEGMENTED]: compact inline segmented tablist on `--surface-2` (`bg-surface-2 border-line-strong`), e.g. panel-header sub-tabs.
 *
 * Both variants render the active tab with `bg-accent text-accent-ink font-semibold` (>= 3:1 fill contrast against
 * `--band` and `--surface-2`, >= 4.5:1 text contrast on `--accent`) and clickable inactive tabs with full `text-ink`.
 */
enum class TabStripVariant(val key: String) {
    BAR("bar"),
    SEGMENTED("segmented"),
}

/**
 * One tab in an `oconeco/tabs` strip (`UI-GEN-13`, issue #314).
 *
 * Modes:
 * - **Client-switched** (default: [href] and [hxGet] both null): `<button type="button" role="tab">` controlling
 *   in-DOM `[role="tabpanel"]` elements via [panelId] (`aria-controls`) or `data-tab-panel="<key>"`.
 * - **HTMX-switched** ([hxGet] set): `<button type="button" role="tab" hx-get="...">` swapping [hxTarget] (or
 *   [TabStripModel.hxTarget]) while `tabs.js` updates active state, `?tab=<key>` URL query param, and saved prefs.
 * - **Link-based** ([href] set, [hxGet] null): plain `<a href="...">` navigation link (no `role="tab"`,
 *   `aria-selected`, or roving `tabindex`) with `aria-current="page"` on the active link for full-page routes.
 *   A strip made solely of links renders as `<nav id="${id}" data-oconeco-tabs>` (wrapped in `<div id="${id}-bar">`
 *   when `stripAside` adds an aside slot); a mixed strip combining button tabs and links renders an outer
 *   `<div id="${id}-bar">` containing `<div id="${id}" role="tablist" data-oconeco-tabs>` for the button tabs and a
 *   sibling `<nav id="${id}-nav" data-oconeco-tabs>` for the links so `role="tablist"` only owns `role="tab"` items.
 *
 * Tooltips use native `popover` hover cards via [helpText] (escaped plain text) or [helpHtml] (structured HTML built
 * with [com.oconeco.ui.table.HoverCardHtml.of]), wired by `hover-card.js` — never `title=`.
 */
data class TabItem @JvmOverloads constructor(
    val key: String,
    val label: String,
    val badge: String? = null,
    val helpText: String? = null,
    val helpHtml: String? = null,
    val panelId: String? = null,
    val href: String? = null,
    val hxGet: String? = null,
    val hxTarget: String? = null,
    val hxSwap: String? = null,
    val disabled: Boolean = false,
    val hidden: Boolean = false,
    val id: String? = null,
) {
    init {
        require(key.isNotBlank()) { "TabItem.key must not be blank" }
        require(label.isNotBlank()) { "TabItem.label must not be blank" }
    }

    val hasBadge: Boolean
        get() = !badge.isNullOrBlank()

    val hasHelp: Boolean
        get() = !helpHtml.isNullOrBlank() || !helpText.isNullOrBlank()

    /** ARIA role for this tab's help hover card: `"group"` when [helpHtml] holds links/controls, else `"tooltip"` (`oconeco-ui#334`). */
    val helpRole: String
        get() = com.oconeco.ui.table.HoverCardHtml.roleFor(helpHtml)

    val isHtmx: Boolean
        get() = !hxGet.isNullOrBlank()

    val isLink: Boolean
        get() = !href.isNullOrBlank() && !isHtmx
}

/**
 * View model for `oconeco/tabs :: strip(tabs)` and `oconeco/tabs :: stripAside(tabs, aside)` (`UI-GEN-13`, issue #314).
 *
 * Use [resolveActive] or [fromPrefs] to resolve [activeKey] on the server according to policy P7:
 * the shareable URL parameter (`?tab=<key>` or a prefixed [paramName]) always wins over the viewer's saved
 * server-side preference on load.
 */
data class TabStripModel @JvmOverloads constructor(
    val id: String,
    val ariaLabel: String,
    val items: List<TabItem>,
    val activeKey: String? = resolveActive(items),
    val paramName: String? = "tab",
    val saveUrl: String? = null,
    val saveParam: String = "tab",
    val savePanelId: String? = null,
    val hxTarget: String? = null,
    val hxSwap: String = "innerHTML",
    val variant: TabStripVariant = TabStripVariant.BAR,
    val attached: Boolean = false,
) {
    init {
        require(id.isNotBlank()) { "TabStripModel.id must not be blank" }
        require(ariaLabel.isNotBlank()) { "TabStripModel.ariaLabel must not be blank" }
        require(items.isNotEmpty()) { "TabStripModel.items must not be empty" }
        val keys = items.map { it.key }
        require(keys.distinct().size == keys.size) { "TabStripModel.items must have unique keys: $keys" }
    }

    val effectiveParamName: String?
        get() = paramName?.trim()?.takeIf { it.isNotEmpty() }

    /** True when every item is a full-page navigation link ([TabItem.isLink]); renders as `<nav>` with `aria-current="page"` (`oconeco-ui#334`). */
    val isNavStrip: Boolean
        get() = items.all { it.isLink }

    val hasLinkItems: Boolean
        get() = items.any { it.isLink }

    val hasTabItems: Boolean
        get() = items.any { !it.isLink }

    private val cleanActiveKey: String? = activeKey?.trim()?.takeIf { it.isNotEmpty() }

    private val focusOwnerKey: String? = run {
        // Only button tabs live inside role="tablist"; keep one visible enabled button tab
        // reachable via tabindex="0" even when a link item in a mixed strip is active.
        val visibleEnabledTabs = items.filter { !it.isLink && !it.disabled && !it.hidden }
        visibleEnabledTabs.firstOrNull { cleanActiveKey != null && it.key == cleanActiveKey }?.key
            ?: visibleEnabledTabs.firstOrNull()?.key
    }

    fun isActive(item: TabItem): Boolean =
        !item.disabled && !item.hidden && cleanActiveKey != null && item.key == cleanActiveKey

    fun tabIndex(item: TabItem): Int = if (item.key == focusOwnerKey) 0 else -1

    fun tabId(item: TabItem): String =
        item.id?.trim()?.takeIf { it.isNotEmpty() } ?: "$id-tab-${safeId(item.key)}"

    fun helpCardId(item: TabItem): String = "$id-help-${safeId(item.key)}"

    fun effectiveHxTarget(item: TabItem): String? =
        if (item.isHtmx) (item.hxTarget?.takeIf { it.isNotBlank() } ?: hxTarget?.takeIf { it.isNotBlank() }) else null

    fun effectiveHxSwap(item: TabItem): String? =
        if (item.isHtmx) (item.hxSwap?.takeIf { it.isNotBlank() } ?: hxSwap.takeIf { it.isNotBlank() }) else null

    companion object {
        private val UNSAFE_ID = Regex("[^A-Za-z0-9_-]")

        internal fun safeId(raw: String): String = raw.replace(UNSAFE_ID, "-")

        /**
         * Resolves the active tab key per policy P7 (`UI-GEN-13`):
         * 1. [urlTab] from the request query string (`?tab=<key>` or prefixed param), if it matches a visible enabled item;
         * 2. [savedTab] from the viewer's server-side preferences, if it matches a visible enabled item;
         * 3. [defaultKey], if it matches a visible enabled item;
         * 4. First visible enabled item (falling back to enabled or first item only if all items are hidden/disabled).
         */
        @JvmStatic
        @JvmOverloads
        fun resolveActive(
            items: List<TabItem>,
            urlTab: String? = null,
            savedTab: String? = null,
            defaultKey: String? = null,
        ): String {
            require(items.isNotEmpty()) { "items must not be empty" }
            val visibleEnabled = items.filter { !it.disabled && !it.hidden }
            val pool = visibleEnabled.ifEmpty { items.filter { !it.disabled }.ifEmpty { items } }
            for (candidate in listOf(urlTab, savedTab, defaultKey)) {
                val clean = candidate?.trim()?.takeIf { it.isNotEmpty() } ?: continue
                val hit = pool.firstOrNull { it.key == clean }
                if (hit != null) return hit.key
            }
            return pool.first().key
        }

        /**
         * Convenience factory that resolves [activeKey] via [resolveActive] so URL parameters always override
         * server-saved preferences on load (P7).
         */
        @JvmStatic
        @JvmOverloads
        fun fromPrefs(
            id: String,
            ariaLabel: String,
            items: List<TabItem>,
            urlTab: String? = null,
            savedTab: String? = null,
            defaultKey: String? = null,
            paramName: String? = "tab",
            saveUrl: String? = null,
            saveParam: String = "tab",
            savePanelId: String? = null,
            hxTarget: String? = null,
            hxSwap: String = "innerHTML",
            variant: TabStripVariant = TabStripVariant.BAR,
            attached: Boolean = false,
        ): TabStripModel = TabStripModel(
            id = id,
            ariaLabel = ariaLabel,
            items = items,
            activeKey = resolveActive(items, urlTab = urlTab, savedTab = savedTab, defaultKey = defaultKey),
            paramName = paramName,
            saveUrl = saveUrl,
            saveParam = saveParam,
            savePanelId = savePanelId,
            hxTarget = hxTarget,
            hxSwap = hxSwap,
            variant = variant,
            attached = attached,
        )
    }
}
