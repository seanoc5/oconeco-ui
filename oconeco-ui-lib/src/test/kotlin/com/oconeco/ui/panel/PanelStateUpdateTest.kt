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

class PanelStateDialogUpdateTest {
    @Test
    fun `dialog box fields are single fields, clamped, and keep the others`() {
        val saved = PanelState(leftPx = 100, topPx = 80, widthPx = 700, heightPx = 500, tab = "pages")
        assertEquals(saved.copy(leftPx = 0), PanelStateUpdate("heuresis", leftPx = -40).applyTo(saved))
        assertEquals(saved.copy(topPx = 10000), PanelStateUpdate("heuresis", topPx = 99999).applyTo(saved))
        assertEquals(saved.copy(widthPx = 160), PanelStateUpdate("heuresis", widthPx = 3).applyTo(saved))
        assertEquals(saved.copy(tab = "ask"), PanelStateUpdate("heuresis", tab = "ask").applyTo(saved))
        assertTrue(PanelStateUpdate("heuresis", tab = "all").isSingleField)
        assertFalse(PanelStateUpdate("heuresis", leftPx = 1, topPx = 2).isSingleField)
    }

    @Test
    fun `a tab that is not a short lowercase id is invalid and never stored`() {
        for (bad in listOf("", "All", "<script>", "a".repeat(30), "1x")) {
            assertFalse(PanelStateUpdate("heuresis", tab = bad).isValid, bad)
            assertEquals(PanelState(tab = "all"), PanelStateUpdate("heuresis", tab = bad).applyTo(PanelState(tab = "all")))
        }
        assertTrue(PanelStateUpdate("heuresis", tab = "pages").isValid)
        assertTrue(PanelStateUpdate("p", open = true).isValid)
    }

    @Test
    fun `a view update keeps the other fields and counts as a single field`() {
        val u = PanelStateUpdate("view-mode:question", view = "advanced")
        assertTrue(u.isSingleField)
        assertTrue(u.isValid)
        assertEquals(PanelState(open = true, view = "advanced"), u.applyTo(PanelState(open = true)))
        assertEquals(PanelState(view = "basic"), PanelStateUpdate("v", view = "basic").applyTo(PanelState(view = "advanced")))
    }

    @Test
    fun `an unknown view is invalid and never applied`() {
        val u = PanelStateUpdate("v", view = "expert")
        assertFalse(u.isValid)
        assertEquals(PanelState(view = "basic"), u.applyTo(PanelState(view = "basic")))
    }
}

class PanelStateSemanticUpdateTest {
    @Test
    fun `the semantic flag is a single field that keeps the others`() {
        val saved = PanelState(tab = "content", widthPx = 700)
        assertEquals(saved.copy(semantic = true), PanelStateUpdate("heuresis", semantic = true).applyTo(saved))
        assertEquals(saved.copy(semantic = false), PanelStateUpdate("heuresis", semantic = false).applyTo(saved.copy(semantic = true)))
        assertEquals(saved, PanelStateUpdate("heuresis", tab = "content").applyTo(saved))
        assertTrue(PanelStateUpdate("heuresis", semantic = false).isSingleField)
        assertFalse(PanelStateUpdate("heuresis", semantic = true, tab = "ask").isSingleField)
    }
}

class PanelStateAskInUpdateTest {
    @Test
    fun `askIn is a single field that keeps the other saved fields`() {
        val saved = PanelState(tab = "ask", semantic = true)
        assertEquals(saved.copy(askIn = "panel"), PanelStateUpdate("heuresis", askIn = "panel").applyTo(saved))
        assertEquals(PanelState(askIn = "page"), PanelStateUpdate("heuresis", askIn = "page").applyTo(null))
        assertTrue(PanelStateUpdate("heuresis", askIn = "page").isSingleField)
        assertFalse(PanelStateUpdate("heuresis", askIn = "page", tab = "ask").isSingleField)
    }

