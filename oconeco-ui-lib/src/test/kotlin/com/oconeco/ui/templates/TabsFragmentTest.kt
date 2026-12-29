package com.oconeco.ui.templates

import com.oconeco.ui.table.HoverCardHtml
import com.oconeco.ui.tabs.TabItem
import com.oconeco.ui.tabs.TabStripModel
import com.oconeco.ui.tabs.TabStripVariant
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class TabsFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, vars: Map<String, Any>): String =
        engine.process("test/tabs-callers", setOf(fragment), Context().apply { setVariables(vars) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `resolveActive enforces P7 where URL param overrides saved preference and skips hidden and disabled tabs`() {
        val items = listOf(
            TabItem(key = "hidden-first", label = "Hidden", hidden = true),
            TabItem(key = "work", label = "Work", badge = "3 open"),
            TabItem(key = "content", label = "Content", hidden = true),
            TabItem(key = "discussion", label = "Discussion", badge = "14"),
            TabItem(key = "audit", label = "Audit", disabled = true),
        )

        // URL query param always wins over saved server-side preference on load (P7).
        assertEquals("discussion", TabStripModel.resolveActive(items, urlTab = "discussion", savedTab = "work", defaultKey = "work"))

        // Absent, unknown, disabled, or hidden URL param falls back to visible saved preference.
        assertEquals("discussion", TabStripModel.resolveActive(items, urlTab = null, savedTab = "discussion", defaultKey = "work"))
        assertEquals("discussion", TabStripModel.resolveActive(items, urlTab = "unknown", savedTab = "discussion", defaultKey = "work"))
        assertEquals("discussion", TabStripModel.resolveActive(items, urlTab = "audit", savedTab = "discussion", defaultKey = "work"))
        assertEquals("discussion", TabStripModel.resolveActive(items, urlTab = "content", savedTab = "discussion", defaultKey = "work"))

        // Hidden or disabled savedTab falls back to defaultKey, then first visible enabled item ("work", skipping "hidden-first").
        assertEquals("discussion", TabStripModel.resolveActive(items, urlTab = null, savedTab = "content", defaultKey = "discussion"))
        assertEquals("work", TabStripModel.resolveActive(items, urlTab = null, savedTab = "content", defaultKey = null))
        assertEquals("work", TabStripModel.resolveActive(items, urlTab = null, savedTab = "audit", defaultKey = "hidden-first"))
        assertEquals("work", TabStripModel.resolveActive(items, urlTab = null, savedTab = null, defaultKey = null))
    }

    @Test
    fun `bar strip renders UI-GEN-13 active fill, full-ink inactive tabs, badges, hover cards, roving tabindex and aside slot`() {
        val strip = TabStripModel.fromPrefs(
            id = "forum-main-tabs",
            ariaLabel = "Forum content",
            urlTab = "work",
            savedTab = "content",
            saveUrl = "/forums/42/layout",
            attached = true,
            items = listOf(
                TabItem(
                    key = "work",
                    label = "Work",
                    badge = "3 open",
                    panelId = "forum-pane-work",
                    helpText = "Open action items filed in this forum.",
                ),
                TabItem(
                    key = "content",
                    label = "Content",
                    panelId = "forum-pane-content",
                    hidden = true,
                ),
                TabItem(
                    key = "discussion",
                    label = "Discussion",
                    badge = "14",
                    panelId = "forum-pane-discussion",
                    helpHtml = HoverCardHtml.of(
                        heading = "Discussion",
                        body = "Questions, topics, and thread replies in this forum.",
                        shortcut = "ArrowLeft/ArrowRight",
                    ),
                ),
                TabItem(
                    key = "lenses",
                    label = "Lenses",
                    disabled = true,
                ),
            ),
        )

        val html = render("with-aside", mapOf("tabs" to strip))
        val noComments = html.replace(Regex("<!--.*?-->"), "")

        assertFalse(html.contains("th:"), html)
        assertFalse(Regex("""\btitle=""").containsMatchIn(noComments), "tabs must never render title= tooltips: $noComments")
        assertFalse(noComments.contains("opacity-"), "tabs must never dim items with opacity-*: $noComments")

        // Outer bar wrapper gets predictable ${tabs.id}-bar id when an aside is present, while tabs.id stays on the inner tablist (oconeco-ui#334)
        assertContains(noComments, """<div id="forum-main-tabs-bar" data-no-fold class="flex flex-wrap items-center gap-1 rounded-t-md border border-b-0 border-line-strong bg-band p-1 text-sm">""")
        // Tablist attributes & attached bar shell
        assertContains(noComments, """id="forum-main-tabs"""")
        assertContains(noComments, """role="tablist"""")
        assertContains(noComments, """aria-label="Forum content"""")
        assertContains(noComments, """data-oconeco-tabs""")
        assertContains(noComments, """data-no-fold""")
        assertContains(noComments, """data-tabs-variant="bar"""")
        assertContains(noComments, """data-tab-param="tab"""")
        assertContains(noComments, """data-tab-save-url="/forums/42/layout"""")
        assertContains(noComments, """data-tab-save-param="tab"""")
        assertContains(noComments, "rounded-t-md border border-b-0 border-line-strong bg-band")

        // Active tab ("work", chosen by urlTab over savedTab "content") gets solid accent fill, tabindex=0, and accent-ink badge
        val workMatch = Regex("""<button[^>]*id="forum-main-tabs-tab-work"[^>]*>.*?</button>""").find(noComments)
        assertTrue(workMatch != null, "work tab button missing: $noComments")
        val workHtml = workMatch.value
        assertContains(workHtml, """role="tab"""")
        assertContains(workHtml, """aria-selected="true"""")
        assertContains(workHtml, """tabindex="0"""")
        assertContains(workHtml, """aria-controls="forum-pane-work"""")
        assertContains(workHtml, """data-hover-card-trigger="forum-main-tabs-help-work"""")
        assertContains(workHtml, "bg-accent text-accent-ink font-semibold")
        assertContains(workHtml, """data-tab-badge class="text-xs font-normal tabular-nums text-accent-ink">3 open</span>""")

        // Clickable inactive tab ("discussion") gets full text-ink (never text-ink-muted on the tab itself), tabindex=-1, and muted secondary badge
        val discMatch = Regex("""<button[^>]*id="forum-main-tabs-tab-discussion"[^>]*>.*?</button>""").find(noComments)
        assertTrue(discMatch != null, "discussion tab button missing: $noComments")
        val discHtml = discMatch.value
        assertContains(discHtml, """aria-selected="false"""")
        assertContains(discHtml, """tabindex="-1"""")
        assertContains(discHtml, "text-ink hover:bg-surface")
        assertFalse(discHtml.substringBefore(">").contains("text-ink-muted"), "clickable inactive tab button must use full text-ink, not text-ink-muted: $discHtml")
        assertContains(discHtml, """data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">14</span>""")

        // Hidden tab ("content") carries hidden attribute and tabindex=-1
        val contentMatch = Regex("""<button[^>]*id="forum-main-tabs-tab-content"[^>]*>""").find(noComments)
        assertTrue(contentMatch != null, "content tab button missing")
        assertContains(contentMatch.value, """hidden="hidden"""")
        assertContains(contentMatch.value, """tabindex="-1"""")

        // Disabled tab ("lenses") carries disabled, aria-disabled="true", text-ink-muted, and tabindex=-1
        val lensesMatch = Regex("""<button[^>]*id="forum-main-tabs-tab-lenses"[^>]*>""").find(noComments)
        assertTrue(lensesMatch != null, "lenses tab button missing")
        assertContains(lensesMatch.value, """disabled="disabled"""")
        assertContains(lensesMatch.value, """aria-disabled="true"""")
        assertContains(lensesMatch.value, """tabindex="-1"""")
        assertContains(lensesMatch.value, "text-ink-muted cursor-not-allowed")

        // Trailing aside control rendered inside the visual bar, but OUTSIDE role="tablist" (oconeco-ui#334)
        assertContains(noComments, """data-main-layout class="btn-quiet text-xs">Stack Content + Discussion</button>""")
        val tablistRegion = Regex("""<div id="forum-main-tabs" role="tablist".*?</div>""").find(noComments)
        assertTrue(tablistRegion != null, "tablist missing: $noComments")
        assertFalse(
            tablistRegion.value.contains("data-main-layout"),
            "aside slot must sit outside role=tablist: ${tablistRegion.value}",
        )

        // Plain strip without an aside renders a single element with tabs.id and no -bar wrapper (oconeco-ui#334)
        val plainHtml = render("plain", mapOf("tabs" to strip)).replace(Regex("<!--.*?-->"), "")
        assertContains(plainHtml, """<div id="forum-main-tabs" role="tablist"""")
        assertFalse(plainHtml.contains("""id="forum-main-tabs-bar""""), "plain strip without wrapper must not emit -bar id: $plainHtml")

        // Native popover hover cards rendered for both plain helpText and structured helpHtml
        assertContains(noComments, """id="forum-main-tabs-help-work" data-tab-help""")
        assertContains(noComments, """popover="auto" role="tooltip"> Open action items filed in this forum. </div>""")
        assertContains(noComments, """id="forum-main-tabs-help-discussion" data-tab-help""")
        assertContains(noComments, "Questions, topics, and thread replies in this forum.")
        assertContains(noComments, "<kbd")
    }

    @Test
    fun `tab help card with interactive link uses role group instead of role tooltip (issue 334)`() {
        val strip = TabStripModel(
            id = "help-tabs",
            ariaLabel = "Help tabs",
            items = listOf(
                TabItem(
                    key = "docs",
                    label = "Docs",
                    helpHtml = HoverCardHtml.of(
                        heading = "Docs",
                        body = "Documents in this corpus.",
                        linkText = "Read guide",
                        linkHref = "/docs/corpora",
                    ),
                ),
                TabItem(key = "plain", label = "Plain", helpText = "Plain explanation."),
            ),
        )
        val html = render("plain", mapOf("tabs" to strip)).replace(Regex("<!--.*?-->"), "")
        val docsStart = html.indexOf("""<div id="help-tabs-help-docs"""")
        val plainStart = html.indexOf("""<div id="help-tabs-help-plain"""")
        assertTrue(docsStart >= 0 && plainStart > docsStart, "help cards missing: $html")
        val interactiveCard = html.substring(docsStart, plainStart)
        assertContains(interactiveCard, """role="group"""")
        assertContains(interactiveCard, """aria-label="Docs"""")
        assertFalse(interactiveCard.contains("""role="tooltip""""), interactiveCard)
        assertContains(interactiveCard, """href="/docs/corpora"""")

        val plainCard = html.substring(plainStart)
        assertContains(plainCard, """role="tooltip"""")
    }

    @Test
    fun `segmented variant, link-based tabs, and HTMX-switched tabs render expected elements and attributes`() {
        val segmentedHtmx = TabStripModel(
            id = "corpus-tabs",
            ariaLabel = "Corpus sections",
            activeKey = "sources",
            paramName = "corpus_tab",
            savePanelId = "corpus-tabs-pref",
            hxTarget = "#corpus-tab-body",
            hxSwap = "outerHTML",
            variant = TabStripVariant.SEGMENTED,
            items = listOf(
                TabItem(key = "overview", label = "Overview", hxGet = "/corpora/7/overview"),
                TabItem(key = "sources", label = "Sources", badge = "8", hxGet = "/corpora/7/sources", hxSwap = "innerHTML"),
                TabItem(key = "audit", label = "Audit", hxGet = "/corpora/7/audit", disabled = true),
            ),
        )
        val htmxHtml = render("plain", mapOf("tabs" to segmentedHtmx)).replace(Regex("<!--.*?-->"), "")
        assertFalse(htmxHtml.contains("""id="corpus-tabs-bar""""), "plain segmented strip must not emit -bar wrapper id: $htmxHtml")
        assertContains(htmxHtml, """data-tabs-variant="segmented"""")
        assertContains(htmxHtml, """data-tab-param="corpus_tab"""")
        assertContains(htmxHtml, """data-tab-save-panel-id="corpus-tabs-pref"""")
        assertContains(htmxHtml, "border-line-strong bg-surface-2")
        assertContains(htmxHtml, """hx-get="/corpora/7/overview" hx-target="#corpus-tab-body" hx-swap="outerHTML"""")
        assertContains(htmxHtml, """hx-get="/corpora/7/sources" hx-target="#corpus-tab-body" hx-swap="innerHTML"""")
        assertFalse(htmxHtml.contains("""hx-get="/corpora/7/audit""""), "disabled HTMX tab must not emit hx-get")

        // Full-page navigation link strip renders <nav> + aria-current="page" instead of role="tablist"/"tab" (oconeco-ui#334)
        val linkStrip = TabStripModel(
            id = "search-nav-tabs",
            ariaLabel = "Search views",
            activeKey = "saved",
            items = listOf(
                TabItem(key = "saved", label = "Saved", href = "/search/list?tab=saved"),
                TabItem(key = "history", label = "History", href = "/search/history?tab=history"),
                TabItem(key = "locked", label = "Locked", href = "/search/locked", disabled = true),
            ),
        )
        val linkHtml = render("plain", mapOf("tabs" to linkStrip)).replace(Regex("<!--.*?-->"), "")
        assertContains(linkHtml, """<nav id="search-nav-tabs"""")
        assertFalse(linkHtml.contains("""id="search-nav-tabs-bar""""), "plain link nav strip must not emit -bar wrapper id: $linkHtml")
        assertContains(linkHtml, """aria-label="Search views"""")
        assertFalse(linkHtml.contains("""role="tablist""""), "link nav strip must not use role=tablist: $linkHtml")
        assertFalse(linkHtml.contains("""role="tab""""), "link nav strip must not use role=tab: $linkHtml")
        assertFalse(linkHtml.contains("""aria-selected="""), "link nav strip must not use aria-selected: $linkHtml")

        val savedLink = Regex("""<a[^>]*id="search-nav-tabs-tab-saved"[^>]*>""").find(linkHtml)
        assertTrue(savedLink != null, "saved nav link missing: $linkHtml")
        assertContains(savedLink.value, """href="/search/list?tab=saved"""")
        assertContains(savedLink.value, """aria-current="page"""")

        val historyLink = Regex("""<a[^>]*id="search-nav-tabs-tab-history"[^>]*>""").find(linkHtml)
        assertTrue(historyLink != null, "history nav link missing: $linkHtml")
        assertContains(historyLink.value, """href="/search/history?tab=history"""")
        assertFalse(historyLink.value.contains("aria-current="), "inactive nav link must not emit aria-current: ${historyLink.value}")

        val lockedLink = Regex("""<a[^>]*id="search-nav-tabs-tab-locked"[^>]*>""").find(linkHtml)
        assertTrue(lockedLink != null, "disabled nav link should still render without href")
        assertFalse(lockedLink.value.contains("href="), "disabled nav link must omit href: ${lockedLink.value}")
        assertContains(lockedLink.value, """aria-disabled="true"""")

        // Link strip with aside keeps aside outside <nav> and gives the outer wrapper ${tabs.id}-bar
        val linkAsideHtml = render("with-aside", mapOf("tabs" to linkStrip)).replace(Regex("<!--.*?-->"), "")
        assertContains(linkAsideHtml, """id="search-nav-tabs-bar"""")
        val navRegion = Regex("""<nav id="search-nav-tabs".*?</nav>""").find(linkAsideHtml)
        assertTrue(navRegion != null, "nav missing in stripAside: $linkAsideHtml")
        assertFalse(navRegion.value.contains("data-main-layout"), "aside must sit outside <nav>: ${navRegion.value}")
        assertContains(linkAsideHtml, "data-main-layout")

        // Stacked/no-active-tab mode (activeKey = null, or pointing at a hidden tab): zero tabs selected, roving tabindex=0 on first visible tab
        val stackedStrip = TabStripModel(
            id = "stacked-tabs",
            ariaLabel = "Stacked forum tabs",
            activeKey = null,
            items = listOf(
                TabItem(key = "content", label = "Content", hidden = true),
                TabItem(key = "work", label = "Work"),
                TabItem(key = "lenses", label = "Lenses"),
            ),
        )
        val stackedHtml = render("plain", mapOf("tabs" to stackedStrip)).replace(Regex("<!--.*?-->"), "")
        assertFalse(stackedHtml.contains("""aria-selected="true""""), "activeKey=null must leave all tabs unselected: $stackedHtml")
        val stackedWork = Regex("""<button[^>]*id="stacked-tabs-tab-work"[^>]*>""").find(stackedHtml)
        assertTrue(stackedWork != null)
        assertContains(stackedWork.value, """tabindex="0"""")
    }

    @Test
    fun `mixed button-and-link strip pairs tablist and sibling nav and keeps tabindex 0 on an enabled button tab when a link is active (issue 334)`() {
        val mixed = TabStripModel(
            id = "mixed-tabs",
            ariaLabel = "Mixed views",
            activeKey = "reports",
            paramName = "mixed_tab",
            items = listOf(
                TabItem(key = "locked", label = "Locked", disabled = true),
                TabItem(key = "overview", label = "Overview", panelId = "pane-overview"),
                TabItem(key = "details", label = "Details", panelId = "pane-details"),
                TabItem(key = "reports", label = "Reports", href = "/mixed/reports", badge = "2"),
                TabItem(key = "settings", label = "Settings", href = "/mixed/settings"),
            ),
        )
        val html = render("plain", mapOf("tabs" to mixed)).replace(Regex("<!--.*?-->"), "")

        assertContains(html, """<div id="mixed-tabs-bar"""")
        assertContains(html, """<div id="mixed-tabs" role="tablist" data-oconeco-tabs""")
        assertContains(html, """<nav id="mixed-tabs-nav" data-oconeco-tabs""")
        assertEquals(2, Regex("""data-tabs-group="mixed-tabs"""").findAll(html).count(), "both halves must carry matching data-tabs-group: $html")

        val tablistRegion = Regex("""<div id="mixed-tabs" role="tablist".*?</div>""").find(html)
        assertTrue(tablistRegion != null, "tablist missing: $html")
        assertFalse(tablistRegion.value.contains("<a "), "links must stay outside role=tablist: ${tablistRegion.value}")
        assertFalse(tablistRegion.value.contains("""aria-selected="true""""), "no button tab should be selected while link is active: ${tablistRegion.value}")

        // Even while a link is active, the tablist keeps tabindex="0" on the first visible enabled button tab ("overview")
        val lockedBtn = Regex("""<button[^>]*id="mixed-tabs-tab-locked"[^>]*>""").find(html)
        val overviewBtn = Regex("""<button[^>]*id="mixed-tabs-tab-overview"[^>]*>""").find(html)
        val detailsBtn = Regex("""<button[^>]*id="mixed-tabs-tab-details"[^>]*>""").find(html)
        assertTrue(lockedBtn != null && overviewBtn != null && detailsBtn != null)
        assertContains(lockedBtn.value, """tabindex="-1"""")
        assertContains(overviewBtn.value, """tabindex="0"""")
        assertContains(detailsBtn.value, """tabindex="-1"""")

        val reportsLink = Regex("""<a[^>]*id="mixed-tabs-tab-reports"[^>]*>.*?</a>""").find(html)
        assertTrue(reportsLink != null, "reports nav link missing: $html")
        assertContains(reportsLink.value, """aria-current="page"""")
        assertContains(reportsLink.value, "bg-accent text-accent-ink font-semibold")
        assertContains(reportsLink.value, """data-tab-badge class="text-xs font-normal tabular-nums text-accent-ink">2</span>""")
        assertFalse(reportsLink.value.contains("""role="tab""""), reportsLink.value)
    }
}
