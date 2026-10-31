package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class PanelFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String): String =
        engine.process("test/panel-callers", setOf(fragment), Context())
            .replace(Regex("\\s+"), " ")

    @Test
    fun `five-argument panel still renders through panelx`() {
        val html = render("five")
        assertContains(html, """<section id="p5" aria-labelledby="p5-title"""")
        assertContains(html, """<h2 id="p5-title" class="text-sm font-semibold text-ink">Jobs</h2> <div class="ml-auto""")
        assertContains(html, "right-side")
        assertContains(html, "five body")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `panelx puts titleAside right after the title, as direct band children`() {
        val html = render("six")
        assertContains(html, """Content</h2> <span class="badge">RUNNING</span><input type="search" class="flex-1">""")
        assertFalse(html.contains("ml-auto"), "no headerRight wrapper when headerRight is null: $html")
        assertTrue(html.contains("""<div class="px-3"> <p>six body</p>"""), html)
    }
}
