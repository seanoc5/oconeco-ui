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

/** One-line rows (UI policy §5 "Full by default; rows are one line"): the opt-in's markup. */
class TableOneLineRowsTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(oneLine: Boolean): String {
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
        if (oneLine) b.oneLineRows()
        val table: TableModel = b.build()
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
    }

    @Test
    fun `opt-in renders a fixed full-width table with a clip box per cell and one shared card`() {
        val html = render(true)
        assertContains(html, "data-one-line=\"true\"")
        assertContains(html, "style=\"table-layout:fixed;width:100%;\"")
        // primary label line + snippet line + three data cells
        assertEquals(5, Regex("data-hover-card-clip(?!-)").findAll(html).count(), html)
        assertEquals(5, Regex("data-hover-card-trigger=\"posts-clip-card\"").findAll(html).count(), html)
        assertEquals(1, Regex("id=\"posts-clip-card\"").findAll(html).count(), html)
        assertContains(html, "width:25%;")
        assertContains(html, "width:7rem;")
        // maxWidthRem's wrapping is off in one-line mode
        assertFalse(html.contains("overflow-wrap:anywhere"), html)
    }

    @Test
    fun `default rendering is unchanged`() {
        val html = render(false)
        assertFalse(html.contains("data-one-line"), html)
        assertFalse(html.contains("data-hover-card-clip"), html)
        assertFalse(html.contains("clip-card"), html)
        assertFalse(html.contains("table-layout"), html)
        assertContains(html, "max-width:20rem;overflow-wrap:anywhere;")
    }
}
