package com.oconeco.ui.templates

import com.oconeco.ui.panel.PanelState
import com.oconeco.ui.table.MiniRow
import com.oconeco.ui.table.MiniTableModelBuilder
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** Issue #34: mini-table renders as a panelx card instead of drawing its own band. */
class MiniTablePanelTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(rows: List<MiniRow>, total: Long, vars: Map<String, Any> = emptyMap()): String {
        val table = MiniTableModelBuilder("topics", "/forums/1/topics")
            .heading("Topics").entityIcon("topic")
            .rows(rows).page(0, 8, total, 1, rows.size)
            .build()
        return engine.process("oconeco/mini-table", setOf("mini-table(table)"),
            Context().apply { setVariable("table", table); setVariables(vars) })
            .replace(Regex("\\s+"), " ")
    }

    private val oneRow = listOf(MiniRow(id = 1, primaryLabel = "Hello"))

    @Test
    fun `card is one panel section with the swap-target id, chevron and resizable body`() {
        val html = render(oneRow, 1)
        assertContains(html, """<section id="topics-card" aria-labelledby="topics-card-title"""")
        assertContains(html, "data-panel-toggle")
        assertContains(html, """id="topics-card-body" data-panel-body""")
        assertContains(html, "resize-y overflow-auto min-h-16 max-h-[80vh]")
        assertEquals(1, Regex("""id="topics-card"""").findAll(html).count(), html)
        assertEquals(1, Regex("""<h2""").findAll(html).count(), html)
        assertFalse(html.contains("style=\"max-height"), html)
        assertFalse(html.contains(" th:"), html)
    }

    @Test
    fun `entity icon follows the title and the row count sits in the band`() {
        val html = render(oneRow, 1)
        assertContains(html, "text-ent-discussion")
        assertContains(html, """<span class="text-ink-muted tabular-nums">1</span>""")
        assertContains(html, "Hello")
    }

    @Test
    fun `empty table has no count and keeps the empty message`() {
        val html = render(emptyList(), 0)
        assertFalse(html.contains("""<span class="text-ink-muted tabular-nums">"""), html)
        assertContains(html, "Nothing here yet.")
    }

    @Test
    fun `panelStates keyed by the card id closes the body`() {
        val html = render(oneRow, 1, mapOf("panelStates" to mapOf("topics-card" to PanelState(false, null))))
        assertContains(html, """aria-expanded="false"""")
        assertContains(html, """hidden="hidden"""")
    }

    @Test
    fun `renders icon, count and body when another template calls the fragment`() {
        val table = MiniTableModelBuilder("topics", "/forums/1/topics")
            .heading("Topics").entityIcon("topic")
            .rows(oneRow).page(0, 8, 1, 1, 1)
            .build()
        val html = engine.process("test/mini-table-callers", setOf("topics"),
            Context().apply { setVariable("table", table) })
            .replace(Regex("\\s+"), " ")
        assertContains(html, """<section id="topics-card"""")
        assertContains(html, "text-ent-discussion")
        assertContains(html, """<span class="text-ink-muted tabular-nums">1</span>""")
        assertContains(html, "Hello")
        assertContains(html, """id="topics-card-body" data-panel-body""")
    }
}
