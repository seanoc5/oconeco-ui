package com.oconeco.ui.templates

import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableRow
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** Issue #284: bulk-action buttons render optional descriptions as hover-card popovers, never browser `title=` attributes. */
class TableBulkActionsRenderTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    @Test
    fun `bulk actions render hover cards only when title is set and never emit a title attribute`() {
        val table = TableModelBuilder("widgets", "/widgets")
            .primaryColumn("Name", sortKey = "name")
            .column("status", "Status")
            .selectable()
            .bulkAction("Archive", "/widgets/archive", undoable = true, title = "Archive all selected rows")
            .bulkAction("Clear tag", "/widgets/clear-tag")
            .rows(listOf(TableRow(id = 1, primaryHref = "/widgets/1", primaryLabel = "One")))
            .page(0, 20, 1, 1, 1)
            .build()

        val html = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
            .replace(Regex("\\s+"), " ")
        val noComments = html.replace(Regex("<!--.*?-->"), "")

        assertFalse(noComments.contains("title="), noComments)
        assertFalse(noComments.contains(" th:"), noComments)
        assertContains(html, """data-bulk-undoable="true" data-hover-card-trigger="widgets-bulk-action-0-card" aria-describedby="widgets-bulk-action-0-card"""")
        assertContains(html, """id="widgets-bulk-action-0-card"""")
        assertContains(html, """popover="auto" role="tooltip">Archive all selected rows</div>""")
        assertFalse(html.contains("widgets-bulk-action-1-card"), html)
    }
}
