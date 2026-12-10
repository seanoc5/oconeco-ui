package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** oconeco/working :: indicator (issue #204): hidden shell, one live region for the step only, no colour literals. */
class WorkingFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }

    private fun render(): String =
        engine.process("test/working-callers", setOf("w"), Context()).replace(Regex("\\s+"), " ")

    @Test
    fun `renders a hidden idle shell with the caller's id`() {
        val html = render()
        assertContains(html, """id="ask-working"""")
        assertContains(html, """data-state="idle"""")
        assertContains(html, " hidden>")
        assertContains(html, "data-working-glyph")
        assertContains(html, "data-working-elapsed")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `only the step text is the polite live region, the glyph and the seconds are hidden from screen readers`() {
        val html = render()
        assertEquals(1, Regex("""aria-live="polite"""").findAll(html).count())
        assertContains(html, """data-working-step role="status" aria-live="polite"""")
        assertContains(html, """data-working-glyph aria-hidden="true"""")
        assertContains(html, """data-working-elapsed aria-hidden="true"""")
    }

    @Test
    fun `the Stop button starts hidden (the script shows it when the caller can cancel)`() {
        assertContains(render(), """<button type="button" class="oc-working__stop" data-working-stop hidden>Stop</button>""")
    }

    @Test
    fun `no colour literals or inline styles, so the theme tokens decide`() {
        val html = render()
        assertFalse(html.contains("style="), html)
        assertFalse(Regex("#[0-9a-fA-F]{3,6}\\b").containsMatchIn(html), html)
    }
}
