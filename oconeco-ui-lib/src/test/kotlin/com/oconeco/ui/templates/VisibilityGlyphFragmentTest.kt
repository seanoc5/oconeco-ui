package com.oconeco.ui.templates

import com.oconeco.ui.table.Cell
import com.oconeco.ui.table.CellKind
import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableRow
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** oconeco/visibility :: glyph (issue #166): private/public glyphs, the unknown-state fallback, the Cell helper. */
class VisibilityGlyphFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(state: String?): String =
        engine.process("test/visibility-callers", setOf("one"), Context().apply { setVariable("state", state) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `private is a purple lock with a hover card, aria-label and a sr-only word`() {
        val html = render("PRIVATE")
        assertContains(html, "text-vis-private")
        assertFalse(html.contains("title="), html)
        assertContains(html, """role="tooltip"""")
        val id = Regex("""data-hover-card-trigger="([^"]+)"""").find(html)!!.groupValues[1]
        assertContains(html, """id="$id"""")
        assertContains(html, """popover="auto"""")
        assertContains(html, """aria-label="Private"""")
        assertContains(html, """<span class="sr-only">Private</span>""")
        assertContains(html, """rect width="18" height="11"""") // the lock shape from entity-icons
        assertContains(html, """data-visibility="PRIVATE"""")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `public is a globe in plain ink with no extra colour`() {
        val html = render("PUBLIC")
        assertContains(html, "text-ink")
        assertFalse(html.contains("text-vis-private"), html)
        assertContains(html, """aria-label="Public"""")
        assertContains(html, """<circle cx="12" cy="12" r="10"/>""")
    }

    @Test
    fun `two glyphs on one page get different hover card ids`() {
        val ids = (1..2).map { Regex("""data-hover-card-trigger="([^"]+)"""").find(render("PUBLIC"))!!.groupValues[1] }
        assertEquals(2, ids.toSet().size, ids.toString())
    }

    @Test
    fun `the state matches case-insensitively and ignores padding`() {
        assertContains(render(" private "), """aria-label="Private"""")
    }

    @Test
    fun `an unknown state shows its raw name, muted, escaped, with no glyph`() {
        val html = render("UNLISTED")
        assertContains(html, "text-ink-muted")
        assertContains(html, ">UNLISTED<")
        assertContains(html, """data-visibility="unknown"""")
        assertFalse(html.contains("<svg"), html)
        assertContains(render("<b>x</b>"), "&lt;b&gt;x&lt;/b&gt;")
    }

    @Test
    fun `null and blank render blank (UI-TBL-10)`() {
        for (s in listOf(null, "", "  ")) {
            val html = render(s)
            assertContains(html, """data-visibility="none"""")
            assertFalse(html.contains("<svg"), html)
            assertFalse(html.contains("&mdash;") || html.contains("—"), html)
        }
    }

    @Test
    fun `Cell visibility is a fragment cell and sanitises the state`() {
        val c = Cell.visibility("PRIVATE")
        assertEquals(CellKind.FRAGMENT, c.kind)
        assertEquals("oconeco/visibility :: glyph('PRIVATE')", c.fragment)
        assertEquals("oconeco/visibility :: glyph('')", Cell.visibility(null).fragment)
        assertEquals("oconeco/visibility :: glyph('x_a b_c')", Cell.visibility("x')}__a b__c").fragment)
    }

    @Test
    fun `renders inside a table cell, narrow Vis column, both states and an unknown one`() {
        val table = TableModelBuilder("forums", "/forums")
            .primaryColumn("Forum")
            .column("vis", "Vis", title = "Visibility", widthRem = 4, chooserLabel = "Visibility")
            .rows(listOf("PRIVATE", "PUBLIC", "UNLISTED").mapIndexed { i, st ->
                TableRow(id = i, primaryHref = "/forums/$i", primaryLabel = "F$i", cells = mapOf("vis" to Cell.visibility(st)))
            })
            .page(0, 20, 3, 1, 3)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        assertEquals(1, Regex("""data-visibility="PRIVATE"""").findAll(html).count(), html)
        assertEquals(1, Regex("""data-visibility="PUBLIC"""").findAll(html).count(), html)
        assertEquals(1, Regex("""data-visibility="unknown"""").findAll(html).count(), html)
        assertContains(html, "width:4rem;")
    }
}
