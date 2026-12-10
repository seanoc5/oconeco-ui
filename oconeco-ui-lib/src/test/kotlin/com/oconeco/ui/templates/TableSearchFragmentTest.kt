package com.oconeco.ui.templates

import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableSearchSuggestion
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Issue #192: oconeco/table-search renders an accessible combobox in a form that drives a table in place. tests/js/specs/table-search.spec.js drives it in a browser. */
class TableSearchFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, q: String? = null, suggestUrl: String? = "/desk/suggest", items: List<Any> = emptyList()): String =
        engine.process("test/table-search-callers", setOf(fragment), Context().apply {
            setVariable("table", TableModelBuilder("desk", "/desk").primaryColumn("Name", sortKey = "name").inPlace().build())
            setVariable("q", q)
            setVariable("suggestUrl", suggestUrl)
            setVariable("items", items)
        }).replace(Regex("\\s+"), " ")

    @Test
    fun `the box is a search form that htmx sends into the table, with a combobox input and an empty hidden listbox`() {
        val html = render("box", q = "rep")
        assertContains(html, """id="desk-search-form" method="get" action="/desk"""")
        assertContains(html, """role="search"""")
        assertContains(html, """data-filters-form""")
        assertContains(html, """hx-get="/desk"""")
        assertContains(html, """hx-target="#desk-wrap"""")
        assertContains(html, """hx-push-url="true"""")
        assertContains(html, """hx-trigger="filters:apply"""")
        assertContains(html, """data-table-search-url="/desk/suggest"""")
        val input = html.substring(html.indexOf("<input"), html.indexOf(">", html.indexOf("<input")))
        for (part in listOf("""role="combobox"""", """aria-autocomplete="list"""", """aria-expanded="false"""", """aria-controls="desk-search-list"""",
            """autocomplete="off"""", """name="q"""", """value="rep"""", """aria-label="Search title and description"""", """type="text"""")) {
            assertContains(input, part)
        }
        assertFalse(input.contains("type=\"search\""), "type=search would clear on Esc: $input")
        val list = html.substring(html.lastIndexOf("<ul", html.indexOf("id=\"desk-search-list\"")), html.indexOf("</ul>"))
        assertContains(list, """role="listbox"""")
        assertContains(list, " hidden ")
        assertContains(html, """role="status" aria-live="polite"""")
        assertContains(html, "<noscript><button type=\"submit\"")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `no suggest endpoint renders no data-table-search-url and the placeholder defaults to Search`() {
        val html = render("infilters", suggestUrl = null)
        assertFalse(html.contains("data-table-search-url"), html)
        assertContains(html, """placeholder="Search"""")
        assertContains(html, """aria-label="Search"""")
        assertEquals(1, Regex("""name="q"""").findAll(html).count(), html)
    }

    @Test
    fun `suggestions render one option per item with the href, the title and an optional snippet, as escaped text`() {
        val html = render("suggest", items = listOf(
            TableSearchSuggestion("/desk/1", "Quarterly <b>report</b>", "Totals & notes"),
            TableSearchSuggestion("/desk/2", "Budget"),
            mapOf("href" to "/desk/3", "title" to "From a map", "snippet" to ""),
        ))
        assertEquals(3, Regex("""role="option"""").findAll(html).count(), html)
        assertContains(html, """data-href="/desk/1"""")
        assertContains(html, """data-suggest-title""")
        assertContains(html, "Quarterly &lt;b&gt;report&lt;/b&gt;")
        assertContains(html, "Totals &amp; notes")
        assertEquals(1, Regex("data-suggest-snippet").findAll(html).count(), "only item 1 has a snippet: $html")
        assertTrue(html.contains("From a map"), html)
    }

    @Test
    fun `the usage comment in the template file stays a comment and leaks no markup`() {
        val html = render("box")
        assertFalse(html.contains("USAGE"), html)
        assertFalse(html.contains("<li role=\"option\" data-href=\"/desk/12\">"), html)
    }
}
