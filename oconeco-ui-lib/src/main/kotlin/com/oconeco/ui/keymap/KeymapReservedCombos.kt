package com.oconeco.ui.keymap

/**
 * Server-side mirror of `keymap.js`'s `isReservedStep`/`findReservedStep` (issue #1067's guard,
 * issue #1204's settings page). The two must stay logically identical -- a combo the client would
 * refuse at `register()` time must never be accepted here, or a stored override could sail past
 * this endpoint and then simply never fire once `keymap.js` re-derives the same refusal client
 * side. Kept here as its own object (not inside [KeymapPrefsService]) so [KeymapReservedCombosTest]
 * can exercise it without any Spring context.
 */
object KeymapReservedCombos {
    private val RESERVED_LETTERS = setOf("w", "t", "n", "tab", "l", "q")

    /** The first reserved step found across every step of every chord in [keys], or null if none clash. */
    fun findReservedStep(keys: List<String>): String? {
        for (chord in keys) {
            for (step in chord.trim().split(Regex("\\s+"))) {
                if (isReservedStep(step)) return step
            }
        }
        return null
    }

    fun isReservedStep(step: String): Boolean {
        val parts = step.split("+")
        if (parts.size < 2) return false
        val mods = parts.dropLast(1)
        val key = parts.last()
        val hasCtrlOrMod = mods.any { it == "Control" || it == "Meta" || it == "\$mod" }
        val hasAlt = mods.any { it == "Alt" }
        if (hasCtrlOrMod && key.lowercase() in RESERVED_LETTERS) return true
        if (Regex("^[0-9]$").matches(key)) return true
        if (hasAlt && Regex("^[a-zA-Z]$").matches(key)) return true
        return false
    }
}
