package com.oconeco.ui.field

/**
 * Turns a caller's tone word into the badge classes `field.css` styles (oconeco-ui#136).
 * Used by `oconeco/field :: fieldBadgeRead` and the checkbox-group fragments, which take a
 * `badgeClass` argument. Accepts a bare tone (`ok`, `warn`, `bad`, `info`, `neutral`) or a legacy
 * Bootstrap-style string such as `badge bg-danger`; anything unrecognised (or null) is neutral.
 * Status colour never carries meaning alone: the badge text is always the value itself.
 */
object UiTone {
    @JvmStatic
    fun badge(raw: String?): String = "ui-badge ui-badge-" + tone(raw)

    /** Whole-token match (so "badge" never reads as "bad"); a "bg-"/"text-bg-" prefix is dropped. */
    private fun tone(raw: String?): String {
        val tokens = raw.orEmpty().lowercase().split(Regex("[\\s]+"))
            .map { it.removePrefix("text-bg-").removePrefix("bg-") }
        return when {
            tokens.any { it in BAD } -> "bad"
            tokens.any { it in WARN } -> "warn"
            tokens.any { it in OK } -> "ok"
            tokens.any { it in INFO } -> "info"
            else -> "neutral"
        }
    }

    private val BAD = setOf("bad", "danger", "error")
    private val WARN = setOf("warn", "warning")
    private val OK = setOf("ok", "success")
    private val INFO = setOf("info", "primary")
}