    @Test
    fun `an askIn other than page or panel is invalid and never stored`() {
        for (bad in listOf("", "Page", "window", "<script>")) {
            assertFalse(PanelStateUpdate("heuresis", askIn = bad).isValid, bad)
            assertEquals(PanelState(askIn = "page"), PanelStateUpdate("heuresis", askIn = bad).applyTo(PanelState(askIn = "page")))
        }
        assertTrue(PanelStateUpdate("heuresis", askIn = "panel").isValid)
    }

    @Test
    fun `nothing saved means the default, which the app reads as a full page`() {
        assertEquals(null, PanelState().askIn)
    }
}

class PanelStateAskMarkdownUpdateTest {
    @Test
    fun `askMarkdown is a single field that keeps the other saved fields`() {
        val saved = PanelState(tab = "ask", askIn = "panel")
        assertEquals(saved.copy(askMarkdown = false), PanelStateUpdate("heuresis", askMarkdown = false).applyTo(saved))
        assertEquals(PanelState(askMarkdown = true), PanelStateUpdate("heuresis", askMarkdown = true).applyTo(null))
        assertTrue(PanelStateUpdate("heuresis", askMarkdown = false).isSingleField)
        assertFalse(PanelStateUpdate("heuresis", askMarkdown = false, askIn = "page").isSingleField)
    }

    @Test
    fun `nothing saved means markdown on, which the page reads as the default`() {
        assertEquals(null, PanelState().askMarkdown)
    }
}

class PanelStateLayoutUpdateTest {
    @Test
    fun `layout is a single field that keeps the other saved fields`() {
        val saved = PanelState(tab = "all", askIn = "panel")
        assertEquals(saved.copy(layout = "grouped"), PanelStateUpdate("heuresis", layout = "grouped").applyTo(saved))
        assertTrue(PanelStateUpdate("heuresis", layout = "flat").isSingleField)
        assertFalse(PanelStateUpdate("heuresis", layout = "flat", tab = "all").isSingleField)
    }

    @Test
    fun `a layout other than flat or grouped is invalid and never stored`() {
        for (bad in listOf("", "Flat", "table", "<script>")) {
            assertFalse(PanelStateUpdate("heuresis", layout = bad).isValid, bad)
            assertEquals(PanelState(layout = "grouped"), PanelStateUpdate("heuresis", layout = bad).applyTo(PanelState(layout = "grouped")))
        }
    }

    @Test
    fun `nothing saved means flat, which the palette reads as the default`() {
        assertEquals(null, PanelState().layout)
    }
}

class PanelStatePlacementTest {
    @Test
    fun `a placement update keeps width and open state, and is a single field`() {
        val saved = PanelState(open = true, widthPct = 55)
        assertEquals(saved.copy(placement = "below"), PanelStateUpdate("md", placement = "below").applyTo(saved))
        assertEquals(PanelState(placement = "next-to"), PanelStateUpdate("md", placement = "next-to").applyTo(null))
        assertTrue(PanelStateUpdate("md", placement = "below").isSingleField)
        assertFalse(PanelStateUpdate("md", placement = "below", widthPct = 50).isSingleField)
    }

    @Test
    fun `a width or open update keeps the saved placement`() {
        assertEquals(PanelState(widthPct = 40, placement = "below"), PanelStateUpdate("md", widthPct = 40).applyTo(PanelState(placement = "below")))
    }

    @Test
    fun `only next-to and below are valid placements, and legacy JSON without one still reads`() {
        assertTrue(PanelStateUpdate("md", placement = "next-to").isValid)
        assertFalse(PanelStateUpdate("md", placement = "left").isValid)
        assertEquals(PanelState(placement = null), PanelState())
        assertEquals(PanelState(widthPct = 40), PanelStateUpdate("md", placement = "bogus").applyTo(PanelState(widthPct = 40)))
    }
}
