package com.oconeco.ui.viewprefs

import com.oconeco.ui.table.TableModelBuilder
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.web.util.UriComponentsBuilder
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** Issue #66: a saved column order must survive the fresh-load redirect (no sorting, no set-ifying). */
class ViewPrefsDefaultsTest {

    private class Prefs(override val columns: List<String>?) : SavedViewPrefs {
        override val pageSize: Int? = null
        override val sortBy: String? = null
        override val sortDir: String? = null
        override val filterPanelOpen: Boolean? = null
        override val searchEngines: List<String>? = null
    }

    @Test
    fun `saved columns keep their saved order in the redirect cols param`() {
        val redirect = ViewPrefsDefaults.redirectIfFresh(
            request = MockHttpServletRequest(),
            prefs = { Prefs(listOf("c", "a", "b")) },
            viewKey = "widgets",
            baseUrl = "/widgets",
            tableParams = setOf("page", "size", "sort", "cols"),
            allowedSortFields = emptySet(),
            pageSizeOptions = emptySet(),
            allowedColumnKeys = setOf("a", "b", "c"),
        )
        assertNotNull(redirect)
        val cols = UriComponentsBuilder.fromUriString(redirect.removePrefix("redirect:")).build().queryParams.getFirst("cols")
        assertEquals("c,a,b", java.net.URLDecoder.decode(cols, Charsets.UTF_8))
    }

    private fun redirectFor(request: MockHttpServletRequest) = ViewPrefsDefaults.redirectIfFresh(
        request = request,
        prefs = { Prefs(listOf("c", "a", "b")) },
        viewKey = "widgets",
        baseUrl = "/widgets",
        tableParams = setOf("page", "size", "sort", "cols"),
        allowedSortFields = emptySet(),
        pageSizeOptions = emptySet(),
        allowedColumnKeys = setOf("a", "b", "c"),
    )

    // Column chooser Reset (issue #66) with saved settings: Reset sends cols=_default, which counts as an
    // existing view, so the saved order is not re-applied. A bare load (no table params) still is.
    @Test
    fun `a Reset load carrying the default-columns marker is not redirected onto the saved order`() {
        val reset = MockHttpServletRequest().apply { setParameter("cols", TableModelBuilder.COLS_DEFAULT) }
        assertNull(redirectFor(reset))
        assertNotNull(redirectFor(MockHttpServletRequest()), "a bare load is still a fresh visit")
    }

    private class Full : SavedViewPrefs {
        override val pageSize: Int? = 50
        override val sortBy: String? = "name"
        override val sortDir: String? = "asc"
        override val filterPanelOpen: Boolean? = true
        override val columns: List<String>? = listOf("c", "a")
        override val searchEngines: List<String>? = listOf("e1")
    }

    private fun full(request: MockHttpServletRequest, calls: IntArray = IntArray(1)) = ViewPrefsDefaults.redirectIfFresh(
        request = request,
        prefs = { calls[0]++; Full() },
        viewKey = "widgets",
        baseUrl = "/widgets",
        tableParams = setOf("page", "size", "sort", "cols", "status", "q", "engines"),
        allowedSortFields = setOf("name"),
        pageSizeOptions = setOf(25, 50),
        allowedColumnKeys = setOf("a", "b", "c"),
        allowedEngineKeys = setOf("e1"),
    )

    private fun req(query: String) = MockHttpServletRequest("GET", "/widgets").apply {
        queryString = query
        UriComponentsBuilder.fromUriString("/widgets?$query").build().queryParams.forEach { (k, v) ->
            setParameter(k, *v.map { java.net.URLDecoder.decode(it, Charsets.UTF_8) }.toTypedArray())
        }
    }

    @Test
    fun `a filtered link gets saved size and cols but never saved sort, panel or engines`() {
        val redirect = full(req("status=open&q=tax%20law&tag=a&tag=b"))
        assertNotNull(redirect)
        val q = redirect.substringAfter("?")
        assertEquals("status=open&q=tax%20law&tag=a&tag=b&size=50&cols=c,a", q)
        assertNull(full(req(q)), "redirected URL must not redirect again")
    }

    @Test
    fun `explicit size or cols in the URL win over saved values`() {
        val r = full(req("status=open&size=25"))
        assertNotNull(r)
        assertEquals("status=open&size=25&cols=c,a", r.substringAfter("?"))
        val r2 = full(req("status=open&cols=b"))
        assertNotNull(r2)
        assertEquals("status=open&cols=b&size=50", r2.substringAfter("?"))
    }

    @Test
    fun `prefs are not read when the URL already has every presentation param`() {
        val calls = IntArray(1)
        assertNull(full(req("status=open&size=25&cols=b"), calls))
        assertEquals(0, calls[0])
    }

    @Test
    fun `an HTMX partial on a filtered link is never redirected`() {
        val r = req("status=open").apply { addHeader("HX-Request", "true") }
        assertNull(full(r))
    }

    @Test
    fun `a fresh load still gets every saved value`() {
        val r = full(MockHttpServletRequest("GET", "/widgets"))
        assertNotNull(r)
        assertEquals("/widgets?size=50&sort=name,asc&filtersOpen=true&cols=c,a&engines=e1", r.removePrefix("redirect:"))
    }

    @Test
    fun `a link to a later page does not get the saved size but still gets cols`() {
        val q = full(req("status=open&page=3"))!!.substringAfter("?")
        assertEquals("status=open&page=3&cols=c,a", q)
        assertNull(full(req(q)), "redirected URL must not redirect again")
    }

    @Test
    fun `a link to the first page gets both saved size and cols`() {
        val q = full(req("status=open&page=0"))!!.substringAfter("?")
        assertEquals("status=open&page=0&size=50&cols=c,a", q)
        assertNull(full(req(q)), "redirected URL must not redirect again")
    }

    @Test
    fun `an unparsable page counts as a later page`() {
        assertEquals("status=open&page=abc&cols=c,a", full(req("status=open&page=abc"))!!.substringAfter("?"))
    }

    @Test
    fun `a later page with cols already present reads no prefs and does not redirect`() {
        val calls = IntArray(1)
        assertNull(full(req("page=3&cols=b"), calls))
        assertEquals(0, calls[0])
    }
}
