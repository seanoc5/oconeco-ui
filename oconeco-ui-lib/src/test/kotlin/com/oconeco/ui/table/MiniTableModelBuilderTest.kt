package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** [MiniTableModelBuilder] add-candidate unit tests (issue #1707: single candidate -> capped list). */
class MiniTableModelBuilderTest {

    private fun builder() = MiniTableModelBuilder(tableId = "widgets", baseUrl = "/widgets")

    @Test
    fun `addCandidate with a value produces a one-element list`() {
        val table = builder().addCandidate(7L, "seven").build()
        assertEquals(listOf(MiniAddCandidate(7L, "seven")), table.addCandidates)
    }

    @Test
    fun `addCandidate with a null id clears any previous candidate`() {
        val table = builder().addCandidate(7L, "seven").addCandidate(null, null).build()
        assertTrue(table.addCandidates.isEmpty())
    }

    @Test
    fun `addCandidates renders every candidate given, in the order given`() {
        val candidates = listOf(MiniAddCandidate(1L, "alice"), MiniAddCandidate(2L, "bob"))
        val table = builder().addCandidates(candidates).build()
        assertEquals(candidates, table.addCandidates)
    }

    @Test
    fun `default page sizes are 20 for main tables and 10 for side-card rail mini-tables`() {
        assertEquals(20, PageSizePolicy.DEFAULT)
        assertEquals(10, PageSizePolicy.RAIL_DEFAULT)
        assertEquals(10, MiniTableModelBuilder.DEFAULT_PAGE_SIZE)
        assertEquals(10, builder().build().page.size)
        assertEquals(20, TableModelBuilder("main", "/main").build().page.size)
    }
}
