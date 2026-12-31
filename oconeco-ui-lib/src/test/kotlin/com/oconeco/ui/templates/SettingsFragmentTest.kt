package com.oconeco.ui.templates

import com.oconeco.ui.panel.PanelHelp
import com.oconeco.ui.settings.SettingGroupModel
import com.oconeco.ui.settings.SettingKind
import com.oconeco.ui.settings.SettingRowModel
import com.oconeco.ui.settings.SettingUndoTrigger
import com.oconeco.ui.settings.SettingsPageModel
import org.thymeleaf.spring6.SpringTemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SettingsFragmentTest {
    private val engine = SpringTemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(fragment: String, vars: Map<String, Any>): String =
        engine.process("test/settings-callers", setOf(fragment), Context().apply { setVariables(vars) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `page renders text filter, group jump links, panels and all four control kinds`() {
        val page = SettingsPageModel(
            groups = listOf(
                SettingGroupModel(
                    name = "Daily chain",
                    help = PanelHelp("Nightly ingest switches."),
                    rows = listOf(
                        SettingRowModel(
                            key = "samgov.extract.enabled",
                            label = "Daily extract",
                            description = "Download CSV and run later stages.",
                            kind = SettingKind.BOOLEAN,
                            value = "true",
                            fallback = "false",
                            sourceLabel = "DB override",
                            overridden = true,
                            updatedBy = "sean",
                        ),
                        SettingRowModel(
                            key = "samgov.repair.cap",
                            label = "Daily cap",
                            description = "Max public detail calls per day.",
                            kind = SettingKind.NUMBER,
                            value = "200",
                            min = 0,
                            sourceLabel = "Default",
                        ),
                    ),
                ),
                SettingGroupModel(
                    name = "Integration",
                    rows = listOf(
                        SettingRowModel(
                            key = "app.mode",
                            label = "Sync mode",
                            description = "How updates propagate.",
                            kind = SettingKind.SELECT,
                            value = "delta",
                            choices = listOf("off", "delta", "full"),
                            sourceLabel = "Default",
                        ),
                        SettingRowModel(
                            key = "app.export.dir",
                            label = "Export folder",
                            description = "Target path on disk.",
                            kind = SettingKind.TEXT,
                            value = "/var/export",
                            placeholder = "/path/to/dir",
                            sourceLabel = "Env / yaml",
                        ),
                    ),
                ),
            ),
        )

        val html = render("page", mapOf("settings" to page))

        val htmlNoComments = html.replace(Regex("<!--.*?-->"), "")
        assertContains(html, """data-settings-root""")
        assertContains(html, """type="text" class="ui-control oc-settings-filter" data-settings-filter""")
        assertFalse(htmlNoComments.contains("""type="search""""), "filter must use type=text so Chrome Esc does not clear it")
        assertFalse(Regex("""\btitle=""").containsMatchIn(htmlNoComments), "tooltips must use hover cards, never title=")
        assertFalse(htmlNoComments.contains("hx-confirm"), "reset must use Undo toast, never hx-confirm")
        assertFalse(html.contains("th:"), html)

        // Override count and jump links
        assertContains(html, """data-settings-override-count>1</strong>""")
        assertContains(html, """href="#settings-daily-chain">Daily chain</a>""")
        assertContains(html, """href="#settings-integration">Integration</a>""")

        // Boolean renders as state pill with aria-pressed + hover card popover, never a select
        assertContains(html, """aria-pressed="true"""")
        assertContains(html, """aria-label="Daily extract"""")
        assertContains(html, """data-hover-card-trigger="setting-tip-samgov-extract-enabled"""")
        assertContains(html, """id="setting-tip-samgov-extract-enabled"""")
        assertContains(html, "Click to turn off Daily extract")
        assertContains(html, "ui-badge-ok")

        // Number, Select and Text render their respective autosaving controls
        assertContains(html, """type="number" name="value" id="setting-v-samgov-repair-cap" value="200"""")
        assertContains(html, """min="0" step="1"""")
        assertContains(html, """<select class="ui-control oc-setting-select" name="value" id="setting-v-app-mode">""")
        assertContains(html, """<option value="delta" selected="selected">delta</option>""")
        assertContains(html, """type="text" name="value" id="setting-v-app-export-dir" value="/var/export" placeholder="/path/to/dir"""")

        // Overridden row renders fallback metadata and Reset form
        assertContains(html, "env/default: <strong>false</strong>")
        assertContains(html, "set by <span>sean</span>")
        assertContains(html, """action="/admin/settings/reset"""")
    }

    @Test
    fun `off boolean renders neutral pill and read-only setting renders no edit form`() {
        val offRow = SettingRowModel(
            key = "feature.x",
            label = "Feature X",
            description = "Toggle X.",
            kind = SettingKind.BOOLEAN,
            value = "false",
            saved = true,
        )
        val offHtml = render("single-row", mapOf("row" to offRow))
        assertContains(offHtml, """aria-pressed="false"""")
        assertContains(offHtml, "ui-badge-neutral")
        assertContains(offHtml, "Click to turn on Feature X")
        assertContains(offHtml, """role="status">Saved</span>""")
        assertFalse(offHtml.contains("ui-badge-bad"), "off is neutral, never red")
        assertFalse(offHtml.contains("/admin/settings/reset"), "non-overridden row has no Reset button")

        val pinnedRow = SettingRowModel(
            key = "mail.sync.enabled",
            label = "Mail sync",
            description = "Poll IMAP.",
            kind = SettingKind.BOOLEAN,
            value = "true",
            sourceLabel = "Override (env)",
            overridden = true,
            readOnly = true,
            readOnlyReason = "Pinned by environment variable.",
            error = "Invalid",
        )
        val pinnedHtml = render("single-row", mapOf("row" to pinnedRow))
        assertFalse(pinnedHtml.contains("<form"), "read-only setting must not render edit or reset forms")
        assertContains(pinnedHtml, "Pinned by environment variable.")
        assertContains(pinnedHtml, """role="alert">Invalid</span>""")
    }

    @Test
    fun `SettingUndoTrigger formats valid undo-toast HX-Trigger JSON with ASCII escaping`() {
        val resetTrigger = SettingUndoTrigger.build(
            key = "samgov.extract.enabled",
            message = "Daily extract: On",
            undoUrl = "/admin/settings/reset",
        )
        assertEquals(
            """{"undo-toast":{"message":"Daily extract: On","undoUrl":"/admin/settings/reset","undoVals":{"key":"samgov.extract.enabled","undo":"true"},"target":"[data-setting-key=\"samgov.extract.enabled\"]"}}""",
            resetTrigger,
        )

        val saveTrigger = SettingUndoTrigger.build(
            key = "cap",
            message = "Cap \u2192 30",
            undoUrl = "/admin/settings/save",
            undoValue = "45",
        )
        assertTrue(saveTrigger.contains("""\u2192"""), saveTrigger)
        assertTrue(saveTrigger.contains(""""value":"45""""), saveTrigger)
    }
}
