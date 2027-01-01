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
import kotlin.test.assertFalse

/** oconeco/progress (oconeco-ui#347): both modes reuse the existing looks and share one ARIA contract. */
class ProgressFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }
    private val t0 = Instant.parse("2026-11-28T10:00:00Z")

    private fun job() = JobProgress(
        state = JobProgressState.RUNNING, pollUrl = "/jobs/4962", now = t0.plusSeconds(600),
        done = 3000, total = 12000, stage = "Embedding", startedAt = t0,
        lastProgressAt = t0.plusSeconds(300), stopUrl = "/jobs/4962/stop", zone = ZoneOffset.UTC,
    )

    private fun polled(j: JobProgress = job()) =
        engine.process("test/progress-callers", setOf("polled"), Context().apply { setVariable("job", j) })
            .replace(Regex("\\s+"), " ")

    private fun streamed() = engine.process("test/progress-callers", setOf("streamed"), Context()).replace(Regex("\\s+"), " ")

    private fun compact(j: JobProgress) =
        engine.process("test/job-progress-callers", setOf("jc"), Context().apply { setVariable("job", j) })
            .replace(Regex("\\s+"), " ")

    @Test fun `polled renders the compact job line with counts, rate, time left, stall warning and Stop`() {
        val html = polled()
        assertContains(html, """id="job-4962"""")
        assertContains(html, "oc-job-progress--compact")
        assertContains(html, "Embedding")
        assertContains(html, "of <span>12,000</span>")
        assertContains(html, "left")
        assertContains(html, "/min")
        assertContains(html, "may be stuck")
        assertContains(html, """id="job-4962-stop"""")
        assertFalse(Regex("\\sth:").containsMatchIn(html), html)
    }

    @Test fun `polled marks exactly the state word as the status region`() {
        val html = polled()
        assertEquals(1, Regex("""role="status"""").findAll(html).count(), html)
        assertContains(html, """id="job-4962-state"""")
        assertContains(html, """role="status"""")
        val stateTag = Regex("""<span[^>]*id="job-4962-state"[^>]*>""").find(html)!!.value
        assertContains(stateTag, """role="status"""")
    }

    @Test fun `polled has no outer live region , so the status word is the only one, and is otherwise the compact fragment`() {
        assertFalse(polled().contains("aria-live"), polled())
        assertContains(compact(job()), """aria-live="polite"""") // a direct compact caller keeps it
        // Only the role attribute and the outer aria-live differ from a direct jobProgressCompact call.
        assertEquals(
            compact(job()).replace(""" aria-live="polite"""", "").length + """ role="status"""".length,
            polled().length,
        )
    }

    @Test fun `a direct jobProgressCompact caller still renders without a role (unchanged)`() {
        assertFalse(compact(job()).contains("role=\"status\""))
    }

    @Test fun `streamed renders the working indicator with the step text as the only status region`() {
        val html = streamed()
        assertContains(html, """id="ask-progress"""")
        assertEquals(1, Regex("""role="status"""").findAll(html).count(), html)
        assertContains(html, """data-working-step role="status" aria-live="polite"""")
        assertContains(html, """data-working-elapsed aria-hidden="true"""")
        assertContains(html, "data-working-stop")
    }
}
