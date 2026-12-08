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
import kotlin.test.assertTrue

/** UI policy §5: the label is the only link, the leading glyph expands the row, click anywhere else expands, no "Show all" (retired, #181), details-panel target. */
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
    fun `the label is the row's only link and the leading glyph is the expand button`() {
        val html = render(builder().entityIcon("topic"))
        // one label link per row with an href
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
        assertContains(html, "href=\"/posts/1\" data-row-link")
        // the link wraps the label text, inside the label span
        assertTrue(Regex("data-row-label[^>]*>\\s*<a[^>]*data-row-link").containsMatchIn(html), html)
        assertEquals(3, Regex("data-row-label").findAll(html).count(), html)
        // every row, linked or not, gets the glyph as an expand button; no leading glyph link remains
        assertEquals(3, Regex("<button[^>]*data-table-expand-toggle").findAll(html).count(), html)
        assertContains(html, "aria-label=\"Details: First post\"")
        assertContains(html, "aria-expanded=\"false\"")
        assertFalse(Regex("<a[^>]*aria-label=\"Open ").containsMatchIn(html), html)
        // the glyph comes from entity-icons: table default 'topic' (hash lines) and the row override 'question'
        assertContains(html, "x1=\"4\" x2=\"20\" y1=\"9\" y2=\"9\"")
        assertContains(html, "M9.09 9a3 3 0 1 1 5.83 1c0 2-3 3-3 3")
    }

    @Test
    fun `no chevron column on an expandable table and the open row has a cue`() {
        val html = render(builder().expandable().detailRowFragment("test/table-detail :: detail"))
        assertFalse(html.contains("table-expand-chevron"), html)
        assertFalse(html.contains("sr-only\">Expand"), html)
        // header: primary + one column; the detail row spans exactly that
        assertEquals(2, Regex("<th ").findAll(html.substringBefore("</thead>")).count(), html)
        // open-but-not-selected row: lighter raised background only, never the accent bar
        assertContains(html, "[&[data-expanded=true]:not([data-selected=true])]:bg-row-hover")
        assertFalse(html.contains("[&[data-expanded=true]]:shadow-"), html)
        // selected row (178): heavy tint plus the 3px accent bar; hover is the light tint
        assertContains(html, "[&[data-selected=true]]:bg-row-selected")
        assertContains(html, "[&[data-selected=true]]:shadow-[inset_3px_0_0_0_var(--accent)]")
        assertContains(html, "[&:not([data-selected=true]):hover]:bg-row-hover")
        // the glyph button points at the row's detail row
        assertContains(html, "aria-controls=\"posts-detail-row-1\"")
        assertContains(html, "colspan=\"2\"")
    }

    @Test
    fun `no entity icon falls back to a muted chevron, never the diagonal expand icon (178)`() {
        val html = render(builder())
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
        assertFalse(html.contains("x1=\"4\" x2=\"20\" y1=\"9\" y2=\"9\""), html)
        assertEquals(2, Regex("data-expand-chevron").findAll(html).count(), html)
        assertContains(html, "[tr[data-expanded=true]_&]:rotate-90")
        assertContains(html, "opacity-60")
        assertFalse(html.contains("points=\"15 3 21 3 21 9\""), html)
        assertFalse(html.contains("x1=\"7\" x2=\"17\" y1=\"17\" y2=\"7\""), html)
    }

    @Test
    fun `a one-line table expands inline with full text and has no Show all button or dialog`() {
        val html = render(builder())
        assertContains(html, "data-table-expand=\"inline\"")
        assertFalse(html.contains("show-all"), html)
        assertFalse(html.contains("Show all"), html)
        assertFalse(html.contains("<dialog"), html)
        assertFalse(html.contains("line-clamp"), "an expanded row shows full text, not five lines: $html")
        assertContains(html, "[&_*]:min-w-0 [tr[data-expanded=true]_&]:whitespace-normal [tr[data-expanded=true]_&]:max-h-[var(--oc-row-max,50vh)] [tr[data-expanded=true]_&]:overflow-y-auto")
        assertContains(html, "data-panel-href=\"/posts/1/panel\"")
    }

    @Test
    fun `the table fills its panel - data-fill root, scrolling wrapper, sticky header, pager kept in view`() {
        val html = render(builder())
        assertContains(html, "id=\"posts-wrap\" data-fill")
        assertContains(html, "overflow-x-auto overflow-y-auto flex-1 min-h-0")
        assertContains(html, "<thead class=\"bg-surface-2 sticky top-0 z-10\">")
        assertContains(html, "rounded-b-lg shrink-0")
    }

    @Test
    fun `the generic expand glyph is marked as a cue only when no entity icon is set`() {
        assertEquals(2, Regex("data-expand-cue=\"true\"").findAll(render(builder())).count())
        assertFalse(render(builder().entityIcon("topic")).contains("data-expand-cue"))
    }

    @Test
    fun `a details-panel table loads the panel and has no Show all`() {
        val html = render(builder().detailsPanel("#details"))
        assertContains(html, "data-table-expand=\"panel\"")
        assertContains(html, "data-details-panel-target=\"#details\"")
        assertFalse(html.contains("data-table-show-all"), html)
    }

    @Test
    fun `a wrapRows table has the label link and a plain glyph but no expansion`() {
        val html = render(builder().wrapRows("multi-line on purpose"))
        assertFalse(html.contains("data-table-expand"), html)
        assertFalse(html.contains("show-all"), html)
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
    }
}
