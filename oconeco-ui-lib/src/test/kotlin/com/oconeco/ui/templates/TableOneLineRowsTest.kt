package com.oconeco.ui.templates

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
}
