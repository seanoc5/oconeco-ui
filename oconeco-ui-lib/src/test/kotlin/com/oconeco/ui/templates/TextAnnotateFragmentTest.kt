package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import java.io.File
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** The popover fragment carries every hook text-annotate.js queries, and no app class names or `title=`. */
class TextAnnotateFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private val html: String =
        engine.process("oconeco/text-annotate", setOf("popover"), Context()).replace(Regex("\\s+"), " ")

    @Test
    fun `it is a non-modal labelled dialog on the native popover`() {
        assertContains(html, """id="text-annotate-pop"""")
        assertContains(html, """popover="manual"""")
        assertContains(html, """role="dialog"""")
        assertContains(html, """aria-label="Annotate selected text"""")
        assertContains(html, """aria-describedby="text-annotate-quote"""")
        assertFalse(html.contains("title="), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `it has every hook the script queries`() {
        listOf(
            "data-ta-quote", "data-ta-source", "data-ta-note-form", "data-ta-cancel", "data-ta-status",
            """data-ta-action="BOOST"""", """data-ta-action="BURY"""", """data-ta-action="NOTE"""",
        ).forEach { assertContains(html, it) }
    }

    @Test
    fun `it names no app class, only the library's own`() {
        assertFalse(Regex("""class="[^"]*\bui-""").containsMatchIn(html), html)
    }

    @Test
    fun `the browser spec's fixture has the same hooks as the fragment`() {
        // The Playwright fixture hand-copies this markup (no Spring in a browser test); keep the two in step.
        val fixture = File("../tests/js/fixtures/text-annotate.html").readText()
        Regex("""data-ta-[a-z-]+(="[A-Z]+")?""").findAll(html).map { it.value }.toSet().forEach { assertContains(fixture, it) }
    }
}
