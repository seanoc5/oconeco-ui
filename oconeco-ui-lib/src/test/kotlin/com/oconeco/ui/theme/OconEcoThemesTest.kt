package com.oconeco.ui.theme

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class OconEcoThemesTest {
    @Test
    fun `an app offers its default, dark, high contrast, then the two experimental themes`() {
        val ids = OconEcoThemes.forApp(OconEcoThemes.LEDGER_GREEN).map { it.id }
        assertEquals(listOf("ledger-green", "night", "high-contrast", "honey-gold", "paper"), ids)
    }

    @Test
    fun `another app's default is not offered`() {
        val ids = OconEcoThemes.forApp(OconEcoThemes.CHARCOAL).map { it.id }
        assertTrue("ledger-green" !in ids && "federal-teal" !in ids, ids.toString())
    }

    @Test
    fun `only honey gold and paper are experimental`() {
        assertEquals(setOf("honey-gold", "paper"), OconEcoThemes.ALL.filter { it.experimental }.map { it.id }.toSet())
    }

    @Test
    fun `an app can hide experimental themes but never a supported one`() {
        val ids = OconEcoThemes.forApp(OconEcoThemes.FEDERAL_TEAL, hidden = setOf("paper", "federal-teal", "night", "high-contrast")).map { it.id }
        assertEquals(listOf("federal-teal", "night", "high-contrast", "honey-gold"), ids)
    }

    @Test
    fun `a saved theme that is no longer offered falls back to the app default`() {
        val d = OconEcoThemes.CHARCOAL
        assertEquals(d, OconEcoThemes.resolve(null, d))
        assertEquals(d, OconEcoThemes.resolve("navy-gold", d))          // retired corpusminder theme
        assertEquals(d, OconEcoThemes.resolve("ledger-green", d))       // another app's default
        assertEquals(d, OconEcoThemes.resolve("paper", d, hidden = setOf("paper")))
        assertEquals(OconEcoThemes.NIGHT, OconEcoThemes.resolve("night", d))
        assertEquals(OconEcoThemes.PAPER, OconEcoThemes.resolve("paper", d))
    }

    @Test
    fun `forApp rejects a theme that is not an app default`() {
        assertFailsWith<IllegalArgumentException> { OconEcoThemes.forApp(OconEcoThemes.NIGHT) }
    }

    @Test
    fun `ids are unique`() {
        assertEquals(OconEcoThemes.ALL.size, OconEcoThemes.ALL.map { it.id }.toSet().size)
    }
}
