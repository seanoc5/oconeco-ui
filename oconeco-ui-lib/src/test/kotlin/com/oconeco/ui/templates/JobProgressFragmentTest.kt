package com.oconeco.ui.templates

import com.oconeco.ui.job.JobProgress
import com.oconeco.ui.job.JobProgressState
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.assertFalse

class JobProgressFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }
    private val t0 = Instant.parse("2026-11-28T10:00:00Z")

    private fun render(job: JobProgress): String =
        engine.process("test/job-progress-callers", setOf("jp"), Context().apply { setVariable("job", job) })
            .replace(Regex("\\s+"), " ")

    private fun running(lastProgressSecs: Long = 590) = JobProgress(
        state = JobProgressState.RUNNING, pollUrl = "/jobs/4962", now = t0.plusSeconds(600),
        done = 3000, total = 12000, succeeded = 2900, failed = 40, skipped = 60, stage = "Embedding",
        startedAt = t0, lastProgressAt = t0.plusSeconds(lastProgressSecs), zone = ZoneOffset.UTC,
    )

    @Test fun `running job shows counts bar rate eta last-checked and polls every five seconds`() {
        val html = render(running())
        assertContains(html, """hx-get="/jobs/4962"""")
        assertContains(html, """hx-trigger="every 5s"""")
        assertContains(html, """hx-target="#job-4962"""")
        assertContains(html, "Embedding")
        assertContains(html, "3,000")
        assertContains(html, "of <span>12,000</span>")
        assertContains(html, "(<span>25%</span>)")
        assertContains(html, """role="progressbar"""")
        assertContains(html, """aria-valuenow="25"""")
        assertContains(html, "width:25%")
        assertContains(html, "2,900</span> succeeded")
        assertContains(html, "40</span> failed")
        assertContains(html, "60</span> skipped")
        assertContains(html, "Elapsed <span>10 min 00 s</span>")
        assertContains(html, "300/min")
        assertContains(html, "ETA <span>30 min 00 s</span>")
        assertContains(html, "last checked <span>10:10:00</span>")
        assertFalse(html.contains("may be stuck"), html)
        assertFalse(Regex("\\sth:").containsMatchIn(html), html)
    }

    @Test fun `stalled running job shows the warning`() {
        val html = render(running(lastProgressSecs = 300))
        assertFalse(html.contains("role=\"alert\""), html)
        assertContains(html, "No progress for <span>5 min 00 s</span>")
    }

    @Test fun `terminal job stops polling and shows duration and results link`() {
        val html = render(running().copy(
            state = JobProgressState.SUCCEEDED, finishedAt = t0.plusSeconds(600), done = 12000,
            resultsHref = "/triage/4962", resultsLabel = "Open term triage",
        ))
        assertFalse(html.contains("hx-get"), html)
        assertFalse(html.contains("hx-trigger"), html)
        assertFalse(html.contains("last checked"), html)
        assertContains(html, "Took <span>10 min 00 s</span>")
        assertContains(html, """href="/triage/4962"""")
        assertContains(html, "Open term triage")
    }

    @Test fun `failed job shows its error summary and no results link when none given`() {
        val html = render(running().copy(
            state = JobProgressState.FAILED, finishedAt = t0.plusSeconds(120), errorSummary = "Solr timed out",
        ))
        assertContains(html, "Failed")
        assertContains(html, "Solr timed out")
        assertFalse(html.contains("<a "), html)
    }

    @Test fun `job with no counts renders just the state and last-checked`() {
        val html = render(JobProgress(state = JobProgressState.QUEUED, pollUrl = "/jobs/1", now = t0, zone = ZoneOffset.UTC))
        assertContains(html, "Queued")
        assertContains(html, "last checked <span>10:00:00</span>")
        assertFalse(html.contains("progressbar"), html)
    }

    // ---- compact form (oconeco-ui#483) ----

    private fun renderCompact(job: JobProgress): String =
        engine.process("test/job-progress-callers", setOf("jc"), Context().apply { setVariable("job", job) })
            .replace(Regex("\\s+"), " ")

    @Test fun `compact running job is one line of facts plus a thin bar and polls like the full form`() {
        val html = renderCompact(running().copy(stopUrl = "/jobs/4962/stop", detailsHref = "/jobs/4962"))
        assertContains(html, """hx-get="/jobs/4962"""")
        assertContains(html, "hx-trigger=\"every 5s [")
        assertContains(html, """hx-target="#job-4962"""")
        assertContains(html, "Running")
        assertContains(html, "Embedding")
        assertContains(html, "of <span>12,000</span>")
        assertContains(html, "(<span>25%</span>)")
        assertContains(html, "300/min")
        assertContains(html, "<span>30 min 00 s</span> left")
        assertContains(html, """role="progressbar"""")
        assertContains(html, """aria-valuenow="25"""")
        assertContains(html, """hx-post="/jobs/4962/stop"""")
        assertContains(html, """href="/jobs/4962"""")
        assertContains(html, "Details")
        assertFalse(html.contains("last checked"), html)
        assertFalse(html.contains("Elapsed <span>"), html)
        assertFalse(html.contains("may be stuck"), html)
        assertFalse(Regex("\\sth:").containsMatchIn(html), html)
    }

    @Test fun `compact state word and Stop keep stable ids so keyboard focus survives a poll swap`() {
        val html = renderCompact(running().copy(stopUrl = "/jobs/4962/stop"))
        assertContains(html, """id="job-4962-state"""")
        assertContains(html, """id="job-4962-stop"""")
        // Same ids on every poll render (the id comes from the caller, not from the job's values).
        val later = renderCompact(running().copy(stopUrl = "/jobs/4962/stop", done = 4000))
        assertContains(later, """id="job-4962-state"""")
        assertContains(later, """id="job-4962-stop"""")
    }

    @Test fun `compact polling skips a tick while its own detail card is open, the full form does not`() {
        val filter = "[!this.querySelector('[popover]:not(.hidden), [data-hover-card-trigger]:hover')]"
        val compact = renderCompact(running())
        assertContains(compact.replace("&#39;", "'"), "hx-trigger=\"every 5s $filter\"")
        assertContains(compact, """popover="auto"""") // the card the filter looks for
        assertEquals("every 5s $filter", running().compactPollTrigger)
        assertEquals("every 10s $filter", running().copy(pollSeconds = 10).compactPollTrigger)
        // Full form: untouched.
        assertContains(render(running()), """hx-trigger="every 5s"""")
        // A finished job has no trigger at all, filtered or not.
        val done = renderCompact(running().copy(state = JobProgressState.SUCCEEDED, finishedAt = t0.plusSeconds(600)))
        assertFalse(done.contains("hx-trigger"), done)
    }

    @Test fun `compact detail card keeps started updated started-by and the breakdown`() {
        val html = renderCompact(running().copy(startedBy = "sean"))
        assertContains(html, "2026-11-28 10:00:00")
        assertContains(html, "2026-11-28 10:09:50")
        assertContains(html, "sean")
        assertContains(html, "2,900")
        assertContains(html, """id="job-4962-detail"""")
        assertContains(html, """data-hover-card-trigger="job-4962-detail"""")
        assertFalse(html.contains("title="), html)
    }

    @Test fun `compact without a total shows count and rate but no bar`() {
        val html = renderCompact(running().copy(total = null))
        assertContains(html, "3,000")
        assertContains(html, "300/min")
        assertFalse(html.contains("progressbar"), html)
        assertFalse(html.contains(" left"), html)
        assertFalse(html.contains("of <span>"), html)
    }

    @Test fun `compact Stop and Details are absent unless given, and Stop never shows on a finished job`() {
        val plain = renderCompact(running())
        assertFalse(plain.contains("hx-post"), plain)
        assertFalse(plain.contains("Details</a>"), plain)
        val done = renderCompact(running().copy(state = JobProgressState.SUCCEEDED, finishedAt = t0.plusSeconds(600), stopUrl = "/s"))
        assertFalse(done.contains("hx-post"), done)
    }

    @Test fun `compact waiting state shows the caller text and no bar or counts`() {
        val html = renderCompact(JobProgress(
            state = JobProgressState.QUEUED, pollUrl = "/jobs/1", now = t0, zone = ZoneOffset.UTC,
            waitingText = "Waiting for the mailbox lock", done = 0, total = 10,
        ))
        assertContains(html, "Queued")
        assertContains(html, "Waiting for the mailbox lock")
        assertContains(html, """hx-get="/jobs/1"""")
        assertFalse(html.contains("progressbar"), html)
        assertFalse(html.contains("of <span>"), html)
    }

    @Test fun `compact stalled job adds the warning line without role alert`() {
        val html = renderCompact(running(lastProgressSecs = 300))
        assertContains(html, "No progress for <span>5 min 00 s</span>")
        assertFalse(html.contains("role=\"alert\""), html)
    }

    @Test fun `compact failed job stops polling and shows the error line and full error in the card`() {
        val html = renderCompact(running().copy(state = JobProgressState.FAILED, finishedAt = t0.plusSeconds(120), errorSummary = "Solr timed out"))
        assertFalse(html.contains("hx-get"), html)
        assertFalse(html.contains("hx-trigger"), html)
        assertContains(html, "Failed")
        assertContains(html, """class="text-bad text-xs truncate"""")
        assertContains(html, "Solr timed out")
        assertContains(html, "took <span>2 min 00 s</span>")
    }

    @Test fun `compact partial result is a finished job with failures and shows the breakdown line`() {
        val job = running().copy(state = JobProgressState.SUCCEEDED, finishedAt = t0.plusSeconds(600), done = 12000)
        assertTrue(job.partial)
        val html = renderCompact(job)
        assertContains(html, "Partial")
        assertContains(html, """data-job-partial="true"""")
        assertContains(html, "40</span> failed")
        assertFalse(html.contains("hx-get"), html)
    }

    @Test fun `compact done job is not partial, stops polling and links the results`() {
        val html = renderCompact(running().copy(
            state = JobProgressState.SUCCEEDED, finishedAt = t0.plusSeconds(600), done = 12000, failed = 0,
            resultsHref = "/triage/4962", resultsLabel = "Open term triage",
        ))
        assertFalse(html.contains("Partial"), html)
        assertFalse(html.contains("hx-get"), html)
        assertContains(html, "Succeeded")
        assertContains(html, "Open term triage")
    }

    @Test fun `full form ignores the compact-only fields`() {
        val base = render(running())
        assertEquals(base, render(running().copy(stopUrl = "/s", detailsHref = "/d", startedBy = "sean", waitingText = "w")))
    }
}
