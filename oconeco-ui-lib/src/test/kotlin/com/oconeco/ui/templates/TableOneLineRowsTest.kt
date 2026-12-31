package com.oconeco.ui.templates

import com.oconeco.ui.table.BadgeVariant
import com.oconeco.ui.table.Cell
import com.oconeco.ui.table.TableModel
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

/** One-line rows (UI policy §5 "Full by default; rows are one line"): the default markup and the wrapRows opt-out. */
class TableOneLineRowsTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(wrapReason: String? = null): String {
        val b = TableModelBuilder("posts", "/posts")
            .primaryColumn("Title")
            .column("linked", "Linked to", widthPercent = 25)
            .column("created", "Created", widthRem = 7)
            .column("notes", "Notes", maxWidthRem = 20)
            .rows(listOf(TableRow(
                id = 1, primaryHref = "/posts/1", primaryLabel = "A long title",
                primarySnippetHtml = "a <mark>match</mark>",
                cells = mapOf("linked" to Cell.text("Answer to a question"), "created" to Cell.text("2026-11-16"), "notes" to Cell.text("n")),
            )))
            .page(0, 20, 1, 1, 1)
        if (wrapReason != null) b.wrapRows(wrapReason)
        val table: TableModel = b.build()
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
    }

    @Test
    fun `default renders a fixed full-width table with a clip box per cell and one shared card`() {
        val html = render()
        assertContains(html, "data-one-line=\"true\"")
        assertContains(html, "style=\"width:100%;\" data-table-expand=\"inline\" data-one-line=\"true\"")
        // primary label line + snippet line + three data cells
        assertEquals(5, Regex("data-hover-card-clip(?!-)").findAll(html).count(), html)
        assertEquals(5, Regex("data-hover-card-trigger=\"posts-clip-card\"").findAll(html).count(), html)
        assertEquals(1, Regex("id=\"posts-clip-card\"").findAll(html).count(), html)
        assertContains(html, "width:25%;")
        assertContains(html, "width:7rem;min-width:7rem;")
        assertContains(html, "width:75%;") // primary takes what the 25% column leaves
        assertContains(html, "max-width:0;")
        assertContains(html, "style=\"max-width:20rem;\"") // unsized Notes column, capped at its maxWidthRem
        assertFalse(html.contains("max-w-64"), html)
        // maxWidthRem's wrapping is off in one-line mode
        assertFalse(html.contains("overflow-wrap:anywhere"), html)
        assertFalse(html.contains("data-wrap-rows-reason"), html)
    }

    @Test
    fun `wrapRows renders the old wrapping table and records its reason`() {
        val html = render("notes are multi-line on purpose")
        assertContains(html, "data-wrap-rows-reason=\"notes are multi-line on purpose\"")
        assertFalse(html.contains("data-one-line"), html)
        assertFalse(html.contains("data-hover-card-clip"), html)
        assertFalse(html.contains("clip-card"), html)
        assertFalse(html.contains("table-layout"), html)
        assertContains(html, "max-width:20rem;overflow-wrap:anywhere;")
    }

    @Test
    fun `with row actions and a pop-out column the actions cell and the pop-out cell both stay nowrap`() {
        val table = TableModelBuilder("posts", "/posts")
            .primaryColumn("Title")
            .column("created", "Created", widthRem = 7)
            .actionsColumn("Actions", "test/row-actions :: actions")
            .rows(listOf(TableRow(id = 1, primaryHref = "/posts/1", primaryLabel = "A title",
                cells = mapOf("created" to Cell.text("2026-11-16"))) ))
            .page(0, 20, 1, 1, 1)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        // the table-level rule reaches the second-to-last cell (the actions cell, now before the pop-out cell) while skipping detail rows
        assertContains(html, "[&amp;&gt;tbody&gt;tr:not([data-detail])&gt;td:nth-last-child(2)]:whitespace-nowrap")
        assertContains(html, "[&amp;&gt;tbody&gt;tr:not([data-detail])&gt;td:last-child]:whitespace-nowrap")
        // the actions cell is directly followed by the pop-out cell, which is itself nowrap
        assertTrue(Regex("data-cell=\"actions\"[^>]*>.*?</td>\\s*<td[^>]*whitespace-nowrap[^>]*data-cell=\"popout\"", RegexOption.DOT_MATCHES_ALL).containsMatchIn(html), html)
    }

    @Test
    fun `without a pop-out column the last cell is the actions cell and stays nowrap`() {
        val table = TableModelBuilder("posts", "/posts")
            .primaryColumn("Title")
            .actionsColumn("Actions", "test/row-actions :: actions")
            .rows(listOf(TableRow(id = 1, primaryHref = null, primaryLabel = "A title")))
            .page(0, 20, 1, 1, 1)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        assertContains(html, "[&amp;&gt;tbody&gt;tr:not([data-detail])&gt;td:last-child]:whitespace-nowrap")
        assertFalse(html.contains("nth-last-child"), html)
    }

    @Test
    fun `detail rows carry data-detail so the table's last-child nowrap rules skip them`() {
        val table = TableModelBuilder("posts", "/posts")
            .primaryColumn("Title")
            .column("created", "Created", widthRem = 7)
            .expandable()
            .detailRowFragment("test/table-detail :: detail")
            .rows(listOf(
                TableRow(id = 1, primaryHref = "/posts/1", primaryLabel = "First", cells = mapOf("created" to Cell.text("2026-11-16"))),
                TableRow(id = 2, primaryHref = null, primaryLabel = "Second", cells = mapOf("created" to Cell.text("2026-11-17"))),
            ))
            .page(0, 20, 2, 1, 2)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        assertContains(html, "[&amp;&gt;tbody&gt;tr:not([data-detail])&gt;td:nth-last-child(2)]:whitespace-nowrap")
        assertContains(html, "[&amp;&gt;tbody&gt;tr:not([data-detail])&gt;td:last-child]:whitespace-nowrap")
        assertEquals(2, Regex("<tr[^>]*\\sid=\"posts-detail-row-\\d+\"[^>]*\\sdata-detail(?=\\s|\"|=|>)").findAll(html).count(), html)
        assertEquals(0, Regex("<tr[^>]*\\sid=\"posts-row-\\d+\"[^>]*\\sdata-detail(?=\\s|\"|=|>)").findAll(html).count(), html)
    }

    @Test
    fun `rows, cells, chevron and clip boxes carry named classes, not repeated utility lists (#411)`() {
        val rows = (1..48).map { i ->
            TableRow(id = i.toLong(), primaryHref = "/posts/$i", primaryLabel = "Post $i", primarySnippetHtml = "a <mark>match</mark>",
                cells = mapOf("linked" to Cell.text("x"), "created" to Cell.text("2026-11-16"), "notes" to Cell.text("n")))
        }
        val table = TableModelBuilder("posts", "/posts")
            .primaryColumn("Title")
            .column("linked", "Linked to", widthPercent = 25)
            .column("created", "Created", widthRem = 7)
            .column("notes", "Notes", maxWidthRem = 20)
            .rows(rows)
            .page(0, 48, 48, 1, 48)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        // 48 rows x 4 columns rendered 615,314 bytes with the utility lists, 315,781 with named classes and no per-row comments.
        assertTrue(html.toByteArray().size < 340_000, "48-row table is ${html.toByteArray().size} bytes")
        assertEquals(48, Regex("<tr[^>]*class=\"oc-row\"").findAll(html).count(), html)
        assertFalse(html.contains("text-[length:var(--table-fs"), "cell font utilities are repeated per cell")
        assertFalse(html.contains("-my-[var(--cell-py"), "clip utilities are repeated per cell")
        assertFalse(html.contains("[tr[data-expanded=true]_&amp;]"), "chevron or clip variants are repeated per row")
    }

    @Test
    fun `one-line clip boxes borrow cell vertical padding into 1lh so inline badges and record-kind chips keep their borders`() {
        val table = TableModelBuilder("corpora", "/corpora")
            .primaryColumn("Title")
            .column("kind", "Type", widthRem = 8)
            .column("nlp", "NLP", widthRem = 6)
            .rows(listOf(TableRow(
                id = 61,
                primaryHref = "/corpora/61",
                primaryLabel = "Corpus 61",
                primaryBadgesHtml = "<span class=\"badge badge-ok\">EMBEDDED</span>",
                cells = mapOf(
                    "kind" to Cell.recordKind("corpus"),
                    "nlp" to Cell.badge("NLP", BadgeVariant.OK),
                ),
            )))
            .page(0, 20, 1, 1, 1)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        // primary label/badge clip box + two data-column clip boxes all carry the named class oc-row-clip (css/table-rows.css),
        // the clip rules (collapsed-descendant line height, expanded restore) live in table-rows.css and are checked by table-one-line.spec.js
        assertEquals(
            3,
            Regex("class=\"oc-row-clip(?: flex-1)?\"")
                .findAll(html).count(),
            html
        )
        assertContains(html, "class=\"type-chip\"")
        assertContains(html, "class=\"badge badge-ok\"")
    }

    @Test
    fun `custom HTML cells stacking text-sm and text-xs child blocks render inside the collapsed leading-7 clip box`() {
        val table = TableModelBuilder("items", "/items")
            .primaryColumn("Title")
            .column("summary", "Summary")
            .rows(listOf(TableRow(
                id = 7,
                primaryHref = "/items/7",
                primaryLabel = "Item 7",
                cells = mapOf(
                    "summary" to Cell.html("<div class=\"text-sm font-medium\">Line one</div><div class=\"text-xs text-ink-muted\">Line two</div>"),
                ),
            )))
            .page(0, 20, 1, 1, 1)
            .build()
        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        assertContains(html, "<div class=\"text-sm font-medium\">Line one</div><div class=\"text-xs text-ink-muted\">Line two</div>")
        assertContains(html, "class=\"oc-row-clip max-w-64\"")
    }
}
