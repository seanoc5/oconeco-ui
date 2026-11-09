package com.oconeco.ui.theme

/** How much testing a theme has had (ruling 2026-11-08 on oconeco-ui PR #9, F4). */
enum class ThemeTier {
    /** Carries the contrast test and the corpusminder before/after screenshots. */
    SUPPORTED,

    /** Selectable, but the picker marks it "experimental"; promoted to supported at go-live. */
    EXPERIMENTAL,
}

/**
 * One theme in the shared set (oconeco-ui#7). [id] is the value of `<html data-theme="…">`, the
 * `[data-theme="…"]` block in `static/oconeco/css/themes.css`, and what an app stores in its own
 * `user_settings`. [appDefault] marks a theme that is some app's own default; those are offered
 * only by the app that names them (see [OconEcoThemes.forApp]).
 */
data class OconEcoTheme(
    val id: String,
    val label: String,
    val dark: Boolean,
    val tier: ThemeTier,
    val appDefault: Boolean = false,
) {
    val experimental: Boolean get() = tier == ThemeTier.EXPERIMENTAL
}

/**
 * The shared theme list plus the two decisions an app makes: its default and which themes to hide.
 * Colours live in `themes.css`; this is only the id/label/tier list the picker and the settings
 * code read, so ThemesCssContrastTest keeps the two in step.
 */
object OconEcoThemes {
    val CHARCOAL = OconEcoTheme("charcoal", "Charcoal", dark = false, ThemeTier.SUPPORTED, appDefault = true)
    val LEDGER_GREEN = OconEcoTheme("ledger-green", "Ledger green", dark = false, ThemeTier.SUPPORTED, appDefault = true)
    val PUBLIC_RECORD_BLUE = OconEcoTheme("public-record-blue", "Public-record blue", dark = false, ThemeTier.SUPPORTED, appDefault = true)
    val FEDERAL_TEAL = OconEcoTheme("federal-teal", "Federal teal", dark = false, ThemeTier.SUPPORTED, appDefault = true)
    val SLATE_INDIGO = OconEcoTheme("slate-indigo", "Slate indigo", dark = false, ThemeTier.SUPPORTED, appDefault = true)

    val NIGHT = OconEcoTheme("night", "Night", dark = true, ThemeTier.SUPPORTED)
    val HIGH_CONTRAST = OconEcoTheme("high-contrast", "High contrast", dark = false, ThemeTier.SUPPORTED)

    val HONEY_GOLD = OconEcoTheme("honey-gold", "Honey gold", dark = false, ThemeTier.EXPERIMENTAL)
    val PAPER = OconEcoTheme("paper", "Paper", dark = false, ThemeTier.EXPERIMENTAL)

    /** Every theme `themes.css` defines, in picker order: app defaults, then shared supported, then experimental. */
    val ALL: List<OconEcoTheme> = listOf(
        CHARCOAL, LEDGER_GREEN, PUBLIC_RECORD_BLUE, FEDERAL_TEAL, SLATE_INDIGO,
        NIGHT, HIGH_CONTRAST,
        HONEY_GOLD, PAPER,
    )

    fun find(id: String?): OconEcoTheme? = ALL.firstOrNull { it.id == id }

    /**
     * The themes one app offers, in picker order: its own default first, then the shared themes
     * (night, high contrast, then the experimental ones), minus anything in [hidden]. Only
     * experimental themes can be hidden: the app default, night and high contrast are the three
     * supported themes every app offers (ruling 2026-11-08), and high contrast is the
     * accessibility choice, so a [hidden] entry naming one of them is ignored.
     *
     * @throws IllegalArgumentException if [appDefault] is not one of the five app-default themes.
     */
    fun forApp(appDefault: OconEcoTheme, hidden: Set<String> = emptySet()): List<OconEcoTheme> {
        require(appDefault.appDefault && appDefault in ALL) { "${appDefault.id} is not an app-default theme" }
        return ALL.filter { it == appDefault || (!it.appDefault && (it.tier == ThemeTier.SUPPORTED || it.id !in hidden)) }
    }

    /**
     * The theme to render for a saved setting. A null, unknown or no-longer-offered id (a retired
     * theme, a hidden one, another app's default) gives [appDefault] without error.
     */
    fun resolve(savedId: String?, appDefault: OconEcoTheme, hidden: Set<String> = emptySet()): OconEcoTheme =
        forApp(appDefault, hidden).firstOrNull { it.id == savedId } ?: appDefault
}
