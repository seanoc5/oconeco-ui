package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** oconeco/cause (issue #145): class chip, share bar and coverage strip of the cause-first differences view. */
class CauseFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, vars: Map<String, Any?>): String =
        engine.process("test/cause-callers", setOf(fragment), Context().apply { vars.forEach { (k, v) -> setVariable(k, v) } })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `every class has a glyph and its word`() {
        val words = mapOf("consistency" to "Consistency", "decision" to "Decision", "accepted" to "Accepted", "unexplained" to "Unexplained")
        for ((cls, word) in words) {
            val html = render("chip", mapOf("cls" to cls))
            assertContains(html, "oc-cause-$cls")
            assertContains(html, "<svg")
            assertContains(html, ">$word<")
            assertFalse(html.contains("th:"), html)
        }
    }

    @Test
    fun `an unknown or null class renders nothing`() {
        for (cls in listOf(null, "", "bogus")) {
            val html = render("chip", mapOf("cls" to cls))
            assertFalse(html.contains("oc-cause-chip"), html)
            assertFalse(html.contains("<svg"), html)
        }
    }

    @Test
    fun `share shows the percent text and a bar of that width`() {
        val html = render("share", mapOf("share" to 0.426, "cls" to "decision"))
        assertContains(html, "42.6%")
        assertContains(html, "width:42.60%")
        assertFalse(html.contains("oc-share-unexplained"), html)
    }

    @Test
    fun `a tiny share prints under 0 point 1 and an unexplained share takes the warn fill`() {
        val html = render("share", mapOf("share" to 0.0004, "cls" to "unexplained"))
        assertContains(html, "&lt;0.1%")
        assertContains(html, "oc-share-unexplained")
    }

    @Test
    fun `a null share is a dash with no bar`() {
        val html = render("share", mapOf("share" to null, "cls" to "accepted"))
        assertContains(html, ">-<")
        assertFalse(html.contains("oc-share-bar"), html)
    }

    @Test
    fun `coverage says the numbers in words and keeps a zero unexplained`() {
        val html = render("coverage", mapOf("explained" to 233_000L, "unexplained" to 0L))
        assertContains(html, "233,000")
        assertContains(html, "cells explained")
        assertContains(html, "100.0")
        assertContains(html, "0</span> unexplained")
    }

    @Test
    fun `coverage with no differences says so`() {
        val html = render("coverage", mapOf("explained" to 0L, "unexplained" to 0L))
        assertContains(html, "No differences.")
        assertFalse(html.contains("oc-coverage-bar"), html)
    }

    @Test
    fun `one unexplained cell never prints a rounded-up 100 percent explained`() {
        val html = render("coverage", mapOf("explained" to 233_515L, "unexplained" to 1L))
        assertContains(html, "99.9</span>%")
        assertFalse(html.contains("100.0"), html)
        assertContains(html, "1</span> unexplained")
    }

    @Test
    fun `a zero share drops the minimum-width sliver`() {
        assertContains(render("share", mapOf("share" to 0.0, "cls" to "decision")), "oc-share-zero")
        assertFalse(render("share", mapOf("share" to 0.0004, "cls" to "decision")).contains("oc-share-zero"))
    }
}
