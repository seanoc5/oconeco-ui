package com.oconeco.ui.templates

import org.thymeleaf.context.Context
import org.thymeleaf.spring6.SpringTemplateEngine
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** oconeco/confirm-dialog (issue #263, gap G4, UI-FRS-03): native <dialog>, oconeco/button, theme tokens, no generic prompt. */
class ConfirmDialogFragmentTest {
    private val engine = SpringTemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String): String =
        engine.process("test/confirm-dialog-callers", setOf(fragment), Context()).replace(Regex("\\s+"), " ")

    @Test
    fun `default dialog renders native dialog with ARIA wiring and default id`() {
        val html = render("defaultDialog")
        assertContains(html, """<dialog id="oc-confirm-dialog"""")
        assertContains(html, "data-oc-confirm-dialog")
        assertContains(html, """aria-modal="true"""")
        assertContains(html, """aria-labelledby="oc-confirm-dialog-title"""")
        assertContains(html, """aria-describedby="oc-confirm-dialog-message"""")
        assertContains(html, """id="oc-confirm-dialog-title"""")
        assertContains(html, """id="oc-confirm-dialog-message"""")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `custom dialog uses caller id for dialog, title and message`() {
        val html = render("customDialog")
        assertContains(html, """<dialog id="purge-confirm"""")
        assertContains(html, """aria-labelledby="purge-confirm-title"""")
        assertContains(html, """aria-describedby="purge-confirm-message"""")
        assertContains(html, """id="purge-confirm-title"""")
        assertContains(html, """id="purge-confirm-message"""")
    }

    @Test
    fun `Cancel sits on the left as btn-secondary and Confirm sits on the right as btn-danger via oconeco button`() {
        val html = render("defaultDialog")
        val cancelIdx = html.indexOf("btn-secondary oc-confirm-dialog__cancel")
        val confirmIdx = html.indexOf("btn-danger oc-confirm-dialog__confirm")
        assertTrue(cancelIdx >= 0, "expected btn-secondary Cancel button: $html")
        assertTrue(confirmIdx >= 0, "expected btn-danger Confirm button: $html")
        assertTrue(cancelIdx < confirmIdx, "Cancel must precede destructive Confirm button in DOM order")
        assertFalse(html.contains("hx-disabled-elt"), "dialog buttons are plain type=button and must not carry hx-disabled-elt")
    }

    @Test
    fun `title outranks body text and template uses theme tokens without inline styles, title attrs, or generic wording`() {
        val html = render("defaultDialog")
        assertContains(html, """text-base font-bold text-ink""")
        assertContains(html, "bg-surface")
        assertContains(html, "border-line")
        assertContains(html, "text-bad")
        assertFalse(html.contains("style="), html)
        assertFalse(html.contains("title="), html)
        assertFalse(html.lowercase().contains("are you sure"), html)
        assertFalse(Regex("#[0-9a-fA-F]{3,6}\\b").containsMatchIn(html), html)
    }
}
