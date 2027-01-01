package com.oconeco.ui.panel

/**
 * One viewer's remembered state for one `oconeco/panel` (collapse + height resize), one
 * `oconeco/split` column splitter (start-column width), or the Heuresis search dialog (panel id
 * `heuresis`: position, size and last tab; docs/proposals/2026-11-30-omnibar-tabs.md). A consuming
 * app stores these its own way, keyed by panel or splitter id, and hands the page a
 * `panelStates: Map<String, PanelState>` model attribute; the fragments read it, so no caller passes
 * anything. A null field means "app default": open, natural height, the splitter's own default
 * width, a centred dialog on the All tab.
 *
 * panel.js, split.js and command-palette.js PUT changes to the URL in
 * `<meta name="oconeco-panel-prefs-url">` as [PanelStateUpdate] JSON, one field at a time.
 */
data class PanelState(
    val open: Boolean? = null,
    val heightPx: Int? = null,
    val widthPct: Int? = null,
    val leftPx: Int? = null,
    val topPx: Int? = null,
    val widthPx: Int? = null,
    val tab: String? = null,
    /** `basic` or `advanced`: a page type's detail-page view mode (panel id `view-mode:<pageType>`, `oconeco/view-mode`). */
    val view: String? = null,
    /** Heuresis' "Meaning, not just words" Method checkbox (panel id `heuresis`): ask the search endpoint for semantic matching on Enter. */
    val semantic: Boolean? = null,
    /** Where Ask shows its answer (panel id `heuresis`): `page` (default when null) or `panel` (the side panel). */
    val askIn: String? = null,
    /** Whether Ask answers render as markdown (panel id `heuresis`): null means on. */
    val askMarkdown: Boolean? = null,
    /** How the command palette lays out results (panel id `heuresis`, issue #232): `flat` (default when null) or `grouped`. */
    val layout: String? = null,
    /**
     * Where a master/detail row puts its details card (panel id = the row's split id, `oconeco/master-detail`,
     * issue #273): `next-to` (side by side with a drag handle; the default when null) or `below` (stacked under the list).
     */
    val placement: String? = null,
)

/**
 * The body the scripts send: [panelId] plus exactly one of [open], [heightPx], [widthPct], [leftPx],
 * [topPx], [widthPx], [tab], [view], [semantic], [askIn], [askMarkdown], [layout] or [placement].
 */
data class PanelStateUpdate(
    val panelId: String,
    val open: Boolean? = null,
    val heightPx: Int? = null,
    val widthPct: Int? = null,
    val leftPx: Int? = null,
    val topPx: Int? = null,
    val widthPx: Int? = null,
    val tab: String? = null,
    val view: String? = null,
    val semantic: Boolean? = null,
    val askIn: String? = null,
    val askMarkdown: Boolean? = null,
    val layout: String? = null,
    val placement: String? = null,
) {
    /** True when exactly one state field is set -- what an app's save endpoint should require. */
    val isSingleField: Boolean
        get() = listOfNotNull(open, heightPx, widthPct, leftPx, topPx, widthPx, tab, view, semantic, askIn, askMarkdown, layout, placement).size == 1

    /**
     * False for a [tab] that is not a short lowercase id (`all`, `places`, `ask`, ...) or a [view] other
     * than `basic`/`advanced` or an [askIn] other than `page`/`panel` or a [layout] other than `flat`/`grouped` or a [placement] other than `next-to`/`below`: reject it with a 400.
     */
    val isValid: Boolean
        get() = (tab == null || TAB_ID.matches(tab)) && (view == null || view in VIEW_MODES) && (askIn == null || askIn in ASK_IN) && (layout == null || layout in LAYOUTS) && (placement == null || placement in PLACEMENTS)

    /** Applies this update over [current] (null = nothing saved yet), clamping silly sizes and positions. */
    fun applyTo(current: PanelState?): PanelState {
        val base = current ?: PanelState()
        return base.copy(
            open = open ?: base.open,
            heightPx = heightPx?.coerceIn(MIN_HEIGHT_PX, MAX_HEIGHT_PX) ?: base.heightPx,
            widthPct = widthPct?.coerceIn(MIN_WIDTH_PCT, MAX_WIDTH_PCT) ?: base.widthPct,
            leftPx = leftPx?.coerceIn(0, MAX_POSITION_PX) ?: base.leftPx,
            topPx = topPx?.coerceIn(0, MAX_POSITION_PX) ?: base.topPx,
            widthPx = widthPx?.coerceIn(MIN_WIDTH_PX, MAX_WIDTH_PX) ?: base.widthPx,
            tab = tab?.takeIf { TAB_ID.matches(it) } ?: base.tab,
            view = view?.takeIf { it in VIEW_MODES } ?: base.view,
            semantic = semantic ?: base.semantic,
            askIn = askIn?.takeIf { it in ASK_IN } ?: base.askIn,
            askMarkdown = askMarkdown ?: base.askMarkdown,
            layout = layout?.takeIf { it in LAYOUTS } ?: base.layout,
            placement = placement?.takeIf { it in PLACEMENTS } ?: base.placement,
        )
    }

    companion object {
        const val MIN_HEIGHT_PX = 48
        const val MAX_HEIGHT_PX = 4000

        /** Outer bounds for any splitter; split.js clamps tighter (30-80% by default). */
        const val MIN_WIDTH_PCT = 10
        const val MAX_WIDTH_PCT = 90

        /** A floating dialog's box; the script clamps it to the viewport again on every open. */
        const val MAX_POSITION_PX = 10000
        const val MIN_WIDTH_PX = 160
        const val MAX_WIDTH_PX = 8000
        const val MAX_TAB_LENGTH = 24

        /** The two detail-page view modes (`oconeco/view-mode`); Basic is the default when nothing is saved. */
        val VIEW_MODES = setOf("basic", "advanced")
        /** Ask's two places to show an answer; a full page is the default when nothing is saved (decided 2026-12-09). */
        val ASK_IN = setOf("page", "panel")
        /** The palette's two result layouts (issue #232); Flat is the default when nothing is saved (decided 2026-12-10). */
        val LAYOUTS = setOf("flat", "grouped")
        /** A master/detail row's two details placements (issue #273); `next-to` is the default when nothing is saved. */
        val PLACEMENTS = setOf("next-to", "below")
        private val TAB_ID = Regex("^[a-z][a-z-]{0,${MAX_TAB_LENGTH - 1}}$")
    }
}
