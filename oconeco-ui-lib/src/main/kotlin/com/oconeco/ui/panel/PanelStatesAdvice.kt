package com.oconeco.ui.panel

import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.web.bind.annotation.ControllerAdvice
import org.springframework.web.bind.annotation.ModelAttribute

/** How an app looks up the current viewer's saved panel states (keyed by panel id). */
fun interface PanelStateSource {
    fun statesFor(request: HttpServletRequest): Map<String, PanelState>
}

/**
 * Puts the viewer's `panelStates` on every HTMX response (`HX-Request` header), so a swapped
 * `oconeco/panel` or `oconeco/mini-table` card keeps its collapsed / resized state without each
 * search, sort or page endpoint remembering to add the attribute (oconeco-ui#45).
 *
 * The library has no auto-configuration: an app registers one bean,
 * `@Bean fun panelStatesAdvice(store: MyPrefs) = PanelStatesAdvice { req -> store.panelStates(req) }`.
 * Register it only through that `@Bean`, and never widen an app's component scan (`scanBasePackages`,
 * `@ComponentScan`) to `com.oconeco.ui`: `@ControllerAdvice` is also a stereotype, so a scan would
 * pick the class up itself, failing at startup with no [PanelStateSource] bean or registering twice
 * beside the `@Bean`.
 * Non-HTMX requests get an empty map, so a full-page controller that sets its own `panelStates`
 * still wins (handler model entries override advice ones).
 *
 * It is not scoped to particular controllers, so [PanelStateSource.statesFor] runs on every HTMX
 * request (JSON and prefs POSTs included): keep it cheap and return an empty map when nobody is
 * logged in.
 */
@ControllerAdvice
class PanelStatesAdvice(private val source: PanelStateSource) {
    @ModelAttribute("panelStates")
    fun panelStates(request: HttpServletRequest): Map<String, PanelState> =
        if (request.getHeader(HX_REQUEST).equals("true", ignoreCase = true)) lookup(request)
        else emptyMap()

    /** A failing lookup (say a database hiccup) must not turn every swap into a 500: the card falls back to open. */
    private fun lookup(request: HttpServletRequest): Map<String, PanelState> =
        try {
            source.statesFor(request)
        } catch (e: Exception) {
            log.warn("Panel state lookup failed; rendering panels with default state", e)
            emptyMap()
        }

    companion object {
        private val log = LoggerFactory.getLogger(PanelStatesAdvice::class.java)
        const val HX_REQUEST = "HX-Request"
    }
}
