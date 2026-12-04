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

    private fun tone(raw: String?): String {
        val s = raw?.lowercase().orEmpty()
        return when {
            "danger" in s || "bad" in s || "error" in s -> "bad"
            "warn" in s -> "warn"
            "success" in s || "ok" in s -> "ok"
            "info" in s || "primary" in s -> "info"
            else -> "neutral"
        }
    }
}
