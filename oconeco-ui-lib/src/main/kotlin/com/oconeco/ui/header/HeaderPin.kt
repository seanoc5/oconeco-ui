package com.oconeco.ui.header

/**
 * How the site header is pinned (oconeco-ui#197, an EXPERIMENT: [ALWAYS] stays every app's default
 * until the operator picks another). [id] is the value of `<html data-header="…">`, the selector
 * in `static/oconeco/css/header-pin.css`, the radio value in the `oconeco/header-pin` fragment and
 * what an app stores with the user's other view prefs.
 */
enum class HeaderPin(val id: String, val label: String, val description: String) {
    /** Today's header: pinned to the top at every size. */
    ALWAYS("always", "Always pinned", "Stays at the top at every size."),

    /** Never pinned. On a phone it scrolls off with the page and slides back on a scroll up. */
    SCROLL("scroll", "Scrolls away", "Scrolls off with the page. On a phone, scrolling up brings it back."),

    /** Pinned on large screens; on a phone it hides when you scroll down and returns when you scroll up. */
    LARGE("large", "Pinned on large", "Pinned on wide screens. On a phone it hides as you scroll down and returns as you scroll up."),
    ;

    companion object {
        val DEFAULT: HeaderPin = ALWAYS

        /**
         * The choice for a saved or posted [raw] id. Null, blank, retired or foreign values give
         * [DEFAULT] without error (a stored value is untrusted input).
         */
        fun resolve(raw: String?): HeaderPin = entries.firstOrNull { it.id == raw } ?: DEFAULT
    }
}
