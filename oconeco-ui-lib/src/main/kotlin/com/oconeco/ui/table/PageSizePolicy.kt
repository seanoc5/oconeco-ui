package com.oconeco.ui.table

import org.slf4j.LoggerFactory

/**
 * The one page-size rule for every kit table (issue #1329, epic #1091, UI policy §5 "Paging and
 * sorting"; carved out of corpusminder in issue #1363 -- this generic, role-agnostic half moved
 * here, while the consuming app's own `PageSizePolicy` facade (same name, its own `web.table`
 * package) adapts its `User`/role type onto [elevated] so every pre-existing call site keeps its
 * original `User?`-based signature unchanged): default [DEFAULT] (20) for main tables and
 * [RAIL_DEFAULT] (10) for side-card / right-rail tables (oconeco-ui#272), [BASE_OPTIONS] for
 * everyone, [ELEVATED_OPTIONS] (adding 500/1000) for an [elevated] caller. [TableModelBuilder] and
 * a consuming app's own view-prefs defaulting both read this object rather than carrying their
 * own hard-coded sets.
 *
 * **Server-side enforcement, never just hiding options**: [clamp] is the one place a raw request
 * `size` becomes a safe value to actually query with -- a value above the caller's maximum is
 * clamped down (with a `debug` log), never a 500; a value under the maximum but not one of the
 * listed options is left as-is (deep links keep working).
 *
 * A page needing a lower ceiling than the role maximum (e.g. a heavy join) calls
 * [TableModelBuilder.pageSizeOptions] with its own capped list instead of this object's -- never a
 * list that goes *above* the role maximum.
 */
object PageSizePolicy {
    private val log = LoggerFactory.getLogger(PageSizePolicy::class.java)

    /** Default page size for main tables (index/list pages and main-column detail cards). */
    const val DEFAULT = 20

    /** Default page size for side-card / right-rail tables (oconeco-ui#272). */
    const val RAIL_DEFAULT = 10

    /** Offered to every signed-in viewer, GUEST included. */
    val BASE_OPTIONS = listOf(10, 20, 50, 100, 200)

    /** Offered to an [elevated] caller (an app's own POWER_USER-and-above equivalent) on top of [BASE_OPTIONS]. */
    val ELEVATED_OPTIONS = BASE_OPTIONS + listOf(500, 1000)

    /** The page-size choices an [elevated] caller should be offered -- [ELEVATED_OPTIONS] when true, [BASE_OPTIONS] otherwise (including an anonymous/unauthenticated caller). */
    fun optionsFor(elevated: Boolean): List<Int> = if (elevated) ELEVATED_OPTIONS else BASE_OPTIONS

    /** The largest size an [elevated] caller may ever request -- the last entry of [optionsFor]. */
    fun maxFor(elevated: Boolean): Int = optionsFor(elevated).last()

    /**
     * [requestedSize] clamped into `1..`[maxFor] for [elevated], with a `debug` log when the upper
     * bound actually binds -- never clamped *up*, and never rejects (a 500 is never the right
     * response to a bad `size` query param). [subjectId] is an opaque id (e.g. the caller's user
     * id) logged alongside a clamp, purely for diagnostics.
     */
    fun clamp(requestedSize: Int, elevated: Boolean, subjectId: Any? = null): Int =
        clampToMax(requestedSize, maxFor(elevated), subjectId)

    /**
     * [clamp] for a caller already gated to the app's own top role at the call site (e.g. an
     * ADMIN-only controller): [ELEVATED_OPTIONS]'s own maximum applies unconditionally and there's
     * nothing to resolve [elevated] from.
     */
    fun clampElevated(requestedSize: Int): Int = clampToMax(requestedSize, ELEVATED_OPTIONS.last(), subjectId = null)

    private fun clampToMax(requestedSize: Int, max: Int, subjectId: Any?): Int {
        if (requestedSize in 1..max) return requestedSize
        val clamped = requestedSize.coerceIn(1, max)
        log.debug("Clamping requested page size to the caller's maximum: requestedSize={}, clamped={}, max={}, subjectId={}", requestedSize, clamped, max, subjectId)
        return clamped
    }
}
