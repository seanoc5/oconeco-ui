package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

class SourceLabelFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(source: String?, from: String? = null, off: Boolean? = null): String =
        engine.process("test/source-label-callers", setOf("label"), Context().apply {
            setVariable("source", source)
            setVariable("from", from)
            setVariable("off", off)
        }).replace(Regex("\\s+"), " ")

    private fun words(html: String): String =
        Regex("""<span>([^<]*)</span>""").find(html.substringAfter("</svg>"))!!.groupValues[1]

    @Test
    fun `a standard forum passes no source and gets no label at all`() {
        for (source in listOf(null, "", "bogus")) {
            val html = render(source, from = "workspace")
            assertFalse(html.contains("oc-source"), html)
            assertFalse(html.contains("<svg"), html)
        }
    }

    @Test
    fun `a value set on this forum says set here`() {
        val html = render("own")
        assertContains(html, """class="oc-source oc-source-own"""")
        assertContains(html, """data-source="own"""")
        assertEquals("set here", words(html))
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `a tool switched off on this forum says off here`() {
        val html = render("own", off = true)
        assertContains(html, """class="oc-source oc-source-own oc-source-off"""")
        assertEquals("off here", words(html))
    }

    @Test
    fun `an inherited value names where it comes from`() {
        val html = render("inherited", from = "workspace")
        assertContains(html, """class="oc-source oc-source-inherited"""")
        assertContains(html, """data-source="inherited"""")
        assertEquals("from workspace", words(html))
        assertEquals("from FAND-ETL", words(render("inherited", from = "FAND-ETL")))
    }

    @Test
    fun `an inherited off says off in the ancestor, not a bare off`() {
        val html = render("inherited", from = "workspace", off = true)
        assertContains(html, "oc-source-off")
        assertEquals("off in workspace", words(html))
    }

    @Test
    fun `an ancestor the viewer cannot read is not named`() {
        assertEquals("from a parent forum", words(render("inherited", from = null)))
        assertEquals("off in a parent forum", words(render("inherited", from = null, off = true)))
    }

    @Test
    fun `the glyph is decoration and the word is the accessible name`() {
        for (html in listOf(render("own"), render("inherited", "workspace"), render("own", off = true))) {
            assertContains(html, """aria-hidden="true"""")
            assertEquals(1, Regex("<svg").findAll(html).count())
        }
    }

    @Test
    fun `the off state changes the glyph, not only the colour`() {
        fun paths(html: String) = Regex("""<path[^>]*>""").findAll(html).map { it.value }.toList()
        val own = paths(render("own"))
        val ownOff = paths(render("own", off = true))
        val inherited = paths(render("inherited", from = "workspace"))
        val inheritedOff = paths(render("inherited", from = "workspace", off = true))
        for (p in listOf(own, ownOff, inherited, inheritedOff)) assertEquals(1, p.size)
        // all four states draw four different glyphs; inherited-off must not reuse the inherited-on arrow
        assertEquals(4, setOf(own, ownOff, inherited, inheritedOff).size)
    }

    @Test
    fun `a forum label containing markup is escaped`() {
        val html = render("inherited", from = "<b>x</b>")
        assertFalse(html.contains("<b>"), html)
        assertContains(html, "&lt;b&gt;x&lt;/b&gt;")
    }
}
