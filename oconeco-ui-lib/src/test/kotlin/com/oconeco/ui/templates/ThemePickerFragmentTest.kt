package com.oconeco.ui.templates

import com.oconeco.ui.theme.OconEcoThemes
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

class ThemePickerFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(current: String): String =
        engine.process("test/theme-picker-callers", setOf("picker"), Context().apply {
            setVariable("themes", OconEcoThemes.forApp(OconEcoThemes.CHARCOAL))
            setVariable("current", current)
        }).replace(Regex("\\s+"), " ")

    @Test
    fun `posts the chosen id to the app's endpoint, one button per offered theme`() {
        val html = render("night")
        assertContains(html, """<form method="post" action="/settings/theme"""")
        for (id in listOf("charcoal", "night", "high-contrast", "honey-gold", "paper")) {
            assertContains(html, """name="theme" value="$id"""")
        }
        assertEquals(5, Regex("""name="theme"""").findAll(html).count())
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `the form paints its own surface so the ink colours stay readable on a dark host`() {
        val form = Regex("""<form[^>]*>""").find(render("night"))!!.value
        assertContains(form, "bg-surface")
        assertContains(form, "rounded-md")
        assertContains(form, "py-1")
    }

    @Test
    fun `only the two experimental themes carry the experimental badge`() {
        assertEquals(2, Regex(">experimental<").findAll(render("charcoal")).count())
    }

    @Test
    fun `the current theme is marked for assistive tech`() {
        val html = render("night")
        assertEquals(1, Regex("""aria-current="true"""").findAll(html).count())
        val nightButton = Regex("""<button[^>]*value="night"[^>]*>""").find(html)!!.value
        assertContains(nightButton, """aria-current="true"""")
        assertContains(html, "(current)")
    }
}
