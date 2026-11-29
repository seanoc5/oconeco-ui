package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** Issue #102: the top item count shows by default on `xl`+ for tables with 6+ body-content columns. */
class TableTopCountRuleTest {

    /** [columns] counts every column including the primary one, so 5 means primary + 4 others. */
    private fun builder(columns: Int) = TableModelBuilder("widgets", "/widgets").apply {
        primaryColumn("Name", sortKey = "name")
        repeat(columns - 1) { column("c$it", "Col $it") }
    }

    @Test
    fun `five content columns do not show the top count by default`() {
        val table = builder(5).build()
        assertEquals(5, table.contentColumnCount)
        assertEquals("off", table.topCountMode)
    }

    @Test
    fun `six content columns show the top count from xl up by default`() {
        val table = builder(6).build()
        assertEquals(6, table.contentColumnCount)
        assertEquals("xl", table.topCountMode)
    }

    @Test
    fun `override on forces the top count at every width, override off removes it`() {
        assertEquals("always", builder(2).topCount(true).build().topCountMode)
        assertEquals("off", builder(9).topCount(false).build().topCountMode)
        assertEquals("xl", builder(9).topCount(null).build().topCountMode)
    }

    @Test
    fun `select, expand and actions columns are not content columns`() {
        val table = builder(5)
            .column("pick", "Pick", pinned = true)
            .detailRowFragment("x :: detail").expandable()
            .actionsColumn("Actions", "x :: actions")
            .build()
        assertEquals(5, table.contentColumnCount)
        assertEquals("off", table.topCountMode)
    }

    @Test
    fun `a column hidden by the chooser does not count`() {
        val table = builder(5).column("extra", "Extra", hiddenByDefault = true).build()
        assertEquals(5, table.contentColumnCount)
        assertEquals("off", table.topCountMode)
    }
}
