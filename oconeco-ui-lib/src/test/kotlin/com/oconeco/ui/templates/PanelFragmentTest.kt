package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import com.oconeco.ui.panel.PanelState
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class PanelFragmentTest {
    private val BASE_BODY = "border-t border-line-strong flex flex-col [&[hidden]]:hidden [&>[data-fill]]:flex [&>[data-fill]]:flex-col [&>[data-fill]]:flex-1 [&>[data-fill]]:min-h-0 [&>[data-fill]>[data-fill]]:flex [&>[data-fill]>[data-fill]]:flex-col [&>[data-fill]>[data-fill]]:flex-1 [&>[data-fill]>[data-fill]]:min-h-0"
    private val BODY = "$BASE_BODY resize-y overflow-auto"

    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, vars: Map<String, Any> = emptyMap()): String =
        engine.process("test/panel-callers", setOf(fragment), Context().apply { setVariables(vars) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `five-argument panel still renders through panelx`() {
        val html = render("five")
        assertContains(html, """<section id="p5" aria-labelledby="p5-title"""")
        assertContains(html, """<h2 id="p5-title" class="text-base font-bold text-ink">Jobs</h2> <div class="ml-auto""")
        assertContains(html, "right-side")
        assertContains(html, "five body")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `panelcue appends cue classes to the section and renders chips with hover cards, never title attributes`() {
        val html = render("cue")
        assertContains(html, """<section id="p7" aria-labelledby="p7-title" data-panel class="rounded-lg border border-line-strong bg-surface overflow-hidden oc-standing-exploratory oc-origin-calculated" data-fit-viewport="true">""")
        assertContains(html, """Candidate</h2> <span class="oc-chip oc-chip-exploratory"""")
        assertContains(html, "Power users")
        assertContains(html, "OconEco calculated")
        assertContains(html, "Not the settled, official value: a candidate, scenario or alternative")
        assertContains(html, "Visible to power users only")
        assertContains(html, "Calculated by OconEco")
        val triggers = Regex("""data-hover-card-trigger="([^"]+)"""").findAll(html).map { it.groupValues[1] }.toList()
        kotlin.test.assertEquals(3, triggers.size, html)
        for (id in triggers) {
            assertContains(html, """aria-describedby="$id"""")
            assertContains(html, """id="$id"""")
        }
        assertContains(html, """popover="auto" role="tooltip"""")
        val noComments = html.replace(Regex("<!--.*?-->"), "")
        assertFalse(noComments.contains("title="), noComments)
        assertFalse(noComments.contains("th:"), noComments)
    }

    @Test
    fun `panellevel renders the requested heading tag and keeps the aria link`() {
        val html = render("lvl-h4")
        assertContains(html, """<h4 id="p8-title" class="text-base font-bold text-ink">Similar</h4>""")
        assertContains(html, """aria-labelledby="p8-title"""")
        assertFalse(html.contains("<h2"), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `panels enable data-fit-viewport and vertical resize by default while preserving explicit opt-outs`() {
        val defaultPanel = render("five")
        assertContains(defaultPanel, """data-fit-viewport="true"""")
        assertContains(defaultPanel, """class="${BODY}">""")

        val explicitOn = render("fit-on")
        assertContains(explicitOn, """<section id="p20"""")
        assertContains(explicitOn, """data-fit-viewport="true"""")
        assertFalse(explicitOn.contains("th:"), explicitOn)

        val optedOutFit = render("fit-off")
        assertFalse(optedOutFit.contains("data-fit-viewport"), optedOutFit)

        val optedOutResize = render("resize-optout")
        assertContains(optedOutResize, """class="${BASE_BODY} resize-none px-3 py-2">""")
        assertFalse(optedOutResize.contains("resize-y"), optedOutResize)
        assertFalse(optedOutResize.contains("overflow-auto"), optedOutResize)

        val explicitResize = render("resize-explicit")
        assertContains(explicitResize, """class="${BASE_BODY} resize-y overflow-auto min-h-16">""")
    }

    @Test
    fun `resetlayout renders a button panel_js listens for`() {
        val html = engine.process("oconeco/panel", setOf("resetlayout"), Context()).replace(Regex("\\s+"), " ")
        assertContains(html, "<button type=\"button\" data-panel-reset-layout")
        assertContains(html, ">Reset layout</button>")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `panellevel falls back to h2 for an unknown level`() {
        assertContains(render("lvl-bad"), """<h2 id="p9-title"""")
    }

    @Test
    fun `official public unmarked values render no chips`() {
        assertFalse(render("plain-chips").contains("oc-chip"))
    }

    @Test
    fun `origin chip is always in the markup with its own hover card and distinct ids across renders`() {
        val html = render("source-chip")
        assertContains(html, "oc-chip-origin oc-chip-origin-source")
        assertContains(html, "Published source")
        assertContains(html, "Published by the source agency")
        assertFalse(html.contains("title="), html)
        val firstId = Regex("""data-hover-card-trigger="([^"]+)"""").find(html)!!.groupValues[1]
        assertContains(html, """id="$firstId"""")
        val secondId = Regex("""data-hover-card-trigger="([^"]+)"""").find(render("source-chip"))!!.groupValues[1]
        assertTrue(firstId != secondId, "expected unique hover-card ids per invocation: $firstId")
    }

    @Test
    fun `user-scope menu has two choices and posts via htmx when given a url`() {
        val html = render("menu-user")
        assertContains(html, """data-display-scope="user"""")
        assertContains(html, """hx-post="/prefs/display"""")
        assertContains(html, """hx-trigger="change"""")
        assertFalse(html.contains("""value="inherit""""), html)
        assertContains(html, """value="clean" data-display-mode checked""")
    }

    @Test
    fun `card-scope menu adds Same as page and checks the current value`() {
        val html = render("menu-card")
        assertContains(html, """data-display-scope="card"""")
        assertContains(html, """value="inherit"""")
        assertContains(html, """value="detailed" data-display-mode checked""")
        assertFalse(html.contains("hx-post"), html)
    }

    @Test
    fun `panelx puts titleAside right after the title, as direct band children`() {
        val html = render("six")
        assertContains(html, """Content</h2> <span class="badge">RUNNING</span><input type="search" class="flex-1">""")
        assertFalse(html.contains("ml-auto"), "no headerRight wrapper when headerRight is null: $html")
        assertContains(html, """class="${BODY} px-3"> <p>six body</p>""")
    }

    @Test
    fun `every panel is collapsible and open by default`() {
        val html = render("five")
        assertContains(html, """data-panel-toggle aria-expanded="true" aria-controls="p5-body" aria-label="Show or hide Jobs"""")
        assertContains(html, """<div id="p5-body" data-panel-body class="${BODY}">""")
        assertFalse(html.contains(""" hidden="hidden""""), html)
        assertFalse(html.contains("height:"), html)
    }

    @Test
    fun `panelStates from the model restores collapsed and height`() {
        val states = mapOf(
            "p5" to PanelState(open = false),
            "p6" to PanelState(heightPx = 240),
        )
        val five = render("five", mapOf("panelStates" to states))
        assertContains(five, """aria-expanded="false"""")
        assertContains(five, """<div id="p5-body" data-panel-body class="${BODY}" hidden="hidden">""")
        val six = render("six", mapOf("panelStates" to states))
        assertContains(six, """aria-expanded="true"""")
        assertContains(six, """style="height: 240px"""")
    }
    @Test
    fun `cloud panel starts collapsed with no saved state and holds controls and a render box`() {
        val html = render("cloud-closed")
        assertContains(html, """<section id="c1" aria-labelledby="c1-title"""")
        assertContains(html, """aria-expanded="false" aria-controls="c1-body"""")
        assertContains(html, """<div id="c1-body" data-panel-body class="${BODY}" hidden="hidden">""")
        assertContains(html, "cloud-right")
        assertContains(html, """<select name="mode">""")
        assertContains(html, """<div id="c1-cloud" data-cloud-box></div>""")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `cloud panel with open true starts open`() {
        val html = render("cloud-open")
        assertContains(html, """aria-expanded="true" aria-controls="c2-body"""")
        assertFalse(html.contains(""" hidden="hidden""""), html)
        assertFalse(html.contains("<select"), html)
    }

    @Test
    fun `a saved open state wins over the collapsed default, in both directions`() {
        val opened = render("cloud-closed", mapOf("panelStates" to mapOf("c1" to PanelState(open = true))))
        assertContains(opened, """aria-expanded="true" aria-controls="c1-body"""")
        assertFalse(opened.contains(""" hidden="hidden""""), opened)
        val closed = render("cloud-open", mapOf("panelStates" to mapOf("c2" to PanelState(open = false))))
        assertContains(closed, """aria-expanded="false" aria-controls="c2-body"""")
    }

    @Test
    fun `a saved height alone does not change the default open state`() {
        val html = render("panelopen-closed", mapOf("panelStates" to mapOf("p10" to PanelState(heightPx = 200))))
        assertContains(html, """aria-expanded="false" aria-controls="p10-body"""")
        assertContains(html, """style="height: 200px"""")
    }
    @Test
    fun `an empty card passes defaultOpen false and starts collapsed`() {
        val html = render("panelopen-closed")
        assertContains(html, """aria-expanded="false"""")
        assertContains(html, """<div id="p10-body" data-panel-body class="${BODY}" hidden="hidden">""")
    }

    @Test
    fun `a saved open flag beats the empty default in both directions`() {
        // empty card (defaultOpen=false) the viewer opened stays open ...
        val opened = render("panelopen-closed", mapOf("panelStates" to mapOf("p10" to PanelState(open = true))))
        assertContains(opened, """aria-expanded="true"""")
        assertFalse(opened.contains(""" hidden="hidden""""), opened)
        // ... and a full card (defaultOpen=true) the viewer closed stays closed.
        val closed = render("panelview-plain", mapOf("panelStates" to mapOf("p12" to PanelState(open = false))))
        assertContains(closed, """aria-expanded="false"""")
        assertContains(closed, """<div id="p12-body" data-panel-body class="${BODY}" hidden="hidden">""")
    }

    @Test
    fun `panelview marks an advanced panel and carries its item count`() {
        val html = render("panelview-advanced")
        assertContains(html, "data-oconeco-advanced=\"true\"")
        assertContains(html, "data-oconeco-advanced-count=\"2\"")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `an advanced panel with a null count is still marked, with no count attribute (unknown)`() {
        // view-mode.js reads a missing count as "unknown" and counts the panel as "1 more section" in the Basic note.
        val html = render("panelview-advanced-unknown")
        assertContains(html, "data-oconeco-advanced=\"true\"")
        assertFalse(html.contains("data-oconeco-advanced-count"), html)
    }

    @Test
    fun `panelnoun carries the caller's singular and plural words, panelview carries none`() {
        val html = render("panelnoun-advanced")
        assertContains(html, "data-oconeco-advanced-singular=\"status\"")
        assertContains(html, "data-oconeco-advanced-plural=\"statuses\"")
        assertContains(html, "data-oconeco-advanced-count=\"3\"")
        val plain = render("panelview-advanced")
        assertFalse(plain.contains("data-oconeco-advanced-singular"), plain)
        assertFalse(plain.contains("data-oconeco-advanced-plural"), plain)
    }

    @Test
    fun `a panel that is not advanced carries neither advanced attribute`() {
        val html = render("panelview-plain")
        assertFalse(html.contains("data-oconeco-advanced"), html)
    }

    @Test
    fun `panelopen callers are unchanged and never advanced`() {
        assertFalse(render("panelopen-closed").contains("data-oconeco-advanced"))
    }

    @Test
    fun `view-mode defaults to Basic for a new viewer`() {
        val html = render("view-mode")
        assertContains(html, "data-view-mode-id=\"view-mode:question\"")
        assertContains(html, "data-view=\"basic\"")
        assertContains(html, """data-view-option="basic" aria-pressed="true"""")
        assertContains(html, """data-view-option="advanced" aria-pressed="false"""")
        assertContains(html, ">View<")
        assertContains(html, "data-keymap-hint=\"view.toggle\"")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `view-mode renders the saved Advanced choice for its page type only`() {
        val html = render("view-mode", mapOf("panelStates" to mapOf("view-mode:question" to PanelState(view = "advanced"))))
        assertContains(html, "data-view=\"advanced\"")
        assertContains(html, """data-view-option="advanced" aria-pressed="true"""")
        val other = render("view-mode", mapOf("panelStates" to mapOf("view-mode:corpus" to PanelState(view = "advanced"))))
        assertContains(other, "data-view=\"basic\"")
    }

    @Test
    fun `band is a fold target and the five-argument panel has no help card`() {
        val html = render("five")
        assertContains(html, "<div data-panel-band class=\"flex flex-wrap items-center gap-2 px-3 py-1.5 bg-band cursor-pointer hover:bg-surface-2\">")
        assertFalse(html.contains("data-panel-help"), html)
        assertFalse(html.contains("data-hover-card-trigger"), html)
        assertFalse(html.contains("tabindex"), html)
    }

    @Test
    fun `help renders a hover card on the title with text, keys and More, never a title attribute`() {
        val help = com.oconeco.ui.panel.PanelHelp("Background jobs for this corpus.", listOf("z", "Shift+J"), "/docs/jobs")
        val html = render("help-full", mapOf("help" to help))
        assertContains(html, """id="p15-title"""")
        assertContains(html, """data-hover-card-trigger="p15-help"""")
        assertContains(html, """tabindex="0"""")
        assertContains(html, """<div id="p15-help" data-panel-help""")
        // Interactive More link inside the card uses role="group", never role="tooltip" (oconeco-ui#334).
        assertContains(html, """popover="auto" role="group" aria-label="Jobs help"""")
        assertFalse(html.contains("""role="tooltip""""), html)
        assertContains(html, "Background jobs for this corpus.")
        assertContains(html, """<kbd class="font-mono rounded border border-line-strong px-1">z</kbd>""")
        assertContains(html, """<kbd class="font-mono rounded border border-line-strong px-1">Shift+J</kbd>""")
        assertContains(html, """<a href="/docs/jobs" class="text-accent hover:underline">More</a>""")
        assertFalse(html.contains("title=\""), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `help with only text has no keys line and no More link, and null help has no card`() {
        val html = render("help-full", mapOf("help" to com.oconeco.ui.panel.PanelHelp("Just text.")))
        assertContains(html, """popover="auto" role="tooltip"""")
        assertContains(html, "Just text.")
        assertFalse(html.contains("<kbd"), html)
        assertFalse(html.contains(">More<"), html)
        val none = render("help-full")
        assertFalse(none.contains("data-panel-help"), none)
        assertFalse(none.contains("data-hover-card-trigger"), none)
    }

    @Test
    fun `help draws an About button and popover with the three parts and a guide link`() {
        val help = com.oconeco.ui.panel.PanelHelp(
            text = "Short.", moreHref = "/docs/more",
            shows = "Every job.", howToRead = "Red rows failed.", whenToUse = "After a crawl.", guideHref = "/guide/jobs",
        )
        val html = render("help-full", mapOf("help" to help))
        assertContains(html, """data-panel-about-btn""")
        assertContains(html, """popovertarget="p15-about"""")
        assertContains(html, """aria-label="About Jobs"""")
        assertContains(html, """<div id="p15-about" data-panel-about popover="auto" role="dialog"""")
        val about = html.substringAfter("""id="p15-about"""")
        assertTrue(about.indexOf("Every job.") < about.indexOf("Red rows failed."), html)
        assertTrue(about.indexOf("Red rows failed.") < about.indexOf("After a crawl."), html)
        assertContains(html, """<a href="/guide/jobs" class="text-accent hover:underline">Open the guide</a>""")
        assertFalse(html.contains("title=\""), html)
        assertFalse(html.contains("th:"), html)
        assertEquals(8, help.aboutWordCount)
    }

    @Test
    fun `text-only help still has an About popover that falls back to text and More, and no help has no button`() {
        val html = render("help-full", mapOf("help" to com.oconeco.ui.panel.PanelHelp("Just text.", moreHref = "/docs/x")))
        assertContains(html, """popovertarget="p15-about"""")
        assertContains(html, "Just text.")
        assertContains(html, """<a href="/docs/x" class="text-accent hover:underline">Open the guide</a>""")
        assertFalse(html.contains("How to read it"), html)
        val none = render("help-full")
        assertFalse(none.contains("data-panel-about"), none)
        assertFalse(none.contains("popovertarget"), none)
    }

    @Test
    fun `a Map help with only text, keys and moreHref renders hover card and About popover (issue 458)`() {
        val help = mapOf("text" to "Map text.", "keys" to listOf("z"), "moreHref" to "/docs/m")
        val html = render("help-full", mapOf("help" to help))
        assertContains(html, "Map text.")
        assertContains(html, """<kbd class="font-mono rounded border border-line-strong px-1">z</kbd>""")
        assertContains(html, """popovertarget="p15-about"""")
        assertContains(html, """<a href="/docs/m" class="text-accent hover:underline">Open the guide</a>""")
        assertFalse(html.contains("How to read it"), html)
    }

    @Test
    fun `a Map help with only text renders without keys or links (issue 458)`() {
        val html = render("help-full", mapOf("help" to mapOf("text" to "Bare map.")))
        assertContains(html, """popover="auto" role="tooltip"""")
        assertContains(html, "Bare map.")
        assertFalse(html.contains("<kbd"), html)
        assertFalse(html.contains("Open the guide"), html)
    }

    @Test
    fun `a Map help with all About fields uses them (issue 458)`() {
        val help = mapOf("text" to "Short.", "shows" to "Every job.", "howToRead" to "Red failed.",
            "whenToUse" to "After a crawl.", "guideHref" to "/guide/j")
        val html = render("help-full", mapOf("help" to help))
        assertContains(html, "Every job.")
        assertContains(html, "Red failed.")
        assertContains(html, """<a href="/guide/j" class="text-accent hover:underline">Open the guide</a>""")
    }

    @Test
    fun `body is a flex column that a data-fill child fills, and a folded body stays hidden`() {
        val html = render("five")
        assertContains(html, "flex flex-col [&[hidden]]:hidden")
        assertContains(html, "[&>[data-fill]]:flex-1 [&>[data-fill]]:min-h-0")
        val folded = render("five", mapOf("panelStates" to mapOf("p5" to PanelState(open = false))))
        assertContains(folded, """hidden="hidden"""")
    }
}
