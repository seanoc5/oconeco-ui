package com.oconeco.ui.templates

import com.oconeco.ui.panel.PanelHelp
import com.oconeco.ui.panel.PanelOptions
import org.thymeleaf.context.Context
import org.thymeleaf.spring6.SpringTemplateEngine
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull

/**
 * `oconeco/panel :: box(id, title, body, opts)` and `boxslots` (oconeco-ui#344). The contract is that a box
 * call renders exactly what the equivalent long panelfit / panel call renders, so every old caller can move
 * over without a visible change. Runs on the Spring dialect because the inline `opts` map is a SpEL literal.
 */
class PanelBoxFragmentTest {
    private val engine = SpringTemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, vars: Map<String, Any> = emptyMap()): String =
        engine.process("test/panel-box", setOf(fragment), Context().apply { setVariables(vars) })
            .replace(Regex("\\s+"), " ")

    private fun assertSame(boxFragment: String, oldFragment: String, vars: Map<String, Any> = emptyMap()): String {
        val box = render(boxFragment, vars)
        assertContains(box, "<section id=", message = box)
        assertFalse(box.contains("th:"), box)
        assertEquals(render(oldFragment, vars), box)
        return box
    }

    @Test
    fun `null opts renders the same as the long chain with every option left null`() {
        val html = assertSame("plain-box", "plain-old")
        assertContains(html, """<h2 id="b1-title"""")
        assertContains(html, """data-fit-viewport="true"""")
        assertContains(html, "resize-y overflow-auto")
    }

    @Test
    fun `an empty map is the same as null opts`() {
        assertEquals(render("plain-box"), render("empty-map-box"))
    }

    @Test
    fun `an inline map sets open, resizable, fit, level, classes and advanced fields`() {
        val html = assertSame("inline-box", "inline-old")
        assertContains(html, """<h3 id="b2-title"""")
        assertContains(html, """aria-expanded="false"""")
        assertContains(html, "resize-none px-3")
        assertContains(html, """oc-origin-source""")
        assertContains(html, """data-oconeco-advanced="true" data-oconeco-advanced-count="2" data-oconeco-advanced-singular="row" data-oconeco-advanced-plural="rows"""")
        assertFalse(html.contains("data-fit-viewport"), html)
    }

    @Test
    fun `a PanelOptions object gives the same HTML as the inline map`() {
        val opts = PanelOptions(
            open = false, resizable = false, fit = false, headingLevel = "h3", bodyClass = "px-3",
            cueClass = "oc-origin-source", advanced = true, advancedCount = 2, itemSingular = "row", itemPlural = "rows",
        )
        assertEquals(render("inline-box"), render("object-box", mapOf("opts" to opts)))
    }

    @Test
    fun `help in opts draws the hover card and About button`() {
        val help = PanelHelp("Background jobs.", listOf("z"), "/docs/jobs", shows = "Every job.")
        val html = assertSame("help-box", "help-old", mapOf("help" to help))
        assertContains(html, """data-panel-about-btn""")
        assertContains(html, "Background jobs.")
    }

    // Issue 458: PanelFragmentTest uses plain Thymeleaf (OGNL), where a missing Map key is null. Only the Spring
    // engine (SpEL) throws EL1008E on `help.shows` for a Map, so the regression must be pinned here.
    @Test
    fun `a text-only Map help renders on the Spring engine (issue 458)`() {
        val html = render("help-box", mapOf("help" to mapOf("text" to "Bare map.")))
        assertContains(html, "data-panel-about-btn")
        assertContains(html, "Bare map.")
        assertFalse(html.contains("<kbd"), html)
        assertFalse(html.contains("Open the guide"), html)
    }

    @Test
    fun `a Map help with text, keys and moreHref renders on the Spring engine (issue 458)`() {
        val help = mapOf("text" to "Map text.", "keys" to listOf("z"), "moreHref" to "/docs/m")
        val html = render("help-box", mapOf("help" to help))
        assertContains(html, "Map text.")
        assertContains(html, """<kbd class="font-mono rounded border border-line-strong px-1">z</kbd>""")
        assertContains(html, """<a href="/docs/m" class="text-accent hover:underline">Open the guide</a>""")
    }

    @Test
    fun `boxslots carries headerRight and titleAside like the long chain`() {
        val html = assertSame("slots-box", "slots-old")
        assertContains(html, "right-side")
        assertContains(html, "aside-side")
    }

    @Test
    fun `a bodyClass that sets its own resize is kept and no resize-none is added`() {
        val html = assertSame("resize-class-box", "resize-class-old")
        assertFalse(html.contains("resize-none"), html)
    }

    @Test
    fun `PanelOptions leaves unset options out and its keys list covers every option`() {
        assertEquals(emptyMap(), PanelOptions().toMap())
        assertNull(PanelOptions(open = null)["open"])
        val all = PanelOptions(
            open = true, resizable = true, fit = true, headingLevel = "h2", help = PanelHelp("x"), bodyClass = "a",
            cueClass = "b", advanced = true, advancedCount = 1, itemSingular = "s", itemPlural = "p",
        )
        assertEquals(PanelOptions.KEYS, all.keys.toList())
    }
}
