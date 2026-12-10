package com.oconeco.ui.templates

import com.oconeco.ui.table.TableModel
import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableRow
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/** Issue #8: optional in-place (htmx) sort and paging on the table fragment. */
class TableInPlaceTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(inPlace: Boolean): String {
        val b = TableModelBuilder("widgets", "/widgets")
            .primaryColumn("Name", sortKey = "name")
            .column("size", "Size", sortable = true)
            .rows(listOf(TableRow(id = 1, primaryHref = "/widgets/1", primaryLabel = "One")))
            .sort("name", "asc")
            .page(1, 1, 3, 3, 1)
        if (inPlace) b.inPlace()
        val table: TableModel = b.build()
        return engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
    }

    @Test
    fun `flag on adds hx attributes to sort and pager links`() {
        val html = render(true)
        assertContains(html, "hx-target=\"#widgets-wrap\"")
        assertContains(html, "hx-swap=\"outerHTML\"")
        assertContains(html, "hx-push-url=\"true\"")
        assertContains(html, "hx-indicator=\"#widgets-loading\"")
        assertContains(html, "id=\"widgets-loading\"")
        // 6 links plus the two pager bars themselves (the source element of a typed-page or Rows request, issue #193)
        assertEquals(8, Regex("hx-indicator=").findAll(html).count(), html)
        assertContains(html, "hx-get=\"/widgets?")
        // primary sort, one column sort, prev, next on top and bottom pagers: 2 + 2*2 = 6 links
        assertEquals(6, Regex("hx-get=").findAll(html).count(), html)
    }

    @Test
    fun `flag off leaves plain links`() {
        val html = render(false)
        assertFalse(html.contains("hx-get"), html)
        assertFalse(html.contains("hx-push-url"), html)
        assertFalse(html.contains("hx-indicator"), html)
    }
}

class TableFragmentRequestTest {
    private fun req(vararg h: Pair<String, String>) = java.lang.reflect.Proxy.newProxyInstance(
        javaClass.classLoader, arrayOf(jakarta.servlet.http.HttpServletRequest::class.java)
    ) { _, m, a -> if (m.name == "getHeader") h.toMap()[a[0] as String] else null } as jakarta.servlet.http.HttpServletRequest

    private fun resp(sink: MutableList<String>) = java.lang.reflect.Proxy.newProxyInstance(
        javaClass.classLoader, arrayOf(jakarta.servlet.http.HttpServletResponse::class.java)
    ) { _, m, a -> if (m.name == "addHeader") sink += "${a[0]}: ${a[1]}"; null } as jakarta.servlet.http.HttpServletResponse

    @Test
    fun `plain htmx request wants the fragment and sets Vary`() {
        val vary = mutableListOf<String>()
        kotlin.test.assertTrue(com.oconeco.ui.table.TableFragmentRequest.wantsFragment(req("HX-Request" to "true"), resp(vary)))
        assertContains(vary, "Vary: HX-Request")
    }

    @Test
    fun `history restore and non-htmx requests get the full page`() {
        val vary = mutableListOf<String>()
        assertFalse(com.oconeco.ui.table.TableFragmentRequest.wantsFragment(
            req("HX-Request" to "true", "HX-History-Restore-Request" to "true"), resp(vary)))
        assertFalse(com.oconeco.ui.table.TableFragmentRequest.wantsFragment(req(), resp(vary)))
        assertContains(vary, "Vary: HX-Request")
    }

    @Test
    fun `header combinations decide fragment versus full page`() {
        val cases = listOf(
            emptyList<Pair<String, String>>() to false,
            listOf("HX-Request" to "true") to true,
            listOf("HX-Request" to "true", "HX-Boosted" to "true") to false,
            listOf("HX-Request" to "true", "HX-History-Restore-Request" to "true") to false,
            listOf("HX-Request" to "true", "HX-Boosted" to "true", "HX-History-Restore-Request" to "true") to false,
            listOf("HX-Boosted" to "true") to false,
            listOf("HX-Request" to "true", "HX-Boosted" to "false") to true,
        )
        for ((headers, expected) in cases) {
            assertEquals(expected,
                com.oconeco.ui.table.TableFragmentRequest.isFragmentRequest(req(*headers.toTypedArray())), headers.toString())
        }
    }

    @Test
    fun `wantsFragment varies on all three headers`() {
        val vary = mutableListOf<String>()
        com.oconeco.ui.table.TableFragmentRequest.wantsFragment(req(), resp(vary))
        assertEquals(
            listOf("Vary: HX-Request", "Vary: HX-History-Restore-Request", "Vary: HX-Boosted"), vary)
    }
}
