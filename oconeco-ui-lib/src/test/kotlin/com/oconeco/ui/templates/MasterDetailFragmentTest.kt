package com.oconeco.ui.templates

import com.oconeco.ui.panel.PanelState
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** oconeco/master-detail (issue #273): the placement toggle and the row pattern its comment documents. */
class MasterDetailFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(states: Map<String, PanelState>? = null): String =
        engine.process("test/master-detail-callers", setOf("row"), Context().apply {
            if (states != null) setVariable("panelStates", states)
        }).replace(Regex("\\s+"), " ")

    @Test
    fun `nothing saved renders next-to, the default width and a toggle without aria-pressed`() {
        val html = render()
        assertContains(html, """data-oc-md-placement="next-to"""")
        assertContains(html, """style="--oc-split-start: 55%"""")
        assertContains(html, """data-oc-md-toggle="lens-md"""")
        assertFalse(html.contains("aria-pressed"), html) // the label names the next action; a pressed state would contradict it
        assertContains(html, ">Details below list<")
        assertContains(html, """aria-valuemin="25"""")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `a saved below placement renders on first paint with the toggle naming the way back`() {
        val html = render(mapOf("lens-md" to PanelState(placement = "below", widthPct = 40)))
        assertContains(html, """data-oc-md-placement="below"""")
        assertFalse(html.contains("aria-pressed"), html)
        assertContains(html, ">Details next to list<")
        assertContains(html, """style="--oc-split-start: 40%"""")
        assertContains(html, """aria-valuenow="40"""")
    }

    @Test
    fun `a state saved before placement existed still renders next-to`() {
        val html = render(mapOf("lens-md" to PanelState(widthPct = 60, open = true)))
        assertContains(html, """data-oc-md-placement="next-to"""")
        assertFalse(html.contains("aria-pressed"), html)
    }
}
