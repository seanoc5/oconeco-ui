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
 * **Query state vs presentation state (issue #342, amends UI-TBL-24).** A request carrying *any* of
 * [tableParams] is an existing, already-stated view: its *query state* (sort, filters, search,
 * page, search engines, filter-panel flag) comes only from its own URL and app defaults, never
 * from saved prefs, so two tabs stay independent. Its *presentation state* (`size`, `cols` with
 * their order) is still filled from saved prefs when the URL does not carry that parameter
 * itself (checking the *name's presence* on the raw request, not a bound value, so `size` sent
 * with the default value counts as explicit, and `cols=_default` counts as explicit). The saved
 * `size` is the one exception: it is not applied to a link that points at a later page (`page`
 * present and not 0; pages are 0-based; an unparsable `page` counts as later), because a different
 * size would change which rows that page shows. Saved `cols` is still added there. A request
 * with none of [tableParams] (a menu link, a bookmark, a new tab) is fresh and gets every saved
 * value. Either way the redirect is written as ordinary query params, so the URL shows the real
 * state and a reload is stable. The incoming query string is kept verbatim (repeated names,
 * encoded values, app params outside [tableParams]); only the missing saved params are appended,
 * so the redirected URL carries every presentation param that can be applied and does not
 * redirect again. An HTMX partial request (`HX-Request` set, not boosted) is never redirected.
 * Density is not a saved field yet, so it is not handled here.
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
        val fresh = tableParams.none { request.getParameter(it) != null }
        val hasSize = request.getParameter("size") != null
        val hasCols = request.getParameter("cols") != null
        // A saved size would shift a link that points at a later page (pages are 0-based), so it is
        // withheld there. An unparsable page counts as "later" too: do not guess.
        val pageParam = request.getParameter("page")
        val laterPage = pageParam != null && pageParam.trim().toIntOrNull() != 0
        val sizeFillable = !hasSize && !laterPage
        // Nothing left to fill: skip the saved-prefs read entirely.
        if (!fresh && !sizeFillable && hasCols) return null
        val resolvedPrefs = prefs() ?: return null

        val builder = UriComponentsBuilder.fromPath(baseUrl)
        var applied = false

        if (sizeFillable && resolvedPrefs.pageSize != null) {
            if (resolvedPrefs.pageSize in pageSizeOptions) {
                builder.queryParam("size", resolvedPrefs.pageSize)
                applied = true
            } else {
                log.debug("Ignoring saved pageSize outside allowed options: viewKey={}, pageSize={}", viewKey, resolvedPrefs.pageSize)
            }
        }
        if (fresh && resolvedPrefs.sortBy != null) {
            if (resolvedPrefs.sortBy in allowedSortFields) {
                val dir = if (resolvedPrefs.sortDir.equals("asc", ignoreCase = true)) "asc" else "desc"
                builder.queryParam("sort", TableModelBuilder.encodeQueryValue("${resolvedPrefs.sortBy},$dir"))
                applied = true
            } else {
                log.debug("Ignoring saved sortBy not in allowedSortFields: viewKey={}, sortBy={}", viewKey, resolvedPrefs.sortBy)
            }
        }
        if (fresh && resolvedPrefs.filterPanelOpen == true) {
            builder.queryParam(filtersOpenParam, true)
            applied = true
        }
        if (!hasCols && resolvedPrefs.columns != null) {
            val filtered = resolvedPrefs.columns!!.filter { it in allowedColumnKeys }
            if (allowedColumnKeys.isNotEmpty() && filtered.size == resolvedPrefs.columns!!.size) {
                builder.queryParam("cols", TableModelBuilder.encodeQueryValue(filtered.joinToString(",")))
                applied = true
            } else {
                log.debug("Ignoring saved columns not all in allowedColumnKeys: viewKey={}, columns={}", viewKey, resolvedPrefs.columns)
            }
        }
        if (fresh && resolvedPrefs.searchEngines != null) {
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
        val added = builder.build(true).query
        val existing = request.queryString
        val url = if (existing.isNullOrEmpty()) "$baseUrl?$added" else "$baseUrl?$existing&$added"
        return "redirect:$url"
    }
}
