package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Instant

/** [RelativeTime] unit tests (issue #1417) -- pins the minute/hour/day/week/month/year thresholds. */
class RelativeTimeTest {

    private val now = Instant.parse("2026-10-19T12:00:00Z")

    @Test
    fun `under 45 seconds is just now`() {
        assertEquals("just now", RelativeTime.ago(now.minusSeconds(10), now))
    }

    @Test
    fun `minutes and hours pluralize correctly`() {
        assertEquals("1 minute ago", RelativeTime.ago(now.minusSeconds(60), now))
        assertEquals("5 minutes ago", RelativeTime.ago(now.minusSeconds(5 * 60), now))
        assertEquals("1 hour ago", RelativeTime.ago(now.minusSeconds(3600), now))
        assertEquals("4 hours ago", RelativeTime.ago(now.minusSeconds(4 * 3600), now))
    }

    @Test
    fun `days weeks months and years pluralize correctly`() {
        assertEquals("1 day ago", RelativeTime.ago(now.minusSeconds(86_400), now))
        assertEquals("3 days ago", RelativeTime.ago(now.minusSeconds(3 * 86_400), now))
        assertEquals("2 weeks ago", RelativeTime.ago(now.minusSeconds(14 * 86_400), now))
        assertEquals("2 months ago", RelativeTime.ago(now.minusSeconds(60 * 86_400), now))
        assertEquals("1 year ago", RelativeTime.ago(now.minusSeconds(365 * 86_400), now))
    }

    @Test
    fun `compact ago uses h d wk mo y units (issue 176)`() {
        assertEquals("now", RelativeTime.agoCompact(now.minusSeconds(10), now))
        assertEquals("5 min", RelativeTime.agoCompact(now.minusSeconds(5 * 60), now))
        assertEquals("3 h", RelativeTime.agoCompact(now.minusSeconds(3 * 3600), now))
        assertEquals("2 d", RelativeTime.agoCompact(now.minusSeconds(2 * 86_400), now))
        assertEquals("3 wk", RelativeTime.agoCompact(now.minusSeconds(21 * 86_400), now))
        assertEquals("2 mo", RelativeTime.agoCompact(now.minusSeconds(60 * 86_400), now))
        assertEquals("1 y", RelativeTime.agoCompact(now.minusSeconds(400 * 86_400L), now))
    }

    @Test
    fun `compact date drops the year only in the current year`() {
        val utc = java.time.ZoneOffset.UTC
        assertEquals("10-01", RelativeTime.dateCompact(Instant.parse("2026-10-01T09:00:00Z"), now, utc))
        assertEquals("2024-09-30", RelativeTime.dateCompact(Instant.parse("2024-09-30T09:00:00Z"), now, utc))
        assertEquals("2025-12-31", RelativeTime.dateCompact(Instant.parse("2025-12-31T23:00:00Z"), now, utc))
    }

    @Test
    fun `full form pairs the long ago with weekday date and 24 h time in the given zone`() {
        val est = java.time.ZoneId.of("America/New_York")
        val at = Instant.parse("2026-10-03T19:15:00Z") // 15:15 EDT
        assertEquals("2 weeks ago \u2014 Saturday 2026-10-03 15:15 EDT", RelativeTime.full(at, now, est))
    }
}
