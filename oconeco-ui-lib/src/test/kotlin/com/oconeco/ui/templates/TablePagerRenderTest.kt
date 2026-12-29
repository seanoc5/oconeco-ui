package com.oconeco.ui.templates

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

/** Issue #193: the pager's page-number box, Rows select and link templates, rendered through the real template. */
class TablePagerRenderTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(total: Long, pages: Int, number: Int = 0, size: Int = 20, inPlace: Boolean = false, tree: Boolean = false): String {
        val b = TableModelBuilder("widgets", "/widgets").primaryColumn("Name", sortKey = "name").column("c", "C")
        if (inPlace) b.inPlace()
        if (tree) b.tree()
        b.rows(List(1) { TableRow(id = it, primaryHref = "/widgets/$it", primaryLabel = "One") })
            .sort("name", "asc").page(number, size, total, pages, 1)
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", b.build()) })
    }

    @Test
    fun `a multi-page table has a page box at the top and the bottom, and the Rows select only at the bottom`() {
        val html = render(total = 240, pages = 12, number = 2)
        assertEquals(2, Regex("data-pager-input").findAll(html).count(), html)
        assertEquals(1, Regex("data-pager-size").findAll(html).count(), html)
        assertContains(html, "value=\"3\"")
        assertContains(html, "inputmode=\"numeric\"")
        assertContains(html, "hidden sm:flex") // the select hides below sm
        assertEquals(2, Regex("data-pages=\"12\"").findAll(html).count(), html)
    }

    @Test
    fun `the link templates keep size and sort and carry the page and size tokens`() {
        val html = render(total = 240, pages = 12)
        assertContains(html, "data-page-href=\"/widgets?sort=name,asc&amp;page=__PAGE__&amp;size=20\"")
        assertContains(html, "data-size-href=\"/widgets?sort=name,asc&amp;page=0&amp;size=__SIZE__\"")
    }

    @Test
    fun `an in-place table tells the pager how to swap, a plain one does not`() {
        val inPlace = render(total = 240, pages = 12, inPlace = true)
        assertContains(inPlace, "data-in-place=\"true\"")
        assertContains(inPlace, "data-swap-target=\"#widgets-wrap\"")
        assertContains(inPlace, "hx-push-url=\"true\"")
        assertFalse(render(total = 240, pages = 12).contains("data-in-place"))
    }

    @Test
    fun `a single page keeps plain Page 1 of 1 text and no page box`() {
        val html = render(total = 5, pages = 1)
        assertFalse(html.contains("data-pager-input"), html)
        assertFalse(html.contains("data-pager-size"), html) // 5 rows: nothing to resize
        assertContains(html, "Page ")
    }

    @Test
    fun `the Rows select lists the size options and keeps an off-list deep-link size`() {
        val html = render(total = 240, pages = 3, size = 75)
        assertContains(html, "<option value=\"75\" selected")
        assertContains(html, "<option value=\"10\"")
    }

    @Test
    fun `Previous and Next carry hover cards with the key hints`() {
        val html = render(total = 240, pages = 12, number = 2)
        assertContains(html, "data-keymap-hint=\"table-pager.prev\"")
        assertContains(html, "data-keymap-hint=\"table-pager.next\"")
        assertContains(html, "data-hover-card-trigger=\"widgets-pager-bottom-next-card\"")
    }

    @Test
    fun `a tree table renders no pager controls`() {
        val html = render(total = 1, pages = 1, tree = true)
        assertFalse(html.contains("data-pager-bar"), html)
        assertFalse(html.contains("data-pager-input"), html)
    }

    @Test
    fun `top and bottom pager bars use explicit border-line-strong token (issue 332)`() {
        val html = render(total = 240, pages = 12, number = 1)
        assertContains(html, "border-b border-line-strong rounded-t-lg shrink-0")
        assertContains(html, "border-t border-line-strong rounded-b-lg shrink-0")
    }
}
