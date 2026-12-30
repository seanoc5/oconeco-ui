package com.oconeco.ui.templates

import org.thymeleaf.context.Context
import org.thymeleaf.spring6.SpringTemplateEngine
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** Renders templates/oconeco/form-kit.html (oconeco-ui#262): the form summary banner and the save-status slot. */
class FormKitFragmentTest {
    private val engine = SpringTemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String) =
        engine.process("test/form-kit-callers", setOf(fragment), Context()).replace(Regex("\\s+"), " ")

    @Test
    fun `summary banner renders hidden and empty for form-validate to fill`() {
        val html = render("summary")
        assertContains(html, """class="ui-form-summary" data-form-summary hidden""")
        assertContains(html, "data-form-summary-title")
        assertContains(html, "data-form-summary-list")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `save status slot is an idle polite live region with a unique id`() {
        val html = render("status")
        assertContains(html, """id="name-save-status"""")
        assertContains(html, """data-state="idle"""")
        assertContains(html, """aria-live="polite"""")
        assertContains(html, """role="status"""")
        assertFalse(html.contains("th:"), html)
    }
}
