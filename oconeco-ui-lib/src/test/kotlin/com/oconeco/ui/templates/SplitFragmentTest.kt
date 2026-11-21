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
}
