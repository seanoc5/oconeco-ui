package com.oconeco.ui.header

import kotlin.test.Test
import kotlin.test.assertEquals

class HeaderPinTest {
    @Test
    fun `ids are the three html data-header values the CSS selects`() {
        assertEquals(listOf("always", "scroll", "large"), HeaderPin.entries.map { it.id })
    }

    @Test
    fun `a known id resolves to its variant`() {
        assertEquals(HeaderPin.SCROLL, HeaderPin.resolve("scroll"))
        assertEquals(HeaderPin.LARGE, HeaderPin.resolve("large"))
    }

    @Test
    fun `null, blank, retired or foreign values give the default, which is today's pinned header`() {
        for (raw in listOf(null, "", " ", "ALWAYS", "sticky", "<script>")) {
            assertEquals(HeaderPin.ALWAYS, HeaderPin.resolve(raw), "raw=$raw")
        }
        assertEquals(HeaderPin.ALWAYS, HeaderPin.DEFAULT)
    }
}
