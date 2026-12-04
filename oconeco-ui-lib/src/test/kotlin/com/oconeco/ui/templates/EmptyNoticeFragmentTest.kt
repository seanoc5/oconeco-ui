package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** oconeco/empty :: notice (issue #130): the error / warning variant beside the plain empty line. */
class EmptyNoticeFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, msg: String): String =
        engine.process("test/empty-callers", setOf(fragment), Context().apply { setVariable("msg", msg) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `error is an alert with a word, a glyph and a Retry that swaps the section`() {
        val html = render("error", "Could not load the forums.")
        assertContains(html, """role="alert"""")
        assertContains(html, "text-bad")
        assertContains(html, "Error:")
        assertContains(html, "<svg")
        assertContains(html, "Could not load the forums.")
        assertContains(html, """hx-get="/forums/1/feed"""")
        assertContains(html, """hx-target="#feed"""")
        assertContains(html, ">Retry<")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `warn is a status line with a link action and no button`() {
        val html = render("warn", "Too many rules to combine.")
        assertContains(html, """role="status"""")
        assertContains(html, "text-warn")
        assertContains(html, "Warning:")
        assertContains(html, """href="/forums/1/settings#goggles"""")
        assertFalse(html.contains("<button"), html)
        assertFalse(html.contains("text-bad"), html)
    }

    @Test
    fun `no action pair means no link and no button`() {
        val html = render("bare", "Nothing to do.")
        assertFalse(html.contains("<a "), html)
        assertFalse(html.contains("<button"), html)
    }

    @Test
    fun `the message is escaped`() {
        val html = render("error", "<b>x</b>")
        assertContains(html, "&lt;b&gt;x&lt;/b&gt;")
        assertFalse(html.contains("<b>x"), html)
    }

    @Test
    fun `plain empty is untouched - no role, no tone`() {
        val html = render("plain", "No topics yet.")
        assertFalse(html.contains("role="), html)
        assertContains(html, """href="/topics/new"""")
        assertContains(html, "<kbd")
    }
}
