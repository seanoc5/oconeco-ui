package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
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
}
