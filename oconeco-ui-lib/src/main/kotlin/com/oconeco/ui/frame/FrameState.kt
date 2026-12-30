package com.oconeco.ui.frame

import com.oconeco.ui.panel.PanelState

/**
 * The viewer's frame preferences (oconeco-ui#196, #273): whether the left menu is collapsed to an
 * icon rail, and whether work actions in the main area automatically enter focus mode. Stored in
 * the same per-user panel-prefs store as panel fold state, using only [PanelState.open] (zero new
 * columns needed in consuming apps):
 *
 * - [SIDEBAR_ID] `open=false` -> left menu collapsed to an icon rail (nothing saved = expanded)
 * - [AUTOFOCUS_ID] `open=true` -> auto focus on narrow main areas (`< 1100px`); `open=false` -> off
 * - [AUTOFOCUS_ALWAYS_ID] `open=true` -> auto focus on any desktop width (`lg+`), not only narrow
 *   main areas
 * - nothing saved -> auto focus is **off** (oconeco-ui#341); a viewer opts in via the Auto focus selector
 *
 * Pages always load in full view (with the saved sidebar rail state and any right helper rail
 * visible), and focus mode activates on demand — either manually (`Focus` / `Ctrl+Shift+\`) or
 * automatically when the viewer clicks a work trigger (`data-frame-focus-on="drill" | "select" | "work"`).
 * A full-page `drill` click carries focus across that single navigation via transient `sessionStorage`;
 * reloading or navigating via the menu always loads full view.
 *
 * [FOCUS_ID] and [AUTOENTERED_ID] are retained as constants for source compatibility with callers
 * written against the earlier sticky-focus draft, but [htmlClass] no longer emits `oc-frame-focus`
 * on initial render.
 */
object FrameState {
    const val SIDEBAR_ID = "frame.sidebar"
    const val AUTOFOCUS_ID = "frame.autofocus"
    const val AUTOFOCUS_ALWAYS_ID = "frame.autofocus.always"

    /** Legacy id from the sticky-focus draft; focus mode is now per-page (load full view). */
    const val FOCUS_ID = "frame.focus"

    /** Legacy id from the sticky-focus draft; drill handoff now uses one-shot sessionStorage. */
    const val AUTOENTERED_ID = "frame.autoentered"

    const val CLASS_COLLAPSED = "oc-frame-collapsed"
    const val CLASS_FOCUS = "oc-frame-focus"
    const val CLASS_AUTO = "oc-frame-auto"

    enum class AutoFocusMode(val id: String) {
        OFF("off"),
        NARROW("narrow"),
        ALWAYS("always"),
    }

    fun isCollapsed(states: Map<String, PanelState>?): Boolean = states?.get(SIDEBAR_ID)?.open == false

    fun isAutoFocus(states: Map<String, PanelState>?): Boolean = autoFocusMode(states) != AutoFocusMode.OFF

    fun isAutoFocusAlways(states: Map<String, PanelState>?): Boolean =
        autoFocusMode(states) == AutoFocusMode.ALWAYS

    fun autoFocusMode(states: Map<String, PanelState>?): AutoFocusMode =
        when {
            states?.get(AUTOFOCUS_ID)?.open == false -> AutoFocusMode.OFF
            states?.get(AUTOFOCUS_ALWAYS_ID)?.open == true -> AutoFocusMode.ALWAYS
            states?.get(AUTOFOCUS_ID)?.open == true -> AutoFocusMode.NARROW
            else -> AutoFocusMode.OFF
        }

    /** Legacy helper retained for compatibility; always false for new callers that load full view. */
    fun isFocus(states: Map<String, PanelState>?): Boolean = states?.get(FOCUS_ID)?.open == true

    /** Legacy helper retained for compatibility. */
    fun isAutoEntered(states: Map<String, PanelState>?): Boolean =
        isFocus(states) && states?.get(AUTOENTERED_ID)?.open == true

    /**
     * The classes for the `<html>` element on first paint. Emits [CLASS_COLLAPSED] when the user
     * collapsed the left menu; pages always load in full view (never sticky focus mode).
     */
    fun htmlClass(states: Map<String, PanelState>?): String =
        if (isCollapsed(states)) CLASS_COLLAPSED else ""
}
