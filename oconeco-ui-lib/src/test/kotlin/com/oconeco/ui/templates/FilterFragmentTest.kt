package com.oconeco.ui.templates

import com.oconeco.ui.table.TableModelBuilder
import org.thymeleaf.spring6.SpringTemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Issue #191: oconeco/filters renders a panel whose form applies on change. tests/js/specs/filters.spec.js drives it in a browser. */
class FilterFragmentTest {
    private val engine = SpringTemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, active: Int?): String =
        engine.process("test/filters-callers", setOf(fragment), Context().apply {
            setVariable("table", TableModelBuilder("desk", "/desk").primaryColumn("Name", sortKey = "name").inPlace().build())
            setVariable("active", active)
        }).replace(Regex("\\s+"), " ")

    /** The element's opening tag, from the `<` before [marker] to the next `<` (a class value may hold `>` but never `<`). */
    private fun tag(html: String, marker: String): String {
        val at = html.indexOf(marker)
        check(at >= 0) { "no $marker in $html" }
        return html.substring(html.lastIndexOf('<', at), html.indexOf('<', at).let { if (it < 0) html.length else it })
    }

    @Test
    fun `the form is an htmx GET into the table's swap target with no submit button outside noscript`() {
        val html = render("desk", 0)
        assertContains(html, """id="desk-filters-form" method="get" action="/desk"""")
        assertContains(html, """hx-get="/desk"""")
        assertContains(html, """hx-target="#desk-wrap"""")
        assertContains(html, """hx-indicator="#desk-loading"""")
        assertContains(html, """hx-swap="outerHTML"""")
        assertContains(html, """hx-push-url="true"""")
        assertContains(html, """hx-trigger="filters:apply"""")
        assertContains(html, """data-filters-panel="desk-filters"""")
        assertContains(html, "<noscript><button type=\"submit\"")
        assertFalse(html.replace(Regex("<noscript>.*?</noscript>"), "").contains("type=\"submit\""), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `no active filter means a collapsed panel titled Filters and no Clear button`() {
        val html = render("desk", null)
        assertContains(html, """>Filters</h2>""")
        assertContains(html, """aria-expanded="false"""")
        assertTrue(tag(html, "id=\"desk-filters-body\"").contains("hidden=\"hidden\""), html)
        assertTrue(tag(html, "id=\"desk-filters-body\"").contains("resize-none"), html)
        assertFalse(tag(html, "id=\"desk-filters-body\"").contains("resize-y"), html)
        assertFalse(html.contains("data-fit-viewport"), html)
        assertTrue(tag(html, "data-filters-clear").contains("hidden=\"hidden\""), html)
    }

    @Test
    fun `an active filter opens the panel, shows the count and shows the Clear button`() {
        val html = render("desk", 2)
        assertContains(html, """>Filters (2)</h2>""")
        assertContains(html, """aria-expanded="true"""")
        assertFalse(tag(html, "id=\"desk-filters-body\"").contains("hidden=\"hidden\""), html)
        assertFalse(tag(html, "data-filters-clear").contains("hidden=\"hidden\""), html)
        assertContains(tag(html, "data-filters-clear"), "btn-secondary")
        assertContains(html, "Clear filters")
    }

    @Test
    fun `count renders an out-of-band title update`() {
        val html = render("count", 3)
        assertContains(html, """hx-swap-oob="innerHTML:#desk-filters-title"""")
        assertContains(html, ">Filters (3)</span>")
    }

    @Test
    fun `the documented usage renders each control once, inside the form`() {
        val html = render("desk", 0)
        assertEquals(1, Regex("""name="stage"""").findAll(html).count(), html)
        assertEquals(1, Regex("""name="q"""").findAll(html).count(), html)
        val form = html.substring(html.indexOf("<form"), html.indexOf("</form>"))
        assertContains(form, """name="stage"""")
        assertContains(form, """name="q"""")
    }
    @Test
    fun `the usage comment in the template file stays a comment and leaks no markup`() {
        val html = engine.process("oconeco/filters", Context().apply {
            setVariable("id", "x-filters")
            setVariable("action", "/x")
            setVariable("fields", "test/filters-fields")
            setVariable("table", TableModelBuilder("desk", "/desk").primaryColumn("Name", sortKey = "name").inPlace().build())
            setVariable("activeCount", 0)
        })
        val outsideForm = html.replace(Regex("(?s)<form.*?</form>"), "")
        assertFalse(outsideForm.contains("name=\"stage\""), html)
        assertFalse(outsideForm.contains("name=\"q\""), html)
        assertFalse(outsideForm.contains("<script"), html)
        assertFalse(html.contains("-->".let { "*/$it" }), html)
        assertFalse(outsideForm.replace(Regex("(?s)<!--.*?-->"), "").contains("-->"), html)
        assertFalse(html.contains("USAGE"), html)
    }
}
