package com.oconeco.ui.templates

import com.oconeco.ui.panel.PanelState
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

class SplitFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(vars: Map<String, Any> = emptyMap()): String =
        engine.process("test/split-callers", setOf("row"), Context().apply { setVariables(vars) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `with nothing saved the row and handle use the default`() {
        val html = render()
        assertContains(html, """style="--oc-split-start: 70%"""")
        assertContains(html, """role="separator"""")
        assertContains(html, """aria-orientation="vertical"""")
        assertContains(html, """aria-valuenow="70"""")
        assertContains(html, "data-oc-split-handle")
        assertContains(html, "hidden lg:flex")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `a saved width renders on first paint on both the row and the handle`() {
        val html = render(mapOf("panelStates" to mapOf("cols" to PanelState(widthPct = 55))))
        assertContains(html, """style="--oc-split-start: 55%"""")
        assertContains(html, """aria-valuenow="55"""")
    }

    @Test
    fun `a saved panel state without a width still falls back to the default`() {
        val html = render(mapOf("panelStates" to mapOf("cols" to PanelState(open = false))))
        assertContains(html, """style="--oc-split-start: 70%"""")
        assertContains(html, """aria-valuenow="70"""")
    }

    @Test
    fun `a saved collapsed state renders closed on first paint with the handle and toggle agreeing`() {
        val ps = mapOf("panelStates" to mapOf("cols" to PanelState(open = false)))
        val html = render(ps)
        assertContains(html, """data-oc-split-open="false"""")
        assertContains(html, """aria-expanded="false"""")
        val toggle = engine.process("test/split-callers", setOf("toggle"), Context().apply { setVariables(ps) }).replace(Regex("\\s+"), " ")
        assertContains(toggle, """data-oc-split-toggle="cols"""")
        assertFalse(toggle.contains("aria-pressed"), "aria-expanded is the toggle's only state")
        assertFalse(toggle.contains("aria-controls"), "nothing asks apps to provide a rail id")
    }

    @Test
    fun `open by default, with SSR separator bounds and aria-controls`() {
        val html = render()
        assertContains(html, """data-oc-split-open="true"""")
        assertContains(html, """aria-valuemin="30"""")
        assertContains(html, """aria-valuemax="80"""")
        assertContains(html, """aria-controls="cols-start"""")
        assertContains(html, "data-oc-split-chevron")
    }

    @Test
    fun `the toggle shows a badge only for a positive count`() {
        fun toggle(badge: Any?) = engine.process("test/split-callers", setOf("toggle"), Context().apply { setVariable("badge", badge) })
        assertContains(toggle(3), "rounded-full bg-accent-soft")
        assertFalse(toggle(0).contains("bg-accent-soft"))
        assertFalse(toggle(null).contains("bg-accent-soft"))
    }
}
