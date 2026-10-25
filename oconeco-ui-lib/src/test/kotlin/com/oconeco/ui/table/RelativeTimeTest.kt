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
}
