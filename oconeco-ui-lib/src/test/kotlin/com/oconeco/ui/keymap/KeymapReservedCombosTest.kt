package com.oconeco.ui.keymap

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** [KeymapReservedCombos] unit tests (issue #1204) -- must stay in lockstep with `keymap.js`'s own `isReservedStep`. */
class KeymapReservedCombosTest {

    @Test
    fun `ctrl plus a reserved letter is refused`() {
        assertEquals("Control+w", KeymapReservedCombos.findReservedStep(listOf("Control+w")))
        assertEquals("\$mod+q", KeymapReservedCombos.findReservedStep(listOf("\$mod+q")))
        assertEquals("Meta+l", KeymapReservedCombos.findReservedStep(listOf("Meta+l")))
        assertEquals("Control+tab", KeymapReservedCombos.findReservedStep(listOf("Control+tab")))
    }

    @Test
    fun `any modifier plus a digit is refused`() {
        assertEquals("Control+1", KeymapReservedCombos.findReservedStep(listOf("Control+1")))
        assertEquals("Alt+5", KeymapReservedCombos.findReservedStep(listOf("Alt+5")))
        assertEquals("Shift+9", KeymapReservedCombos.findReservedStep(listOf("Shift+9")))
    }

    @Test
    fun `alt plus a letter is refused`() {
        assertEquals("Alt+f", KeymapReservedCombos.findReservedStep(listOf("Alt+f")))
    }

    @Test
    fun `a non-reserved chord is allowed`() {
        assertNull(KeymapReservedCombos.findReservedStep(listOf("\$mod+K")))
        assertNull(KeymapReservedCombos.findReservedStep(listOf("j")))
        assertNull(KeymapReservedCombos.findReservedStep(listOf("Shift+?")))
        assertNull(KeymapReservedCombos.findReservedStep(listOf("g t")))
    }

    @Test
    fun `ctrl plus a non-reserved letter is allowed`() {
        // Only w, t, n, tab, l, q are reserved -- Ctrl+K (the command palette) must stay allowed.
        assertNull(KeymapReservedCombos.findReservedStep(listOf("Control+k")))
    }

    @Test
    fun `a bare unmodified key is never reserved`() {
        assertNull(KeymapReservedCombos.findReservedStep(listOf("1")))
        assertNull(KeymapReservedCombos.findReservedStep(listOf("Enter")))
        assertNull(KeymapReservedCombos.findReservedStep(listOf("Escape")))
    }

    @Test
    fun `the first reserved step across multiple chords and multi-step sequences is returned`() {
        assertEquals("Control+q", KeymapReservedCombos.findReservedStep(listOf("j", "Control+q")))
        assertEquals("Alt+x", KeymapReservedCombos.findReservedStep(listOf("g Alt+x")))
    }
}
