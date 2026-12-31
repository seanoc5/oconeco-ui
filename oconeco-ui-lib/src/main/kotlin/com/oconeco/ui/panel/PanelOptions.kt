package com.oconeco.ui.panel

/**
 * Optional Kotlin form of the `opts` argument of `oconeco/panel :: box(id, title, body, opts)`
 * (oconeco-ui#344). A template may instead pass an inline map and never touch this class:
 * `${ {open: false, resizable: false, help: group.help} }`. Both reach the fragment as a
 * `Map<String, Any?>`, so this class IS a read-only map holding only the options that were set.
 *
 * Unset (null) options are left out, so the fragment's defaults apply: open, resizable, fit-to-
 * viewport, `h2`, not advanced, no help. The accepted key names are [KEYS]; `tests/templates/check.mjs`
 * (rule `panel-option-keys`) rejects any other key written in an inline map, and a test keeps the two
 * lists equal.
 *
 * @property open first-sight state when the viewer has no saved open/closed choice (default true)
 * @property resizable false adds `resize-none` to the body (fixed fact block, one-line form)
 * @property fit false opts out of viewport-fit (default true)
 * @property headingLevel `h2` (default) through `h6`
 * @property help hover card and About popover ([PanelHelp])
 * @property bodyClass extra classes for the body, same meaning as the long overloads' `bodyClass`
 * @property cueClass classes appended to the section (`oc-standing-exploratory`, ...)
 * @property advanced true marks the panel Advanced for the Basic / Advanced view toggle
 * @property advancedCount how many items an advanced panel holds (null = unknown)
 * @property itemSingular word for one item in the "Advanced view: 2 citations" line
 * @property itemPlural word for several items there
 */
class PanelOptions private constructor(
    private val set: Map<String, Any?>,
) : Map<String, Any?> by set {

    constructor(
        open: Boolean? = null,
        resizable: Boolean? = null,
        fit: Boolean? = null,
        headingLevel: String? = null,
        help: PanelHelp? = null,
        bodyClass: String? = null,
        cueClass: String? = null,
        advanced: Boolean? = null,
        advancedCount: Int? = null,
        itemSingular: String? = null,
        itemPlural: String? = null,
    ) : this(
        linkedMapOf<String, Any?>(
            "open" to open,
            "resizable" to resizable,
            "fit" to fit,
            "headingLevel" to headingLevel,
            "help" to help,
            "bodyClass" to bodyClass,
            "cueClass" to cueClass,
            "advanced" to advanced,
            "advancedCount" to advancedCount,
            "itemSingular" to itemSingular,
            "itemPlural" to itemPlural,
        ).filterValues { it != null },
    )

    override fun toString(): String = "PanelOptions$set"

    companion object {
        /** Every option key `box` / `boxslots` understand, in documentation order. */
        val KEYS: List<String> = listOf(
            "open", "resizable", "fit", "headingLevel", "help", "bodyClass", "cueClass",
            "advanced", "advancedCount", "itemSingular", "itemPlural",
        )
    }
}
