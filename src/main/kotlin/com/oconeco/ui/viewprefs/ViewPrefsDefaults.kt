package com.oconeco.ui.viewprefs

import com.oconeco.ui.table.TableModelBuilder
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.web.util.UriComponentsBuilder

/**
 * Applies a viewer's saved [SavedViewPrefs] to a fresh `TableModel` page load (issue #1114, carved
 * out of corpusminder in issue #1363), per UI policy P7 ("state lives in the URL; preferences are
 * only defaults"). Takes [prefs] as a lazily-evaluated supplier, not the resolved value itself --
 * self-review on issue #1363 found the carve's first facade shape forced every caller to resolve
 * prefs (a persistence read) before this function's own early-return checks below ever ran, so an
 * HTMX partial or a request already carrying table params did that read for nothing on every
 * single request. Resolving "is there a signed-in viewer, and what did they save" is a consuming
 * app's own job (its own user/session type, its own persistence) either way; this function's only
 * input is the result, fetched at most once, only once this is confirmed to be a fresh load.
 *
 * **Fresh load only.** A request carrying *any* of [tableParams] -- this table's own page/size/
 * sort/filter query parameters, exactly as its controller binds them -- is an existing,
 * already-stated view: it renders from its own parameters plus app defaults, and saved prefs are
 * never gap-filled into it (checking the *name's presence* on the raw request, not a bound
 * value, is what lets this tell "no `size` param at all" apart from "`size` sent with the same
 * value as the default"). A request with none of them (a menu link, a bookmark, a new tab) is
 * fresh and gets redirected once onto the saved values, written as ordinary query params, so the
 * URL always shows the real state and a reload is stable. An HTMX partial request (`HX-Request`
 * set, not boosted) is never treated as fresh, even if it happens to carry none of [tableParams].
 *
 * **Saved values are untrusted input.** A saved `sortBy` outside [allowedSortFields] or a
 * `pageSize` outside [pageSizeOptions] is dropped silently (`debug` log) rather than redirecting
 * onto an invalid or unsortable param -- never a 500.
 *
 * [logSubjectId] is an opaque id (e.g. the viewer's user id) logged alongside a redirect or a
 * dropped value, purely for diagnostics; this function attaches no other meaning to it.
 */
object ViewPrefsDefaults {
    private val log = LoggerFactory.getLogger(ViewPrefsDefaults::class.java)

    fun redirectIfFresh(
        request: HttpServletRequest,
        prefs: () -> SavedViewPrefs?,
        viewKey: String,
        baseUrl: String,
        tableParams: Set<String>,
        allowedSortFields: Set<String>,
        pageSizeOptions: Set<Int>,
        filtersOpenParam: String = "filtersOpen",
        allowedColumnKeys: Set<String> = emptySet(),
        allowedEngineKeys: Set<String> = emptySet(),
        engineParam: String = "engines",
        logSubjectId: Any? = null,
    ): String? {
        if (request.getHeader("HX-Request") == "true" && request.getHeader("HX-Boosted") != "true") return null
        if (tableParams.any { request.getParameter(it) != null }) return null
        val resolvedPrefs = prefs() ?: return null

        val builder = UriComponentsBuilder.fromPath(baseUrl)
        var applied = false

        if (resolvedPrefs.pageSize != null) {
            if (resolvedPrefs.pageSize in pageSizeOptions) {
                builder.queryParam("size", resolvedPrefs.pageSize)
                applied = true
            } else {
                log.debug("Ignoring saved pageSize outside allowed options: viewKey={}, pageSize={}", viewKey, resolvedPrefs.pageSize)
            }
        }
        if (resolvedPrefs.sortBy != null) {
            if (resolvedPrefs.sortBy in allowedSortFields) {
                val dir = if (resolvedPrefs.sortDir.equals("asc", ignoreCase = true)) "asc" else "desc"
                builder.queryParam("sort", TableModelBuilder.encodeQueryValue("${resolvedPrefs.sortBy},$dir"))
                applied = true
            } else {
                log.debug("Ignoring saved sortBy not in allowedSortFields: viewKey={}, sortBy={}", viewKey, resolvedPrefs.sortBy)
            }
        }
        if (resolvedPrefs.filterPanelOpen == true) {
            builder.queryParam(filtersOpenParam, true)
            applied = true
        }
        if (resolvedPrefs.columns != null) {
            val filtered = resolvedPrefs.columns!!.filter { it in allowedColumnKeys }
            if (allowedColumnKeys.isNotEmpty() && filtered.size == resolvedPrefs.columns!!.size) {
                builder.queryParam("cols", TableModelBuilder.encodeQueryValue(filtered.joinToString(",")))
                applied = true
            } else {
                log.debug("Ignoring saved columns not all in allowedColumnKeys: viewKey={}, columns={}", viewKey, resolvedPrefs.columns)
            }
        }
        if (resolvedPrefs.searchEngines != null) {
            val engines = resolvedPrefs.searchEngines!!
            if (engines.isNotEmpty() && engines.all { it in allowedEngineKeys }) {
                engines.forEach { builder.queryParam(engineParam, TableModelBuilder.encodeQueryValue(it)) }
                applied = true
            } else {
                log.debug("Ignoring saved searchEngines not fully within allowedEngineKeys: viewKey={}, searchEngines={}", viewKey, resolvedPrefs.searchEngines)
            }
        }

        if (!applied) return null
        log.debug("Redirecting fresh load onto saved view prefs: viewKey={}, subjectId={}", viewKey, logSubjectId)
        return "redirect:" + builder.build(true).toUriString()
    }
}
