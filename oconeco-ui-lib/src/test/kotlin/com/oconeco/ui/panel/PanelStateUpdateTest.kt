package com.oconeco.ui.panel

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class PanelStateUpdateTest {
    @Test
    fun `an open update keeps the saved height`() {
        val next = PanelStateUpdate("p", open = false).applyTo(PanelState(open = true, heightPx = 300))
        assertEquals(PanelState(open = false, heightPx = 300), next)
    }

    @Test
    fun `a height update keeps open state and is clamped`() {
        assertEquals(PanelState(open = false, heightPx = 48), PanelStateUpdate("p", heightPx = 3).applyTo(PanelState(open = false)))
        assertEquals(PanelState(heightPx = 4000), PanelStateUpdate("p", heightPx = 99999).applyTo(null))
    }

    @Test
    fun `a width update keeps open and height and is clamped`() {
        assertEquals(PanelState(open = false, heightPx = 300, widthPct = 65), PanelStateUpdate("s", widthPct = 65).applyTo(PanelState(open = false, heightPx = 300)))
        assertEquals(PanelState(widthPct = 10), PanelStateUpdate("s", widthPct = 2).applyTo(null))
        assertEquals(PanelState(widthPct = 90), PanelStateUpdate("s", widthPct = 120).applyTo(null))
    }

    @Test
    fun `an open or height update keeps the saved width`() {
        assertEquals(PanelState(open = true, widthPct = 70), PanelStateUpdate("s", open = true).applyTo(PanelState(widthPct = 70)))
    }

    @Test
    fun `isSingleField is true for exactly one field`() {
        assertTrue(PanelStateUpdate("s", widthPct = 50).isSingleField)
        assertTrue(PanelStateUpdate("s", open = false).isSingleField)
        assertFalse(PanelStateUpdate("s").isSingleField)
        assertFalse(PanelStateUpdate("s", heightPx = 200, widthPct = 50).isSingleField)
    }
}
