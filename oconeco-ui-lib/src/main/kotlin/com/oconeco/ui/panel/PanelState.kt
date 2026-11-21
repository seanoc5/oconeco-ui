package com.oconeco.ui.panel

/**
 * One viewer's remembered state for one `oconeco/panel` (collapse + height resize) or one
 * `oconeco/split` column splitter (start-column width). A consuming app stores these its own way,
 * keyed by panel or splitter id, and hands the page a `panelStates: Map<String, PanelState>` model
 * attribute; the fragments read it, so no caller passes anything. A null field means "app
 * default": open, natural height, the splitter's own default width.
 *
 * panel.js and split.js PUT changes to the URL in `<meta name="oconeco-panel-prefs-url">` as
 * [PanelStateUpdate] JSON, one field at a time.
 */
data class PanelState(
    val open: Boolean? = null,
    val heightPx: Int? = null,
    val widthPct: Int? = null,
)

/** The body panel.js / split.js send: [panelId] plus exactly one of [open], [heightPx] or [widthPct]. */
data class PanelStateUpdate(
    val panelId: String,
    val open: Boolean? = null,
    val heightPx: Int? = null,
    val widthPct: Int? = null,
) {
    /** True when exactly one state field is set -- what an app's save endpoint should require. */
    val isSingleField: Boolean
        get() = listOfNotNull(open, heightPx, widthPct).size == 1

    /** Applies this update over [current] (null = nothing saved yet), clamping silly heights and widths. */
    fun applyTo(current: PanelState?): PanelState {
        val base = current ?: PanelState()
        return base.copy(
            open = open ?: base.open,
            heightPx = heightPx?.coerceIn(MIN_HEIGHT_PX, MAX_HEIGHT_PX) ?: base.heightPx,
            widthPct = widthPct?.coerceIn(MIN_WIDTH_PCT, MAX_WIDTH_PCT) ?: base.widthPct,
        )
    }

    companion object {
        const val MIN_HEIGHT_PX = 48
        const val MAX_HEIGHT_PX = 4000

        /** Outer bounds for any splitter; split.js clamps tighter (30-80% by default). */
        const val MIN_WIDTH_PCT = 10
        const val MAX_WIDTH_PCT = 90
    }
}
