package com.oconeco.ui.panel

import kotlin.test.Test
import kotlin.test.assertEquals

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
}
