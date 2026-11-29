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
}
