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
import kotlin.test.assertFalse

/**
 * Primary column width (issue #507): a percentage is the preferred width, a rem value the floor, and the
 * per-column first sort direction. The browser side (a `<th>` min-width is ignored under `table-layout:fixed`)
 * is measured in tests/js/specs/table-primary-width.spec.js.
 */
class TablePrimaryWidthFloorTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(
        percent: Int? = null,
        minRem: Int? = null,
        wrap: Boolean = false,
        sortField: String? = null,
        sortDir: String = "asc",
        configure: TableModelBuilder.() -> Unit = {},
    ): String {
        val b = TableModelBuilder("forums", "/forums")
            .primaryColumn("Name", sortKey = "name")
            .column("count", "Posts", sortable = true, widthRem = 6)
            .rows(listOf(TableRow(id = 1, primaryHref = "/forums/1", primaryLabel = "A forum", cells = mapOf("count" to Cell.text("3")))))
            .page(0, 20, 1, 1, 1)
        if (percent != null) b.primaryColumnWidthPercent(percent)
        if (minRem != null) b.primaryColumnMinWidth(minRem)
        if (wrap) b.wrapRows("wrapping on purpose")
        if (sortField != null) b.sort(sortField, sortDir)
        b.configure()
        val table = b.build()
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
    }

    private fun tableTag(html: String) = Regex("<table[^>]*>").find(html)!!.value
    private fun primaryTh(html: String) = Regex("<th class=\"px-3 py-1 text-left[^>]*>").find(html)!!.value

    // --- wrapped (`table-layout:fixed`) rendering -------------------------------------------------

    @Test
    fun `fixed layout, percentage alone, is unchanged`() {
        val html = render(percent = 50, wrap = true)
        assertContains(tableTag(html), "style=\"table-layout:fixed;\"")
        assertContains(primaryTh(html), "style=\"width:50%;\"")
        assertFalse(tableTag(html).contains("min-width"), html)
    }

    @Test
    fun `fixed layout, minimum alone, is unchanged`() {
        val html = render(minRem = 20, wrap = true)
        assertFalse(tableTag(html).contains("table-layout"), html)
        assertContains(primaryTh(html), "style=\"min-width:20rem;\"")
    }

    @Test
    fun `fixed layout, both, keeps the percentage and puts the floor on the table`() {
        val html = render(percent = 50, minRem = 20, wrap = true)
        // 20rem floor at 50% needs a 40rem table; a <th> min-width would be ignored here
        assertContains(tableTag(html), "style=\"table-layout:fixed; min-width:40rem;\"")
        assertContains(primaryTh(html), "style=\"width:50%;\"")
    }

    @Test
    fun `fixed layout floor rounds up`() {
        assertContains(tableTag(render(percent = 30, minRem = 20, wrap = true)), "min-width:67rem;") // 66.67
    }

    // --- default one-line (auto layout) rendering -------------------------------------------------

    @Test
    fun `one-line, percentage alone, is unchanged`() {
        val html = render(percent = 50)
        assertContains(tableTag(html), "style=\"width:100%;\"")
        assertContains(primaryTh(html), "style=\"width:50%;\"")
    }

    @Test
    fun `one-line, minimum alone, adds the floor to the th`() {
        val html = render(minRem = 20)
        assertContains(primaryTh(html), "style=\"width:100%;min-width:20rem;\"") // nothing else takes a percentage, so 100 - 0
        assertContains(tableTag(html), "style=\"width:100%;\"")
    }

    @Test
    fun `one-line, both, has the percentage and the floor on the th and no table floor`() {
        val html = render(percent = 50, minRem = 20)
        assertContains(primaryTh(html), "style=\"width:50%;min-width:20rem;\"")
        assertFalse(tableTag(html).contains("min-width"), html)
    }

    @Test
    fun `one-line with neither value is unchanged`() {
        val html = render()
        assertContains(primaryTh(html), "style=\"width:100%;\"")
        assertFalse(primaryTh(html).contains("min-width"), html)
    }

    // --- first sort direction ---------------------------------------------------------------------

    @Test
    fun `a column without a first direction starts ascending`() {
        assertContains(render(), "href=\"/forums?sort=count,asc")
    }

    @Test
    fun `a column with first direction desc links desc when unsorted`() {
        val desc = renderFirst("desc")
        assertContains(desc, "sort=count,desc")
        assertContains(desc, "aria-sort=\"none\"")
    }

    private fun renderFirst(dir: String, sortField: String? = null, sortDir: String = "asc"): String {
        val b = TableModelBuilder("forums", "/forums")
            .primaryColumn("Name", sortKey = "name", firstSortDirection = "desc")
            .column("count", "Posts", sortable = true, firstSortDirection = dir)
            .rows(listOf(TableRow(id = 1, primaryHref = "/forums/1", primaryLabel = "A forum", cells = mapOf("count" to Cell.text("3")))))
            .page(0, 20, 1, 1, 1)
        if (sortField != null) b.sort(sortField, sortDir)
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", b.build()) })
    }

    @Test
    fun `the primary column can state a first direction too`() {
        assertContains(renderFirst("asc"), "sort=name,desc")
    }

    @Test
    fun `later clicks toggle and an existing sort wins over the first direction`() {
        // already sorted by count desc: the link flips to asc, not back to the first direction (desc)
        val desc = renderFirst("desc", "count", "desc")
        assertContains(desc, "sort=count,asc")
        assertContains(desc, "aria-sort=\"descending\"")
        // already sorted by count asc: the link flips to desc
        val asc = renderFirst("desc", "count", "asc")
        assertContains(asc, "sort=count,desc")
        assertContains(asc, "aria-sort=\"ascending\"")
        // sorted by another column: count is unsorted, so its first direction applies
        assertContains(renderFirst("desc", "name", "asc"), "sort=count,desc")
    }

    @Test
    fun `an invalid first direction is rejected`() {
        val ex = runCatching { TableModelBuilder("t", "/t").column("c", "C", sortable = true, firstSortDirection = "up") }.exceptionOrNull()
        assertContains(ex!!.message!!, "firstSortDirection")
    }
}
