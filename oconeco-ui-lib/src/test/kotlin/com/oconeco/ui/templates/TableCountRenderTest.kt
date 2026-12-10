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

/** Issue #102: item count at the bottom always, at the top per the rule; rendered through the real template. */
class TableCountRenderTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(columns: Int, total: Long, pages: Int, topCount: Boolean? = null, error: String? = null): String {
        val b = TableModelBuilder("widgets", "/widgets").primaryColumn("Name", sortKey = "name").topCount(topCount)
        repeat(columns - 1) { b.column("c$it", "Col $it") }
        if (error != null) b.error(error)
        val shown = if (total == 0L) 0 else 1
        b.rows(List(shown) { TableRow(id = it, primaryHref = "/widgets/$it", primaryLabel = "One") })
            .sort("name", "asc").page(0, 20, total, pages, shown)
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", b.build()) })
    }

    private fun countBlock(html: String, position: String): String? =
        Regex("<div[^>]*data-table-count=\"$position\".*?(?=<div class=\"flex items-center gap-3\"|<div class=\"flex items-center gap-2\"|</div>\\s*</div>|$)", RegexOption.DOT_MATCHES_ALL)
            .find(html)?.value

    @Test
    fun `six columns show the top count only from xl up, bottom always`() {
        val html = render(columns = 6, total = 312, pages = 16)
        assertContains(countBlock(html, "top")!!, "hidden xl:inline")
        val bottom = countBlock(html, "bottom")!!
        assertContains(bottom, "312")
        assertFalse(bottom.contains("hidden"), bottom)
    }

    @Test
    fun `five columns hide the top count text but keep top prev-next on several pages`() {
        val html = render(columns = 5, total = 312, pages = 16)
        assertContains(countBlock(html, "top")!!, "class=\"hidden\" data-count-text")
        assertEquals(2, Regex("data-pager=\"next\"").findAll(html).count(), html)
    }

    @Test
    fun `five columns on a single page render no top bar at all, bottom still counts`() {
        val html = render(columns = 5, total = 3, pages = 1)
        assertEquals(null, countBlock(html, "top"), html)
        assertContains(countBlock(html, "bottom")!!, "Showing")
    }

    @Test
    fun `forced on shows the count at every width, forced off drops it even with six columns`() {
        assertFalse(countBlock(render(2, 50, 3, topCount = true), "top")!!.contains("hidden"))
        assertContains(countBlock(render(6, 50, 3, topCount = false), "top")!!, "class=\"hidden\" data-count-text")
    }

    @Test
    fun `a single-page xl table hides the whole top bar below xl, no empty bar`() {
        val html = render(columns = 6, total = 3, pages = 1)
        assertContains(html, "hidden xl:flex items-center")
        assertFalse(html.contains("class=\"flex items-center justify-between px-4 py-2 text-sm bg-surface-2 border-b"), html)
    }

    @Test
    fun `forced on with a single page has no hidden separator or page text`() {
        val top = countBlock(render(columns = 2, total = 3, pages = 1, topCount = true), "top")!!
        assertFalse(top.contains("hidden"), top)
    }

    @Test
    fun `zero results show 0 items at the bottom and no top bar`() {
        val html = render(columns = 6, total = 0, pages = 0)
        assertContains(countBlock(html, "bottom")!!, "0 items")
        assertEquals(null, countBlock(html, "top"), html)
        assertContains(html, "No results.")
    }

    @Test
    fun `an errored table does not say 0 items`() {
        val html = render(columns = 6, total = 0, pages = 0, error = "boom")
        assertFalse(html.contains("0 items"), html)
    }
}
