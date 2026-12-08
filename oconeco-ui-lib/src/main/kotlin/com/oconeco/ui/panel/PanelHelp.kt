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
 */
data class PanelHelp(
    val text: String,
    val keys: List<String> = emptyList(),
    val moreHref: String? = null,
)
