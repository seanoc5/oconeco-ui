package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/**
 * [CompactNumber] unit tests (issue #1301). Self-review on PR #1302 caught `compact` displaying
 * 999_950 as "1000.0k" instead of promoting to the next unit -- these pin the fixed boundary.
 */
class CompactNumberTest {

    @Test
    fun `full formats with comma grouping`() {
        assertEquals("1,234,567", CompactNumber.full(1_234_567L))
        assertEquals("999", CompactNumber.full(999L))
    }

    @Test
    fun `compact below 1000 is the plain value`() {
        assertEquals("0", CompactNumber.compact(0L))
        assertEquals("999", CompactNumber.compact(999L))
    }

    @Test
    fun `compact uses k, M and B tiers`() {
        assertEquals("1.0k", CompactNumber.compact(1_000L))
        assertEquals("1.2k", CompactNumber.compact(1_234L))
        assertEquals("1.0M", CompactNumber.compact(1_000_000L))
        assertEquals("1.0B", CompactNumber.compact(1_000_000_000L))
    }

    @Test
    fun `compact promotes a value that would round up to the next unit's boundary`() {
        // 999_950 / 1_000.0 rounds to "1000.0" at one decimal -- must promote to the M tier.
        assertEquals("1.0M", CompactNumber.compact(999_950L))
        assertEquals("999.9k", CompactNumber.compact(999_949L))
        // Same promotion one tier up, M -> B.
        assertEquals("1.0B", CompactNumber.compact(999_950_000L))
        assertEquals("999.9M", CompactNumber.compact(999_949_999L))
    }

    @Test
    fun `compact handles negative values the same as their magnitude`() {
        assertEquals("-1.2k", CompactNumber.compact(-1_234L))
    }

    @Test
    fun `BigDecimal fullDecimal keeps one decimal place with comma grouping`() {
        assertEquals("1,234.5", CompactNumber.fullDecimal(BigDecimal("1234.5")))
        assertEquals("999.0", CompactNumber.fullDecimal(BigDecimal("999")))
    }

    @Test
    fun `BigDecimal compactDecimal below 1000 keeps the decimal instead of truncating`() {
        assertEquals("42.5", CompactNumber.compactDecimal(BigDecimal("42.5")))
        assertEquals("0.0", CompactNumber.compactDecimal(BigDecimal.ZERO))
    }

    @Test
    fun `BigDecimal compactDecimal uses the same k, M and B tiers as the Long overload`() {
        assertEquals("1.2k", CompactNumber.compactDecimal(BigDecimal("1234.5")))
        assertEquals("1.0M", CompactNumber.compactDecimal(BigDecimal("1000000")))
    }
}
