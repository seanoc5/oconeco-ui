package com.oconeco.ui.job

import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Lifecycle of a polled job. Polling stops (no `hx-trigger`) once a state is [terminal]. */
enum class JobProgressState(val terminal: Boolean, val label: String) {
    QUEUED(false, "Queued"),
    RUNNING(false, "Running"),
    SUCCEEDED(true, "Succeeded"),
    FAILED(true, "Failed"),
    CANCELLED(true, "Cancelled"),
}

/**
 * View model for the shared job-progress fragment `oconeco/job-progress :: jobProgress(id, job)`
 * (oconeco-ui#72, policy section 5 "Long-running job status"). Pure Kotlin: the fragment only
 * prints these properties, so the arithmetic (percent, rate, ETA, stall) is unit-tested here.
 *
 * Counts are nullable because backends differ: pass what you have, the fragment omits the rest.
 * [done] is the "n" in "n of N"; [succeeded]/[failed]/[skipped] are optional breakdowns of it.
 * [lastProgressAt] is when [done] last changed; keep it on the job record, not on the poll, so a
 * stalled job is still stalled after a page reload.
 */
data class JobProgress(
    val state: JobProgressState,
    val pollUrl: String,
    val now: Instant,
    val done: Long? = null,
    val total: Long? = null,
    val succeeded: Long? = null,
    val failed: Long? = null,
    val skipped: Long? = null,
    val stage: String? = null,
    val startedAt: Instant? = null,
    val finishedAt: Instant? = null,
    val lastProgressAt: Instant? = null,
    val errorSummary: String? = null,
    val resultsHref: String? = null,
    val resultsLabel: String = "View results",
    val pollSeconds: Int = DEFAULT_POLL_SECONDS,
    val stallAfter: Duration = DEFAULT_STALL_AFTER,
    val zone: ZoneId = ZoneId.systemDefault(),
    // Compact form only (`jobProgressCompact`, oconeco-ui#483); the full form ignores these.
    /** Caller text for a queued job, e.g. "Waiting for the mailbox lock". Shown instead of the stage. */
    val waitingText: String? = null,
    /** Who started it; shown in the compact form's detail card. */
    val startedBy: String? = null,
    /** POST endpoint for the compact form's Stop control; null = no Stop. Shown only while running. */
    val stopUrl: String? = null,
    /** Link target for the compact form's Details control; null = no Details. */
    val detailsHref: String? = null,
    /** Compact form only: puts role="status" on the state word (the `oconeco/progress` contract, oconeco-ui#347). Default off, so existing callers render as before. */
    val statusRole: Boolean = false,
) {
    /** The same job with the `oconeco/progress` status role on; used by `oconeco/progress :: polled`. */
    fun withStatusRole(): JobProgress = copy(statusRole = true)

    val terminal: Boolean get() = state.terminal
    val stateLabel: String get() = state.label
    val pollTrigger: String get() = "every ${pollSeconds}s"

    /**
     * Compact form's poll trigger: same interval, but a tick is skipped while this fragment's own detail card
     * is open or its state word is waiting to open it (hover-card.js sets `data-hover-card-opening` for the ~400 ms delay only), because the swap would close it (oconeco-ui#483). Not `:hover`: touch browsers keep it after a tap and it outlives Escape under a still mouse (#486). `this` is the polled element (as in table.html).
     * The next tick after the card closes polls again, so no state is lost, only delayed.
     */
    val compactPollTrigger: String get() = "every ${pollSeconds}s [!this.querySelector('[popover]:not(.hidden), [data-hover-card-opening]')]"

    /** Percent complete, 0..100, or null when the total is unknown or zero. */
    val pct: Int? get() {
        val d = done ?: return null
        val t = total?.takeIf { it > 0 } ?: return null
        return (d.coerceAtLeast(0) * 100 / t).coerceIn(0, 100).toInt()
    }

    val hasCounts: Boolean get() = done != null

    /** Time the job has been (or was) running. Null until it has a start time. */
    val elapsed: Duration? get() {
        val s = startedAt ?: return null
        val end = if (terminal) (finishedAt ?: now) else now
        return Duration.between(s, end).takeIf { !it.isNegative } ?: Duration.ZERO
    }

    /** Items per minute over the whole run so far; null until there is progress and elapsed time. */
    val ratePerMin: Double? get() {
        val d = done?.takeIf { it > 0 } ?: return null
        val secs = elapsed?.seconds?.takeIf { it > 0 } ?: return null
        return d * 60.0 / secs
    }

    /** Estimated time left; null when not running, no rate, no total, or already complete. */
    val eta: Duration? get() {
        if (state != JobProgressState.RUNNING) return null
        val rate = ratePerMin ?: return null
        val remaining = (total ?: return null) - (done ?: return null)
        if (remaining <= 0) return null
        return Duration.ofSeconds((remaining * 60.0 / rate).toLong())
    }

    /** True when a running job's count has not moved for [stallAfter]. */
    val stalled: Boolean get() {
        if (state != JobProgressState.RUNNING) return false
        val ref = progressRef ?: return false
        return Duration.between(ref, now) >= stallAfter
    }

    /** Last-progress time, else the start time: the reference point for both [stalled] and [sinceProgressText]. */
    private val progressRef: Instant? get() = lastProgressAt ?: startedAt

    val sinceProgressText: String? get() =
        progressRef?.let { humanDuration(Duration.between(it, now)) }

    /** A finished job that did most of its work but had failures: the "partial result" of the compact form. */
    val partial: Boolean get() = state == JobProgressState.SUCCEEDED && (failed ?: 0) > 0

    /** Queued with caller-supplied waiting text. */
    val waiting: Boolean get() = state == JobProgressState.QUEUED && waitingText != null

    /** Compact-form state word: "Partial" for [partial], else [stateLabel]. */
    val compactLabel: String get() = if (partial) "Partial" else stateLabel

    val startedAtText: String? get() = startedAt?.let { STAMP.withZone(zone).format(it) }
    val lastProgressAtText: String? get() = lastProgressAt?.let { STAMP.withZone(zone).format(it) }

    val checkedAtText: String get() = CLOCK.withZone(zone).format(now)
    val pctText: String? get() = pct?.let { "$it%" }
    val doneText: String? get() = done?.let { count(it) }
    val totalText: String? get() = total?.let { count(it) }
    val succeededText: String? get() = succeeded?.let { count(it) }
    val failedText: String? get() = failed?.let { count(it) }
    val skippedText: String? get() = skipped?.let { count(it) }
    val elapsedText: String? get() = elapsed?.let { humanDuration(it) }
    val etaText: String? get() = eta?.let { humanDuration(it) }
    val rateText: String? get() = ratePerMin?.let {
        (if (it >= 10) String.format(Locale.ROOT, "%,.0f", it) else String.format(Locale.ROOT, "%.1f", it)) + "/min"
    }

    companion object {
        const val DEFAULT_POLL_SECONDS = 5
        val DEFAULT_STALL_AFTER: Duration = Duration.ofMinutes(2)
        private val CLOCK = DateTimeFormatter.ofPattern("HH:mm:ss")
        private val STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")

        fun count(n: Long): String = String.format(Locale.ROOT, "%,d", n)

        /** "42 s", "7 min 05 s", "1 h 05 min": two units at most, under a minute is seconds. */
        fun humanDuration(d: Duration): String {
            val s = d.seconds.coerceAtLeast(0)
            return when {
                s < 60 -> "$s s"
                s < 3600 -> "${s / 60} min ${String.format(Locale.ROOT, "%02d", s % 60)} s"
                else -> "${s / 3600} h ${String.format(Locale.ROOT, "%02d", (s % 3600) / 60)} min"
            }
        }
    }
}
