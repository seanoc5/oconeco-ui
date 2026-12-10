package com.oconeco.ui.templates

import com.oconeco.ui.table.Cell
import com.oconeco.ui.table.TableModel
import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableRow
import com.oconeco.ui.table.TreeRows
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Tree-table mode (issue #106): builder rules, the ancestor-keeping helper, and the rendered markup. */
class TableTreeTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun row(id: Int, label: String, depth: Int, parentId: Int? = null, docs: String = "1") =
        TableRow(id = id, primaryLabel = label, primaryHref = "/f/$id", depth = depth, parentId = parentId,
            cells = mapOf("docs" to Cell.text(docs)))

    /**
     * Root(1)            level 1, parent
     *   Alpha(2)         level 2, parent
     *     Leaf(3)        level 3, leaf
     *   Beta(4)          level 2, leaf
     * Solo(5)            level 1, leaf
     */
    private val rows = listOf(
        row(1, "Root", 0),
        row(2, "Alpha", 1, 1),
        row(3, "Leaf", 2, 2),
        row(4, "Beta", 1, 1),
        row(5, "Solo", 0),
    )

    private fun builder(r: List<TableRow> = rows) = TableModelBuilder("forums", "/forums")
        .primaryColumn("Name", sortKey = "name")
        .column("docs", "Docs", sortable = true)
        .rows(r)
        .page(0, 25, r.size.toLong(), 3, r.size)

    private fun render(table: TableModel): String =
        engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })

    private fun tr(html: String, id: Int): String =
        Regex("<tr[^>]*id=\"forums-row-$id\"[^>]*>").find(html)?.value ?: error("no row $id in $html")

    @Test
    fun `three levels render aria levels, toggles on parents only, and default expansion to depth 1`() {
        val html = render(builder().tree().build())
        assertContains(html, "role=\"treegrid\"")
        assertContains(html, "data-table-tree=\"true\"")
        assertEquals("2", Regex("aria-level=\"(\\d)\"").find(tr(html, 2))!!.groupValues[1])
        assertEquals("3", Regex("aria-level=\"(\\d)\"").find(tr(html, 3))!!.groupValues[1])
        // roots are open, so depth-1 rows show; Alpha (depth 1) starts closed, so its child hides
        assertContains(tr(html, 1), "aria-expanded=\"true\"")
        assertContains(tr(html, 2), "aria-expanded=\"false\"")
        assertFalse(tr(html, 2).contains("hidden"), tr(html, 2))
        assertContains(tr(html, 3), "hidden")
        assertFalse(tr(html, 3).contains("aria-expanded"), "a leaf has no aria-expanded")
        assertFalse(tr(html, 5).contains("aria-expanded"), "a leaf root has no aria-expanded")
        assertContains(tr(html, 2), "data-tree-parent=\"1\"")
        assertFalse(tr(html, 1).contains("data-tree-parent"))
        // 3 parents? Root and Alpha only -> 2 toggles; 3 leaves -> 3 spacers (same-width, so labels line up)
        assertEquals(2, Regex("data-tree-toggle").findAll(html).count(), html)
        assertEquals(3, Regex("data-tree-spacer").findAll(html).count(), html)
        assertContains(html, "width:2rem;") // Leaf's indent: depth 2
        assertContains(html, "data-tree-count")
        assertContains(html, "(2)") // Root has 2 children
    }

    @Test
    fun `tree turns off sort links and the pager and says why`() {
        val html = render(builder().tree().build())
        assertFalse(html.contains("aria-sort"), html)
        assertFalse(html.contains("sort=docs"), html)
        assertFalse(html.contains("data-pager"), html)
        assertFalse(html.contains("Showing"), html)
        assertContains(html, "data-tree-note")
        assertContains(html, "never split across pages")
        // while a flat table keeps both
        val flat = render(builder().build())
        assertContains(flat, "aria-sort")
        assertContains(flat, "Showing")
        assertFalse(flat.contains("treegrid"))
        assertFalse(flat.contains("aria-level"))
        assertFalse(flat.contains("data-tree"))
    }

    @Test
    fun `expandToDepth, per-row expanded and expandAncestorsOf set the first-render state`() {
        val collapsed = builder().tree(expandToDepth = 0).build()
        assertTrue(collapsed.treeStates.getValue(2).hidden)
        assertFalse(collapsed.treeStates.getValue(1).expanded)

        val deep = builder().tree(expandToDepth = 5).build()
        assertTrue(deep.treeStates.values.none { it.hidden })
        assertTrue(deep.treeStates.getValue(2).expanded)

        val forced = builder(rows.map { if (it.id == 1) it.copy(expanded = false) else it }).tree(expandToDepth = 5).build()
        assertTrue(forced.treeStates.getValue(2).hidden, "a collapsed root hides its subtree")
        assertTrue(forced.treeStates.getValue(3).hidden)

        val toLeaf = builder().tree(expandToDepth = 0, expandAncestorsOf = setOf(3)).build()
        assertTrue(toLeaf.treeStates.getValue(1).expanded)
        assertTrue(toLeaf.treeStates.getValue(2).expanded)
        assertFalse(toLeaf.treeStates.getValue(3).hidden)
        assertTrue(toLeaf.treeStates.getValue(5).let { !it.hidden && !it.parent })
    }

    @Test
    fun `declared childCount marks a row with unrendered children as a parent`() {
        val t = builder(listOf(row(1, "Lazy", 0).copy(childCount = 7))).tree().build()
        val state = t.treeStates.getValue(1)
        assertTrue(state.parent)
        assertEquals(7, state.childCount)
        assertContains(render(t), "(7)")
    }

    @Test
    fun `rows out of pre-order or with a wrong parentId fail fast`() {
        assertFailsWith<IllegalArgumentException> { builder(listOf(row(1, "Orphan", 1))).tree().build() }
        assertFailsWith<IllegalArgumentException> { builder(listOf(row(1, "A", 0), row(2, "B", 2))).tree().build() }
        assertFailsWith<IllegalArgumentException> { builder(listOf(row(1, "A", 0), row(2, "B", 1, parentId = 9))).tree().build() }
        assertFailsWith<IllegalArgumentException> { builder(listOf(row(1, "A", 0), row(1, "B", 0))).tree().build() }
        // depth is ignored on a flat table
        builder(listOf(row(1, "A", 0), row(2, "B", 3))).build()
    }

    @Test
    fun `a matching parent with a matching child opens, so the child is not hidden`() {
        val kept = TreeRows.keepMatchesWithAncestors(rows) { it.primaryLabel == "Alpha" || it.primaryLabel == "Leaf" }
        assertEquals(listOf(1, 2, 3), kept.map { it.id })
        assertEquals(true, kept[1].expanded) // Alpha matches itself and has a kept child
        val html = render(builder(kept).tree().build())
        assertFalse(tr(html, 3).contains("hidden"), tr(html, 3))
        // a match with no kept descendants is left to the default rule
        assertEquals(null, TreeRows.keepMatchesWithAncestors(rows) { it.primaryLabel == "Alpha" }.last().expanded)
    }

    @Test
    fun `tree cannot be combined with expandable detail rows`() {
        assertFailsWith<IllegalStateException> {
            builder().detailRowFragment("x :: y").expandable().tree().build()
        }
    }

    @Test
    fun `tree plus details panel renders the subtree toggle and the details glyph as two distinct buttons`() {
        val withHref = rows.map { it.copy(panelHref = "/panel/${it.id}") }
        val html = render(builder(withHref).detailsPanel("#details").tree().build())
        assertContains(html, "data-table-expand=\"panel\"")
        fun cell(id: Int) = Regex("<tr[^>]*id=\"forums-row-$id\".*?</tr>", RegexOption.DOT_MATCHES_ALL).find(html)!!.value
        // Root is a parent: both buttons, toggle first, with different labels
        val root = cell(1)
        assertContains(root, "data-tree-toggle")
        assertContains(root, "data-table-expand-toggle")
        assertContains(root, "aria-label=\"Collapse Root\"")
        assertContains(root, "aria-label=\"Details: Root\"")
        assertTrue(root.indexOf("data-tree-toggle") < root.indexOf("data-table-expand-toggle"), "toggle sits left of the glyph")
        // the two attributes live on different elements
        val buttons = Regex("<button[^>]*>").findAll(root).map { it.value }.toList()
        assertEquals(2, buttons.size, root)
        assertEquals(1, buttons.count { it.contains("data-tree-toggle") })
        assertEquals(1, buttons.count { it.contains("data-table-expand-toggle") })
        assertFalse(buttons.first { it.contains("data-tree-toggle") }.contains("data-table-expand-toggle"))
        // a leaf has the spacer and the glyph, but no subtree toggle
        val leaf = cell(5)
        assertFalse(leaf.contains("data-tree-toggle"), leaf)
        assertContains(leaf, "data-tree-spacer")
        assertContains(leaf, "aria-label=\"Details: Solo\"")
    }

    @Test
    fun `tree fails fast when the page total exceeds the rows rendered`() {
        val e = assertFailsWith<IllegalStateException> {
            builder().page(0, rows.size, rows.size + 5L, 2, rows.size).tree().build()
        }
        assertTrue(e.message!!.contains("totalElements"))
    }

    @Test
    fun `tree builds when every row fits the page total`() {
        val t = builder().tree().build()
        assertEquals(rows.size.toLong(), t.page.totalElements)
    }

    @Test
    fun `tree rejects a row with pollHref`() {
        val polled = rows.map { if (it.id == 2) it.copy(pollHref = "/f/2/row") else it }
        val e = assertFailsWith<IllegalStateException> { builder(polled).tree().build() }
        assertTrue(e.message!!.contains("pollHref"))
    }

    @Test
    fun `keepMatchesWithAncestors keeps a matching descendant's whole ancestor chain and opens it`() {
        val kept = TreeRows.keepMatchesWithAncestors(rows) { it.primaryLabel == "Leaf" }
        assertEquals(listOf(1, 2, 3), kept.map { it.id })
        assertEquals(listOf(true, true, null), kept.map { it.expanded })
        assertEquals(2, kept[0].childCount, "ancestors keep their true child count, not the filtered one")
        val html = render(builder(kept).tree().build())
        assertFalse(tr(html, 3).contains("hidden"), "the match is visible")
        assertContains(tr(html, 2), "aria-expanded=\"true\"")
        assertFalse(html.contains("forums-row-4"), "non-matching siblings are gone")
        assertEquals(emptyList(), TreeRows.keepMatchesWithAncestors(rows) { false })
    }

    @Test
    fun `tree table the page expands itself, no entityIcon means no leading glyph, no fake expand glyph (issue 176)`() {
        // The corpusminder forums case: a detail fragment without expandable() leaves expandMode null.
        val html = render(builder().detailRowFragment("test/table-detail :: detail").tree().build())
        assertFalse(html.contains("<button type=\"button\" data-table-expand-toggle"), html)
        assertFalse(html.contains("<button type=\"button\" data-table-show-all"), html)
        assertFalse(html.contains("data-table-show-all-dialog"), html)
        assertFalse(html.contains(">Show all"), html)
        // the only icons are the pop-out links' (#195), one per linked row; no expand glyph
        assertEquals(Regex("data-row-popout").findAll(html).count(), Regex("<svg").findAll(html).count(), "no fake expand glyph: $html")
    }

    @Test
    fun `tree table the page expands itself, with an entityIcon draws that icon`() {
        val html = render(builder().entityIcon("forum").detailRowFragment("test/table-detail :: detail").tree().build())
        assertTrue(html.contains("<svg"), html)
        assertFalse(html.contains("<button type=\"button\" data-table-expand-toggle"), html)
        assertFalse(html.contains(">Show all"), html)
    }

    @Test
    fun `column title renders a hover card, not a title attribute, and rows hover visibly (issue 176)`() {
        val html = render(
            TableModelBuilder("forums", "/forums").primaryColumn("Name")
                .column("docs", "Docs", title = "Documents in this forum")
                .rows(listOf(TableRow(id = 9, primaryLabel = "Bare", primaryHref = null))).page(0, 25, 1, 1, 1).build()
        )
        assertFalse(Regex("<th[^>]*title=").containsMatchIn(html), html)
        assertContains(html, "data-hover-card-trigger=\"forums-colhelp-docs\"")
        assertContains(html, "id=\"forums-colhelp-docs\"")
        assertContains(html, "Documents in this forum")
        assertContains(html, "hover]:bg-row-hover")
        assertFalse(html.contains("hover:bg-accent/10"), "row hover now uses the --row-hover token")
        assertContains(html, "cell-empty") // rows lack a 'docs' cell -> muted dash
    }

    @Test
    fun `column help trigger sits on a focusable element, never the th (issue 176)`() {
        val html = render(
            TableModelBuilder("forums", "/forums").primaryColumn("Name")
                .column("docs", "Docs", title = "Documents in this forum", sortable = true)
                .column("owner", "Owner", title = "Who owns it")
                .rows(listOf(TableRow(id = 9, primaryLabel = "Bare", primaryHref = null))).page(0, 25, 1, 1, 1).build()
        )
        assertFalse(Regex("<th[^>]*data-hover-card-trigger").containsMatchIn(html), html)
        assertTrue(Regex("<a[^>]*data-hover-card-trigger=\"forums-colhelp-docs\"").containsMatchIn(html), html)
        assertTrue(
            Regex("<span[^>]*tabindex=\"0\"[^>]*data-hover-card-trigger=\"forums-colhelp-owner\"|<span[^>]*data-hover-card-trigger=\"forums-colhelp-owner\"[^>]*tabindex=\"0\"")
                .containsMatchIn(html), html
        )
    }
}
