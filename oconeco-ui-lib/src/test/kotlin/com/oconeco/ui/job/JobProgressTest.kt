package com.oconeco.ui.job

import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class JobProgressTest {
    private val t0 = Instant.parse("2026-11-28T10:00:00Z")

    private fun job(
        state: JobProgressState = JobProgressState.RUNNING,
        nowSecs: Long = 600,
        done: Long? = 3000,
        total: Long? = 12000,
        lastProgressSecs: Long? = 590,
        finishedSecs: Long? = null,
    ) = JobProgress(
        state = state, pollUrl = "/jobs/4962", now = t0.plusSeconds(nowSecs), done = done, total = total,
        startedAt = t0, finishedAt = finishedSecs?.let { t0.plusSeconds(it) },
        lastProgressAt = lastProgressSecs?.let { t0.plusSeconds(it) }, zone = ZoneOffset.UTC,
    )

    @Test fun `percent rate and eta come from done total and elapsed`() {
        val j = job() // 3000 of 12000 in 10 min
        assertEquals(25, j.pct)
        assertEquals(300.0, j.ratePerMin)
        assertEquals(Duration.ofMinutes(30), j.eta)
        assertEquals("300/min", j.rateText)
        assertEquals("30 min 00 s", j.etaText)
        assertEquals("10:10:00", j.checkedAtText)
    }

    @Test fun `unknown or zero total gives no percent and no eta`() {
        assertNull(job(total = null).pct)
        assertNull(job(total = null).eta)
        assertNull(job(total = 0).pct)
        assertNull(job(done = 0).ratePerMin)
    }

    @Test fun `percent is clamped when done overshoots total`() {
        assertEquals(100, job(done = 15000).pct)
        assertNull(job(done = 15000).eta)
    }

    @Test fun `stalled only when running and no progress for the stall interval`() {
        assertFalse(job(lastProgressSecs = 590).stalled)
        assertTrue(job(lastProgressSecs = 400).stalled) // 200 s >= 120 s
        assertFalse(job(state = JobProgressState.SUCCEEDED, lastProgressSecs = 0, finishedSecs = 600).stalled)
        // no progress timestamp yet: falls back to the start time
        assertTrue(job(lastProgressSecs = null).stalled)
    }

    @Test fun `stall text names a duration from the start time when there is no progress timestamp`() {
        val j = job(lastProgressSecs = null) // started at t0, now t0+600 s
        assertTrue(j.stalled)
        assertEquals("10 min 00 s", j.sinceProgressText)
        // with a progress timestamp, that wins over the start time
        assertEquals("3 min 20 s", job(lastProgressSecs = 400).sinceProgressText)
    }

    @Test fun `terminal job stops polling and uses finish time for duration`() {
        val j = job(state = JobProgressState.SUCCEEDED, nowSecs = 9999, finishedSecs = 600)
        assertTrue(j.terminal)
        assertEquals(Duration.ofSeconds(600), j.elapsed)
        assertNull(j.eta)
    }

    @Test fun `duration text uses at most two units`() {
        assertEquals("42 s", JobProgress.humanDuration(Duration.ofSeconds(42)))
        assertEquals("7 min 05 s", JobProgress.humanDuration(Duration.ofSeconds(425)))
        assertEquals("1 h 05 min", JobProgress.humanDuration(Duration.ofSeconds(3900)))
    }
}
