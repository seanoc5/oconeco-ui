package com.oconeco.ui.panel

/**
 * One viewer's remembered state for one `oconeco/panel` (collapse + height resize). A consuming
 * app stores these its own way, keyed by panel id, and hands the page a
 * `panelStates: Map<String, PanelState>` model attribute; the fragment reads it, so no caller
 * passes anything. A null field means "app default": open, natural height.
 *
 * panel.js PUTs changes to the URL in `<meta name="oconeco-panel-prefs-url">` as
 * [PanelStateUpdate] JSON, one field at a time.
 */
data class PanelState(
    val open: Boolean? = null,
    val heightPx: Int? = null,
)

/** The body panel.js sends: [panelId] plus exactly one of [open] or [heightPx]. */
data class PanelStateUpdate(
    val panelId: String,
    val open: Boolean? = null,
    val heightPx: Int? = null,
) {
    /** Applies this update over [current] (null = nothing saved yet), clamping silly heights. */
    fun applyTo(current: PanelState?): PanelState {
        val base = current ?: PanelState()
        return base.copy(
            open = open ?: base.open,
            heightPx = heightPx?.coerceIn(MIN_HEIGHT_PX, MAX_HEIGHT_PX) ?: base.heightPx,
        )
    }

    companion object {
        const val MIN_HEIGHT_PX = 48
        const val MAX_HEIGHT_PX = 4000
    }
}
