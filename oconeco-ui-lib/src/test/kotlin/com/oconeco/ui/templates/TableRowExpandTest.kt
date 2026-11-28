package com.oconeco.ui.templates

import com.oconeco.ui.table.Cell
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

/** UI policy §5: leading glyph = the only link, click anywhere else expands, "Show all" dialog, details-panel target. */
class TableRowExpandTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun builder() = TableModelBuilder("posts", "/posts")
        .primaryColumn("Title")
        .column("created", "Created", widthRem = 7)
        .rows(listOf(
            TableRow(id = 1, primaryHref = "/posts/1", primaryLabel = "First post",
                cells = mapOf("created" to Cell.text("2026-11-16")), panelHref = "/posts/1/panel"),
            TableRow(id = 2, primaryHref = "/posts/2", primaryLabel = "A question", entityIcon = "question",
                cells = mapOf("created" to Cell.text("2026-11-17"))),
            TableRow(id = 3, primaryHref = null, primaryLabel = "No link"),
        ))
        .page(0, 20, 3, 1, 3)

    private fun render(b: TableModelBuilder): String =
        engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", b.build()) })

    @Test
    fun `the leading glyph is the row's only link and the label is plain text`() {
        val html = render(builder().entityIcon("topic"))
        // one glyph link per row with an href, labelled for screen readers
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
        assertContains(html, "href=\"/posts/1\" data-row-link")
        assertContains(html, "aria-label=\"Open First post\"")
        // the label is not inside a link: no <a> wraps the label span
        assertFalse(Regex("<a[^>]*>\\s*<span class=\"font-medium").containsMatchIn(html), html)
        assertEquals(3, Regex("data-row-label").findAll(html).count(), html)
        // the glyph comes from entity-icons: table default 'topic' (hash lines) and the row override 'question'
        assertContains(html, "x1=\"4\" x2=\"20\" y1=\"9\" y2=\"9\"")
        assertContains(html, "M9.09 9a3 3 0 1 1 5.83 1c0 2-3 3-3 3")
    }

    @Test
    fun `no entity icon falls back to the open arrow`() {
        val html = render(builder())
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
        assertFalse(html.contains("x1=\"4\" x2=\"20\" y1=\"9\" y2=\"9\""), html)
    }

    @Test
    fun `a one-line table expands inline and offers Show all with one dialog`() {
        val html = render(builder())
        assertContains(html, "data-table-expand=\"inline\"")
        assertEquals(3, Regex("data-table-show-all(?!-)").findAll(html).count(), html)
        assertEquals(1, Regex("id=\"posts-show-all\"").findAll(html).count(), html)
        assertContains(html, "[&_*]:min-w-0 [tr[data-expanded=true]_&]:whitespace-normal [tr[data-expanded=true]_&]:max-h-none [tr[data-expanded=true]_&]:line-clamp-5")
        assertContains(html, "data-panel-href=\"/posts/1/panel\"")
    }

    @Test
    fun `a details-panel table loads the panel and has no Show all`() {
        val html = render(builder().detailsPanel("#details"))
        assertContains(html, "data-table-expand=\"panel\"")
        assertContains(html, "data-details-panel-target=\"#details\"")
        assertFalse(html.contains("data-table-show-all"), html)
    }

    @Test
    fun `a wrapRows table has the glyph link but no expansion`() {
        val html = render(builder().wrapRows("multi-line on purpose"))
        assertFalse(html.contains("data-table-expand"), html)
        assertFalse(html.contains("show-all"), html)
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
    }
}
