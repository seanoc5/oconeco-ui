package com.oconeco.ui.panel

/**
 * The hover card on a panel's title (oconeco-ui#181), passed as the trailing `help` argument of
 * `oconeco/panel :: panelhelp(...)`: what the panel is for in one or two sentences, the keys that
 * act on it, and an optional "More" link to the fuller documentation. Policy: hover cards, never a
 * `title=` tooltip. A plain value, so a controller or a template can build one.
 *
 * @property text one or two sentences; shown as plain text (never HTML)
 * @property keys key labels to list under the text, e.g. `listOf("z", "Shift+J")`; empty draws none
 * @property moreHref where "More" leads; null draws no link
 * @property shows "About this card" (oconeco-ui#423): what the card shows; null falls back to [text]
 * @property howToRead how to read it; null omits the line
 * @property whenToUse when to use it; null omits the line
 * @property guideHref link to the guide from the About popover; null falls back to [moreHref]
 *
 * Every card with help also gets a visible `i` button after its title that opens the About popover
 * (policy UI-PNL-15). The popover reads: what it shows, how to read it, when to use it, guide link,
 * in that order, about 120 words at most ([aboutWordCount]; a lint-level limit, not enforced here).
 * The title's hover card stays as the short version. The new fields come last, so existing callers
 * `PanelHelp(text, keys, moreHref)` are unchanged.
 */
data class PanelHelp(
    val text: String,
    val keys: List<String> = emptyList(),
    val moreHref: String? = null,
    val shows: String? = null,
    val howToRead: String? = null,
    val whenToUse: String? = null,
    val guideHref: String? = null,
) {
    /** Words in the About popover's text (the three parts, or [text] when [shows] is null). */
    val aboutWordCount: Int
        get() = listOf(shows ?: text, howToRead, whenToUse)
            .sumOf { part -> part?.trim()?.split(Regex("\\s+"))?.count { it.isNotEmpty() } ?: 0 }
}
