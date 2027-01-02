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

/** UI policy §5: the label and the pop-out icon are the links, the leading glyph expands the row, click anywhere else expands, no "Show all" (retired, #181), details-panel target. */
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
    fun `the label is the row's one in-cell link and the leading glyph is the expand button`() {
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
        assertFalse(Regex("<a[^>]*aria-label=\"Open (?!detail page)").containsMatchIn(html), html)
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
        // (+ the narrow pop-out column, since the rows have detail URLs; #195)
        assertEquals(3, Regex("<th ").findAll(html.substringBefore("</thead>")).count(), html)
        // open-but-not-selected row: lighter raised background only, never the accent bar
        val css = javaClass.getResource("/static/oconeco/css/table-rows.css")!!.readText()
        assertContains(html, "class=\"oc-row\"")
        assertContains(css, ".oc-row[data-expanded=true]:not([data-selected=true]) { background-color: var(--row-hover); }")
        assertFalse(html.contains("[&[data-expanded=true]]:shadow-"), html)
        // selected row (178): heavy tint plus the 4px accent bar; hover is the light tint
        assertContains(css, ".oc-row[data-selected=true] { background-color: var(--row-selected); box-shadow: inset 4px 0 0 0 var(--accent); }")
        // UI-GEN-15 (#413): the bold sits on the label itself (it has its own font-medium, which beats a weight inherited from the td);
        // the td carries no weight, so snippets, badges and dates in the cell keep their normal weight
        assertTrue(Regex("<span class=\"font-medium \\[tr\\[data-selected=true\\]_&\\]:font-semibold text-ink\" data-row-label").containsMatchIn(html), html)
        assertFalse(html.contains("<td class=\"[tr[data-selected=true]_&]:font-semibold"), html)
        assertContains(css, ".oc-row:not([data-selected=true]):hover { background-color: var(--row-hover); }")
        // the glyph button points at the row's detail row
        assertContains(html, "aria-controls=\"posts-detail-row-1\"")
        assertContains(html, "colspan=\"3\"") // primary + 1 column + the pop-out column (#195)
    }

    @Test
    fun `no entity icon falls back to a muted chevron, never the diagonal expand icon (178)`() {
        val html = render(builder())
        assertEquals(2, Regex("data-row-link").findAll(html).count(), html)
        assertFalse(html.contains("x1=\"4\" x2=\"20\" y1=\"9\" y2=\"9\""), html)
        assertEquals(2, Regex("data-expand-chevron").findAll(html).count(), html)
        assertContains(html, "class=\"oc-row-chevron\"")
        assertContains(javaClass.getResource("/static/oconeco/css/table-rows.css")!!.readText(), "tr[data-expanded=true] .oc-row-chevron { transform: rotate(90deg); opacity: 1; }")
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
        assertContains(html, "class=\"oc-row-clip flex-1\"")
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

    @Test
    fun `a row with a detail URL gets a pop-out link in a narrow last column, a row without gets none`() {
        val html = render(builder().entityIcon("topic"))
        // two rows have an href: two real links, labelled, each with its own "Open detail page (o)" card
        assertEquals(2, Regex("<a[^>]*data-row-popout").findAll(html).count(), html)
        assertContains(html, "aria-label=\"Open detail page: First post\"")
        assertContains(html, "href=\"/posts/1\"")
        assertEquals(2, Regex("Open detail page \\(o\\)").findAll(html).count(), html)
        assertContains(html, "id=\"posts-popout-1\"")
        // the header cell exists once (sr-only text) and every row has a cell, so columns stay aligned
        assertEquals(1, Regex("<th[^>]*>\\s*<span class=\"sr-only\">Open detail page</span>").findAll(html).count(), html)
        assertEquals(1, Regex("<td[^>]*text-center[^>]*>\\s*</td>").findAll(html).count(), html)
        // default variant is the Box arrow (lucide square-arrow-out-up-right)
        assertContains(html, "M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6")
        // the lib draws no diagonal arrow
        assertFalse(html.contains("\u2197") || html.contains("&#8599;"), html)
    }

    @Test
    fun `a polled row without a detail URL keeps the pop-out cell so it matches the header`() {
        fun cells(html: String) = Regex("<td\\b").findAll(html).count()
        fun poll(b: TableModelBuilder) = engine.process("oconeco/table", setOf("dataRow"),
            Context().apply { val t = b.build(); setVariable("table", t); setVariable("row", t.rows.single()) })
        fun one(row: TableRow) = TableModelBuilder("posts", "/posts").primaryColumn("Title")
            .column("created", "Created", widthRem = 7).rows(listOf(row)).page(0, 20, 1, 1, 1)
        val withUrl = TableRow(id = 1, primaryHref = "/posts/1", primaryLabel = "First", pollHref = "/posts/1/row")
        val noUrl = TableRow(id = 3, primaryHref = null, primaryLabel = "No link", pollHref = "/posts/3/row")
        // the header of a table with the pop-out column has primary + created + pop-out = 3 cells, and a row with a URL renders all 3
        val headerCells = cells(poll(one(withUrl)))
        assertEquals(3, headerCells)
        // inferred from this one row alone, the cell is lost (the bug)
        assertEquals(headerCells - 1, cells(poll(one(noUrl))))
        // pinned to the table's setting: same cell count as the header, the pop-out cell empty
        val pinned = poll(one(noUrl).popoutColumn(true))
        assertEquals(headerCells, cells(pinned))
        assertFalse(pinned.contains("data-row-popout"), pinned)
    }

    @Test
    fun `the poll URL carries the table's pop-out setting and the builder reads it back`() {
        fun table(vararg r: TableRow) = TableModelBuilder("posts", "/posts").primaryColumn("Title")
            .rows(r.toList()).page(0, 20, r.size.toLong(), 1, r.size).build()
        val withUrl = TableRow(id = 1, primaryHref = "/posts/1", primaryLabel = "A", pollHref = "/posts/1/row")
        val noUrl = TableRow(id = 3, primaryHref = null, primaryLabel = "B", pollHref = "/posts/3/row?x=1#f")
        val t = table(withUrl, noUrl)
        assertEquals("/posts/1/row?popout=1", t.pollUrl(withUrl))
        assertEquals("/posts/3/row?x=1&popout=1#f", t.pollUrl(noUrl))
        assertEquals("/posts/3/row?popout=0", table(noUrl.copy(pollHref = "/posts/3/row")).pollUrl(noUrl.copy(pollHref = "/posts/3/row")))
        assertEquals(null, t.pollUrl(withUrl.copy(pollHref = null)))
        // rendered on the row's hx-get, so a polled row asks for the right column count
        val html = engine.process("oconeco/table", setOf("dataRow"),
            Context().apply { setVariable("table", t); setVariable("row", noUrl) })
        assertContains(html, "popout=1")
        // the poll endpoint pins its one-row model from the request parameter
        val polled = TableModelBuilder("posts", "/posts").primaryColumn("Title").rows(listOf(noUrl))
            .page(0, 20, 1, 1, 1).popoutColumnParam("1").build()
        assertEquals(true, polled.hasPopout)
        assertEquals(false, TableModelBuilder("posts", "/posts").primaryColumn("Title").rows(listOf(withUrl))
            .page(0, 20, 1, 1, 1).popoutColumnParam("0").build().hasPopout)
        assertEquals(true, TableModelBuilder("posts", "/posts").primaryColumn("Title").rows(listOf(withUrl))
            .page(0, 20, 1, 1, 1).popoutColumnParam(null).build().hasPopout)
    }

    @Test
    fun `a table with no detail URLs draws no pop-out column`() {
        val b = TableModelBuilder("posts", "/posts").primaryColumn("Title")
            .rows(listOf(TableRow(id = 1, primaryHref = null, primaryLabel = "No link"))).page(0, 20, 1, 1, 1)
        assertFalse(render(b).contains("data-row-popout"))
    }

    @Test
    fun `the ui-kit variants fragment shows Box arrow, Side panel and Corners with Box arrow as default`() {
        val html = engine.process("oconeco/popout", setOf("variants()"), Context())
        assertContains(html, """<h3 class="text-base font-bold text-ink">Row pop-out icon</h3>""")
        for (name in listOf("Box arrow", "Side panel", "Corners")) assertContains(html, name)
        assertContains(html, "data-popout-variant=\"popout-box\"")
        assertContains(html, "(default)")
        assertEquals(1, Regex("\\(default\\)").findAll(html).count(), html)
    }

    @Test
    fun `the details-panel request names its own source so body never gets htmx-request (410)`() {
        val js = javaClass.getResource("/static/oconeco/js/table-expand.js")!!.readText()
        assertTrue(js.contains("{ source: panelSource(targetEl), target: target"), "loadPanel must pass source: panelSource(targetEl), keyed by the panel target")
        assertFalse(Regex("htmx\\.ajax\\('GET', href, \\{ target:").containsMatchIn(js), "an htmx.ajax call without a source falls back to <body>")
    }
}
