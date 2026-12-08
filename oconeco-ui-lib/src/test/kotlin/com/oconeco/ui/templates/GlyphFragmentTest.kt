package com.oconeco.ui.templates

import com.oconeco.ui.table.Cell
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** oconeco/glyph :: cell (issue #179): coloured icon, label in a hover card, never title=. */
class GlyphFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }

    private fun render(cell: Cell): String =
        engine.process("test/glyph-callers", setOf("one"), Context().apply { setVariable("expr", cell.fragment) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `content type glyph has the token colour, a hover card with the label and no title attribute`() {
        val html = render(Cell.contentType("pdf"))
        assertContains(html, "color:var(--type-pdf)")
        assertContains(html, """aria-label="PDF"""")
        assertContains(html, """<span class="sr-only">PDF</span>""")
        assertContains(html, """role="tooltip"""")
        assertContains(html, """data-glyph="pdf"""")
        assertContains(html, "<svg")
        assertFalse(html.contains("title="), html)
        assertFalse(html.contains("th:"), html)
        val id = Regex("""data-hover-card-trigger="([^"]+)"""").find(html)!!.groupValues[1]
        assertContains(html, """id="$id"""")
    }

    @Test
    fun `unknown type renders a neutral dot with its raw name as the label`() {
        val html = render(Cell.contentType("Podcast"))
        assertContains(html, "color:var(--type-other)")
        assertContains(html, """aria-label="Podcast"""")
        assertContains(html, """<circle cx="12" cy="12" r="4"""")
    }
}
