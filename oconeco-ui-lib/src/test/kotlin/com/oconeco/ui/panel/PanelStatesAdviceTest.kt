package com.oconeco.ui.panel

import com.oconeco.ui.table.MiniRow
import com.oconeco.ui.table.MiniTableModelBuilder
import org.springframework.mock.web.MockHttpServletRequest
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** Issue #45: swap endpoints get `panelStates` from the advice, so a swapped card stays collapsed. */
class PanelStatesAdviceTest {
    private val saved = mapOf("topics-card" to PanelState(open = false, heightPx = 200))
    private val advice = PanelStatesAdvice { saved }
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }

    private fun htmx(value: String? = "true") = MockHttpServletRequest().apply {
        if (value != null) addHeader("HX-Request", value)
    }

    private fun renderSwap(states: Map<String, PanelState>): String {
        val table = MiniTableModelBuilder("topics", "/forums/1/topics")
            .heading("Topics").entityIcon("topic")
            .rows(listOf(MiniRow(id = 1, primaryLabel = "Hello"))).page(0, 8, 1, 1, 1).build()
        return engine.process("oconeco/mini-table", setOf("mini-table(table)"),
            Context().apply { setVariable("table", table); setVariable("panelStates", states) })
            .replace(Regex("\\s+"), " ")
    }

    @Test
    fun `htmx request gets the viewer's states`() {
        assertEquals(saved, advice.panelStates(htmx()))
    }

    @Test
    fun `plain request gets an empty map so the controller's own attribute wins`() {
        assertEquals(emptyMap(), advice.panelStates(htmx(null)))
        assertEquals(emptyMap(), advice.panelStates(htmx("false")))
    }

    @Test
    fun `a failing lookup gives an empty map instead of an exception`() {
        val failing = PanelStatesAdvice { throw IllegalStateException("db down") }
        assertEquals(emptyMap(), failing.panelStates(htmx()))
    }

    @Test
    fun `a swapped card keeps its collapsed state`() {
        val html = renderSwap(advice.panelStates(htmx()))
        assertContains(html, """aria-expanded="false"""")
        assertContains(html, """hidden="hidden"""")
    }

    @Test
    fun `without the advice the swapped card snaps back open`() {
        val html = renderSwap(emptyMap())
        assertFalse(html.contains("""aria-expanded="false""""), html)
    }
}
