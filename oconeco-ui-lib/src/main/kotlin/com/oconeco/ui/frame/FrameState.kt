package com.oconeco.ui.frame

import com.oconeco.ui.panel.PanelState

/**
 * The viewer's frame state (oconeco-ui#196): whether the left menu is an icon rail, whether focus
 * mode is on, whether drilling in may turn focus mode on by itself, and whether the current focus
 * mode was entered that way. Stored in the same per-user panel-prefs store as panel fold state,
 * under five fixed ids, each using only [PanelState.open]:
 *
 * - [SIDEBAR_ID] `open=false` -> the menu is collapsed to icons (nothing saved = expanded)
 * - [FOCUS_ID] `open=true` -> focus mode is on (nothing saved = off)
 * - [AUTOFOCUS_ID] `open=false` -> auto focus is off (nothing saved = on)
 * - [AUTOENTERED_ID] `open=true` -> the focus mode that is on was entered by a drill click, so the
 *   next page still treats leaving it as "stop auto focus here" (nothing saved = entered by hand).
 *   Only meaningful while [FOCUS_ID] is on; a drill click loads a new page, and page memory is gone.
 * - [AUTOLEFT_ID] `open=true` -> the viewer left an auto entry, so drills from every list stop
 *   entering focus until focus is turned on by hand or auto focus is re-enabled (nothing saved = armed).
 *
 * The templates read the same map (`panelStates`) directly; see `templates/oconeco/frame.html`.
 * This object is for Kotlin callers (a controller or advice that wants the root classes as a model
 * attribute) and keeps the rule in one tested place.
 */
object FrameState {
    const val SIDEBAR_ID = "frame.sidebar"
    const val FOCUS_ID = "frame.focus"
    const val AUTOFOCUS_ID = "frame.autofocus"
    const val AUTOENTERED_ID = "frame.autoentered"
    const val AUTOLEFT_ID = "frame.autoleft"

    const val CLASS_COLLAPSED = "oc-frame-collapsed"
    const val CLASS_FOCUS = "oc-frame-focus"
    const val CLASS_AUTO = "oc-frame-auto"
    const val CLASS_NOAUTO = "oc-frame-noauto"

    fun isCollapsed(states: Map<String, PanelState>?): Boolean = states?.get(SIDEBAR_ID)?.open == false

    fun isFocus(states: Map<String, PanelState>?): Boolean = states?.get(FOCUS_ID)?.open == true

    fun isAutoFocus(states: Map<String, PanelState>?): Boolean = states?.get(AUTOFOCUS_ID)?.open != false

    fun isAutoEntered(states: Map<String, PanelState>?): Boolean =
        isFocus(states) && states?.get(AUTOENTERED_ID)?.open == true

    fun isAutoLeft(states: Map<String, PanelState>?): Boolean = states?.get(AUTOLEFT_ID)?.open == true

    /** The classes for the `<html>` element, space separated; empty when the frame is as shipped. */
    fun htmlClass(states: Map<String, PanelState>?): String =
        listOfNotNull(
            CLASS_COLLAPSED.takeIf { isCollapsed(states) },
            CLASS_FOCUS.takeIf { isFocus(states) },
            CLASS_AUTO.takeIf { isAutoEntered(states) },
            CLASS_NOAUTO.takeIf { isAutoLeft(states) },
        ).joinToString(" ")
}
