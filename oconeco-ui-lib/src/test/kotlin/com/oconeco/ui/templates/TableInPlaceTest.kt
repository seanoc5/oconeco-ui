package com.oconeco.ui.templates

import com.oconeco.ui.table.TableModel
import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableRow
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** Issue #8: optional in-place (htmx) sort and paging on the table fragment. */
class TableInPlaceTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(inPlace: Boolean): String {
        val b = TableModelBuilder("widgets", "/widgets")
            .primaryColumn("Name", sortKey = "name")
            .column("size", "Size", sortable = true)
            .rows(listOf(TableRow(id = 1, primaryHref = "/widgets/1", primaryLabel = "One")))
            .sort("name", "asc")
            .page(1, 1, 3, 3, 1)
        if (inPlace) b.inPlace()
        val table: TableModel = b.build()
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
    }

    @Test
    fun `flag on adds hx attributes to sort and pager links`() {
        val html = render(true)
        assertContains(html, "hx-target=\"#widgets-wrap\"")
        assertContains(html, "hx-swap=\"outerHTML\"")
        assertContains(html, "hx-push-url=\"true\"")
        assertContains(html, "hx-get=\"/widgets?")
        // primary sort, one column sort, prev, next on top and bottom pagers: 2 + 2*2 = 6 links
        assertContains(Regex("hx-get=").findAll(html).count().toString(), "6")
    }

    @Test
    fun `flag off leaves plain links`() {
        val html = render(false)
        assertFalse(html.contains("hx-get"), html)
        assertFalse(html.contains("hx-push-url"), html)
    }
}
