package com.oconeco.ui.viewprefs

import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.web.util.UriComponentsBuilder
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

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
}
