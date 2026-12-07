package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * [Cell.textIcon] unit tests (issue #1303 round 2) -- promoted into the kit from two identical
 * per-controller copies (`ForumController.forumTextIconCell`, `CorpusController.corpusTextIconCell`).
 */
class CellTest {

    @Test
    fun `textIcon with no text renders nothing, not a hidden element`() {
        val cell = Cell.textIcon(false)
        assertEquals(CellKind.EMPTY, cell.kind)
        assertNull(cell.html)
    }

    @Test
    fun `textIcon with text renders the icon span, visible`() {
        val cell = Cell.textIcon(true)
        assertEquals(CellKind.HTML, cell.kind)
        val html = requireNotNull(cell.html)
        assert("<svg" in html) { "expected an icon; got: $html" }
        assert("title=\"Description and notes\"" in html) { "expected the tooltip; got: $html" }
        assert("hidden" !in html) { "a visible icon should carry no hidden class/attribute; got: $html" }
    }

    @Test
    fun `zero numbers carry cell-empty, real numbers do not (issue 176)`() {
        assertTrue(Cell.number(0L).html!!.contains("cell-empty"))
        assertTrue(Cell.number(java.math.BigDecimal.ZERO).html!!.contains("cell-empty"))
        assertFalse(Cell.number(7L).html!!.contains("cell-empty"))
    }

    @Test
    fun `agoCompact and dateCompact carry the full form as tooltip, null is empty`() {
        val now = java.time.Instant.parse("2026-12-07T12:00:00Z")
        val at = java.time.Instant.parse("2026-10-03T19:15:00Z")
        val utc = java.time.ZoneOffset.UTC
        val ago = Cell.agoCompact(at, now, utc).html!!
        assertTrue(ago.contains(">2 mo<") && ago.contains("2 months ago"), ago)
        val date = Cell.dateCompact(at, now, utc).html!!
        assertTrue(date.contains(">10-03<") && date.contains("Saturday 2026-10-03 19:15 Z"), date)
        assertEquals(CellKind.EMPTY, Cell.agoCompact(null).kind)
        assertEquals(CellKind.EMPTY, Cell.dateCompact(null).kind)
    }
}
