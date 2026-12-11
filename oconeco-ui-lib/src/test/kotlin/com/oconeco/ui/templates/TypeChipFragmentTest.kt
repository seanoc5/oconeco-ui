package com.oconeco.ui.templates

import com.oconeco.ui.table.Cell
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** oconeco/type-chip and Cell.recordKind (issue #234): icon + label, data-kind for the CSS, neutral for unknown. */
class TypeChipFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }

    private fun render(expr: String): String =
        engine.process("test/type-chip-callers", setOf("one"), Context().apply { setVariable("expr", expr) })
            .replace(Regex("\\s+"), " ")

    private fun render(cell: Cell): String = render(cell.fragment!!)

    @Test
    fun `a place chip carries its kind, family, icon and visible label`() {
        val html = render(Cell.recordKind("forum"))
        assertContains(html, """class="type-chip"""")
        assertContains(html, """data-kind="forum"""")
        assertContains(html, """data-family="place"""")
        assertContains(html, "<svg")
        assertContains(html, "<span>Forum</span>")
        assertFalse(html.contains("title="), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `a content chip is in the content family and uses its own icon`() {
        val html = render(Cell.recordKind("Concept node"))
        assertContains(html, """data-kind="concept"""")
        assertContains(html, """data-family="content"""")
        assertContains(html, "<span>Concept node</span>")
        assertContains(html, """<path d="M9 18h6"/>""") // the lightbulb base
    }

    @Test
    fun `an app alias maps its own key`() {
        val html = render(Cell.recordKind("task", mapOf("task" to "item")))
        assertContains(html, """data-kind="item"""")
        assertContains(html, "<span>Item</span>")
    }

    @Test
    fun `an unknown key is a neutral chip with its raw name and no data-kind`() {
        val html = render(Cell.recordKind("Podcast"))
        assertContains(html, """data-family="neutral"""")
        assertContains(html, "<span>Podcast</span>")
        assertFalse(html.contains("data-kind=\"podcast\""), html)
        assertContains(html, """<circle cx="12" cy="12" r="4"""")
    }

    @Test
    fun `the bare variant has no fill class and the same content`() {
        val html = render("oconeco/type-chip :: bare('term', 'Term', 'content', 'term')")
        assertContains(html, """class="type-chip type-chip-bare"""")
        assertContains(html, """data-kind="term"""")
    }

    @Test
    fun `icon-only is a glyph cell in the kind token with a hover card and sr-only label`() {
        val html = render(Cell.recordKind("question", iconOnly = true))
        assertContains(html, "color:var(--kind-question)")
        assertContains(html, """aria-label="Question"""")
        assertContains(html, """<span class="sr-only">Question</span>""")
        assertContains(html, """role="tooltip"""")
    }

    @Test
    fun `blank renders the muted dash, not a chip`() {
        assertEquals(com.oconeco.ui.table.CellKind.EMPTY, Cell.recordKind(" ").kind)
        assertEquals(com.oconeco.ui.table.CellKind.EMPTY, Cell.recordKind(null).kind)
    }

    @Test
    fun `every kind renders with an svg that has paths`() {
        for (key in com.oconeco.ui.kind.RecordKinds.MAP.keys) {
            val html = render(Cell.recordKind(key))
            assertContains(html, """data-kind="$key"""")
            assertContains(html, Regex("<(path|rect|circle|line|polyline)").find(html)!!.value)
        }
    }
}
