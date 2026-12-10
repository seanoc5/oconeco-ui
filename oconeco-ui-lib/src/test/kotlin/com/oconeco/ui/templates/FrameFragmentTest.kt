package com.oconeco.ui.templates

import com.oconeco.ui.frame.FrameState
import com.oconeco.ui.panel.PanelState
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse

class FrameFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(states: Map<String, PanelState>? = null): String =
        engine.process("test/frame-callers", setOf("root"), Context().apply {
            if (states != null) setVariable("panelStates", states)
        }).replace(Regex("\\s+"), " ")

    @Test
    fun `nothing saved renders an expanded menu with auto focus on`() {
        val html = render()
        assertFalse(html.contains("oc-frame-collapsed"), html)
        assertFalse(html.contains("oc-frame-focus"), html)
        assertContains(html, """aria-expanded="true"""")
        assertContains(html, """aria-controls="menu"""")
        assertContains(html, """data-frame="focus-exit"""")
        assertContains(html, "checked")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `a saved collapsed menu and focus mode render on first paint`() {
        val html = render(mapOf(
            FrameState.SIDEBAR_ID to PanelState(open = false),
            FrameState.FOCUS_ID to PanelState(open = true),
        ))
        assertContains(html, "oc-frame-collapsed oc-frame-focus")
        assertContains(html, """aria-expanded="false"""")
    }

    @Test
    fun `an auto entry renders oc-frame-auto only while focus is on`() {
        val on = render(mapOf(FrameState.FOCUS_ID to PanelState(open = true), FrameState.AUTOENTERED_ID to PanelState(open = true)))
        assertContains(on, "oc-frame-focus oc-frame-auto")
        val stale = render(mapOf(FrameState.FOCUS_ID to PanelState(open = false), FrameState.AUTOENTERED_ID to PanelState(open = true)))
        assertFalse(stale.contains("oc-frame-auto"), stale)
        assertFalse(FrameState.isAutoEntered(mapOf(FrameState.AUTOENTERED_ID to PanelState(open = true))))
    }

    @Test
    fun `auto focus saved off renders the switch unchecked`() {
        val html = render(mapOf(FrameState.AUTOFOCUS_ID to PanelState(open = false)))
        assertFalse(html.contains("checked"), html)
    }

    @Test
    fun `the template expression and FrameState agree`() {
        val cases = listOf(
            emptyMap(),
            mapOf(FrameState.SIDEBAR_ID to PanelState(open = false)),
            mapOf(FrameState.SIDEBAR_ID to PanelState(open = true)),
            mapOf(FrameState.FOCUS_ID to PanelState(open = true)),
            mapOf(FrameState.FOCUS_ID to PanelState(open = false), FrameState.SIDEBAR_ID to PanelState(open = false)),
            mapOf(FrameState.SIDEBAR_ID to PanelState(open = false), FrameState.FOCUS_ID to PanelState(open = true)),
            mapOf(FrameState.FOCUS_ID to PanelState(open = true), FrameState.AUTOENTERED_ID to PanelState(open = true)),
            mapOf(FrameState.SIDEBAR_ID to PanelState(open = false), FrameState.FOCUS_ID to PanelState(open = true), FrameState.AUTOENTERED_ID to PanelState(open = true)),
            mapOf(FrameState.FOCUS_ID to PanelState(open = false), FrameState.AUTOENTERED_ID to PanelState(open = true)),
            mapOf(FrameState.AUTOENTERED_ID to PanelState(open = true)),
            mapOf(FrameState.AUTOLEFT_ID to PanelState(open = true)),
            mapOf(FrameState.SIDEBAR_ID to PanelState(open = false), FrameState.AUTOLEFT_ID to PanelState(open = true)),
            mapOf(FrameState.FOCUS_ID to PanelState(open = true), FrameState.AUTOENTERED_ID to PanelState(open = true), FrameState.AUTOLEFT_ID to PanelState(open = true)),
            mapOf(FrameState.AUTOLEFT_ID to PanelState(open = false)),
        )
        for (states in cases) {
            val classes = Regex("""<div class="([^"]*)"""").find(render(states))?.groupValues?.get(1)?.trim() ?: ""
            assertEquals(FrameState.htmlClass(states), classes, states.toString())
        }
    }
}
