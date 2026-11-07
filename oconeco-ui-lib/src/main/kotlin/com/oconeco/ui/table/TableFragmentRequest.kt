package com.oconeco.ui.table

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse

/**
 * Issue #8: the one place that decides whether a request for an in-place ([TableModel.inPlace])
 * table wants just the `oconeco/table :: table` fragment or the whole page.
 *
 * htmx sends `HX-Request: true` on in-place sort/page clicks, but ALSO on a history-cache-miss
 * restore (Back/Forward after the cached snapshot was evicted), marked by
 * `HX-History-Restore-Request: true`. Answering that one with the bare fragment leaves the user on
 * a table with no page chrome. So the contract is: fragment only when `HX-Request` is set,
 * `HX-Boosted` is not (an `hx-boost` navigation swaps the whole body and needs the page), and
 * `HX-History-Restore-Request` is not; everything else gets the full page. Because one URL now has
 * two representations, the response must also send `Vary: HX-Request` (plus
 * `Vary: HX-History-Restore-Request` and `Vary: HX-Boosted`) so a cache never serves the fragment as the page.
 *
 * Usage in a controller: `if (TableFragmentRequest.wantsFragment(request, response)) "oconeco/table :: table" else "widgets/list"`.
 */
object TableFragmentRequest {
    /** True only for an in-place sort/page request; always adds the `Vary` headers to [response]. */
    fun wantsFragment(request: HttpServletRequest, response: HttpServletResponse): Boolean {
        response.addHeader("Vary", "HX-Request")
        response.addHeader("Vary", "HX-History-Restore-Request")
        response.addHeader("Vary", "HX-Boosted")
        return isFragmentRequest(request)
    }

    /** Header check alone, with no response side effect (use [wantsFragment] unless you set `Vary` yourself). */
    fun isFragmentRequest(request: HttpServletRequest): Boolean =
        request.getHeader("HX-Request") == "true" &&
            request.getHeader("HX-Boosted") != "true" &&
            request.getHeader("HX-History-Restore-Request") != "true"
}
