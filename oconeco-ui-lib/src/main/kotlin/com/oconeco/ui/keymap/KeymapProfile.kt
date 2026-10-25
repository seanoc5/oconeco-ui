package com.oconeco.ui.keymap

/**
 * Base layer under a user's own overrides (issue #1204). A profile supplies a default chord per
 * [KeymapAction.id]; [KeymapPrefsService.resolve] applies it first, then the user's own
 * `user_view_prefs` overrides on top, so "reset to default" always means "back to this profile",
 * not back to [STANDARD].
 */
enum class KeymapProfile(val displayLabel: String) {
    STANDARD("Standard"),
    VIM("Vim"),
    NUMBER_ROW("Number row"),
    ;

    companion object {
        fun fromStringOrNull(value: String?): KeymapProfile? =
            entries.firstOrNull { it.name.equals(value, ignoreCase = true) }
    }
}

object KeymapProfiles {
    /**
     * Vim's j/k, g-prefixed-nav feel is already a consuming app's own action catalog's default for
     * the table actions it covers (`table-expand.cursor-down`/`-up` already default to `j`/`k`
     * alongside the arrow keys) -- there is nothing left in the v1 rebindable catalog for this profile to
     * actually remap differently from [STANDARD]. Likewise [NUMBER_ROW]: the digit-driven actions
     * it would target are exactly the ones a consuming app's own catalog leaves out of its
     * rebindable list for clash safety -- they share a [KeymapScope] with another listener that
     * catalog's own [KeymapCatalog.inScope] clash check can't see, so exposing them here risks a
     * rebind that silently double-fires (corpusminder's `KeymapActionCatalog` KDoc documents the
     * concrete case: `concepts.section-*` vs. the vocab-panel digit chords). Both profiles are real
     * (selectable, stored, resolved) but currently resolve identically to [STANDARD]; this is an
     * honest placeholder, not a bug -- see this issue's PR body for the follow-up once the
     * concepts-page listeners are unified and a digit-based profile has somewhere safe to apply.
     */
    private val overrides: Map<KeymapProfile, Map<String, String>> = mapOf(
        KeymapProfile.STANDARD to emptyMap(),
        KeymapProfile.VIM to emptyMap(),
        KeymapProfile.NUMBER_ROW to emptyMap(),
    )

    /** [profile]'s chord for [actionId], or null to fall back to [KeymapAction.defaultKeys]. */
    fun keysFor(profile: KeymapProfile, actionId: String): String? = overrides[profile]?.get(actionId)

    /**
     * First-visit suggestion from [userAgent] (issue #1204 AC: "suggests a profile from browser+OS
     * ... but never auto-applies without a click"). Always [KeymapProfile.STANDARD] today: with
     * every profile currently resolving identically (see [overrides]'s KDoc), a browser/OS-aware
     * suggestion has no actual divergent profile to steer a Firefox/Linux user toward yet, and
     * returning anything else here would be a cosmetic suggestion with no behavioural backing. The
     * [userAgent] parameter is kept so the settings page can already pass it through, and so this
     * function has the one place to grow real logic once a profile diverges.
     */
    fun suggest(userAgent: String?): KeymapProfile = KeymapProfile.STANDARD
}
