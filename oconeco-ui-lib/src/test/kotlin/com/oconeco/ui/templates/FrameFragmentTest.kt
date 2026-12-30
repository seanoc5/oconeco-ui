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
    fun `nothing saved renders an expanded menu with auto focus off`() {
        val html = render()
        assertFalse(html.contains("oc-frame-collapsed"), html)
        assertFalse(html.contains("oc-frame-focus"), html)
        assertContains(html, """aria-expanded="true"""")
        assertContains(html, """aria-controls="menu"""")
        assertContains(html, """data-frame="focus-exit"""")
        assertContains(html, """<option value="off" selected="selected">Auto: off</option>""")
        assertEquals(FrameState.AutoFocusMode.OFF, FrameState.autoFocusMode(null))
        assertEquals(FrameState.AutoFocusMode.OFF, FrameState.autoFocusMode(emptyMap()))
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `a saved collapsed menu renders on first paint while pages always load in full view`() {
        val html = render(mapOf(
            FrameState.SIDEBAR_ID to PanelState(open = false),
            FrameState.FOCUS_ID to PanelState(open = true),
        ))
        assertContains(html, """class=" oc-frame-collapsed"""")
        assertFalse(html.contains("oc-frame-focus"), html)
        assertContains(html, """aria-expanded="false"""")
    }

    @Test
    fun `auto focus mode renders off, narrow, or always from saved panel states`() {
        val off = mapOf(FrameState.AUTOFOCUS_ID to PanelState(open = false))
        assertContains(render(off), """<option value="off" selected="selected">Auto: off</option>""")
        assertEquals(FrameState.AutoFocusMode.OFF, FrameState.autoFocusMode(off))

        val narrow = mapOf(FrameState.AUTOFOCUS_ID to PanelState(open = true))
        assertContains(render(narrow), """<option value="narrow" selected="selected">Auto: narrow</option>""")
        assertEquals(FrameState.AutoFocusMode.NARROW, FrameState.autoFocusMode(narrow))

        val always = mapOf(FrameState.AUTOFOCUS_ALWAYS_ID to PanelState(open = true))
        assertContains(render(always), """<option value="always" selected="selected">Auto: always</option>""")
        assertEquals(FrameState.AutoFocusMode.ALWAYS, FrameState.autoFocusMode(always))

        val offWins = mapOf(
            FrameState.AUTOFOCUS_ID to PanelState(open = false),
            FrameState.AUTOFOCUS_ALWAYS_ID to PanelState(open = true),
        )
        assertContains(render(offWins), """<option value="off" selected="selected">Auto: off</option>""")
        assertEquals(FrameState.AutoFocusMode.OFF, FrameState.autoFocusMode(offWins))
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
            mapOf(FrameState.AUTOFOCUS_ALWAYS_ID to PanelState(open = true)),
        )
        for (states in cases) {
            val classes = Regex("""<div class="([^"]*)"""").find(render(states))?.groupValues?.get(1)?.trim() ?: ""
            assertEquals(FrameState.htmlClass(states), classes, states.toString())
        }
    }
}
