package com.oconeco.ui.templates

import com.oconeco.ui.header.HeaderPin
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

class HeaderPinFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(current: String, fragment: String = "withUrl"): String =
        engine.process("test/header-pin-callers", setOf(fragment), Context().apply {
            setVariable("options", HeaderPin.entries)
            setVariable("current", current)
        }).replace(Regex("\\s+"), " ")

    @Test
    fun `one radio per variant, all named headerPin and wired to the script`() {
        val html = render("always")
        for (id in listOf("always", "scroll", "large")) {
            assertContains(html, """name="headerPin" data-header-pin class="mt-0.5" value="$id"""")
        }
        assertEquals(3, Regex("""<input type="radio"""").findAll(html).count())
        assertContains(html, "Always pinned")
        assertContains(html, "Scrolls away")
        assertContains(html, "Pinned on large")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `only the current variant is checked`() {
        val html = render("scroll")
        assertEquals(1, Regex("""\schecked(=|\s|>)""").findAll(html).count(), html)
        assertContains(Regex("""<input[^>]*value="scroll"[^>]*>""").find(html)!!.value, "checked")
    }

    @Test
    fun `a persist url makes the change post with htmx and swap nothing`() {
        val form = Regex("""<form[^>]*>""").find(render("always"))!!.value
        assertContains(form, """hx-post="/settings/header-pin"""")
        assertContains(form, """hx-trigger="change"""")
        assertContains(form, """hx-swap="none"""")
    }

    @Test
    fun `without a persist url the form carries no htmx attributes`() {
        val form = Regex("""<form[^>]*>""").find(render("always", "noUrl"))!!.value
        assertFalse(form.contains("hx-"), form)
    }
}
