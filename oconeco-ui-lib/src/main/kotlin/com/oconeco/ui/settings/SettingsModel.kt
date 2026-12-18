package com.oconeco.ui.settings

import com.oconeco.ui.panel.PanelHelp

/**
 * Input control kind for one operator setting row rendered by `oconeco/settings` (policy UI-FRS-16).
 */
enum class SettingKind {
    /** One clickable state pill (On / Off, neutral when off); never a select + Save. */
    BOOLEAN,

    /** Compact right-aligned tabular-nums number input; autosaves on change or Enter. */
    NUMBER,

    /** Compact select for 3+ discrete choices; autosaves on change. */
    SELECT,

    /** Compact single-line text input (paths, URLs, strings); autosaves on change or Enter. */
    TEXT,
}

/**
 * View model for one operator-setting row rendered by `oconeco/settings :: row(row)`.
 */
data class SettingRowModel(
    val key: String,
    val label: String,
    val description: String,
    val kind: SettingKind,
    val value: String,
    val fallback: String? = null,
    val sourceLabel: String = "Default",
    val overridden: Boolean = false,
    val readOnly: Boolean = false,
    val readOnlyReason: String? = null,
    val min: Number? = null,
    val max: Number? = null,
    val step: String = "1",
    val choices: List<String> = emptyList(),
    val placeholder: String? = null,
    val updatedBy: String? = null,
    val updatedAt: String? = null,
    /** Shown in the row's quiet status slot after an in-place HTMX save or reset. */
    val saved: Boolean = false,
    /** Shown in the row's status slot when the posted value was rejected. */
    val error: String? = null,
    val saveUrl: String = "/admin/settings/save",
    val resetUrl: String = "/admin/settings/reset",
) {
    val inputId: String
        get() = "setting-v-" + key.replace(SAFE_ID_RE, "-")

    val pillTipId: String
        get() = "setting-tip-" + key.replace(SAFE_ID_RE, "-")

    val isOn: Boolean
        get() = kind == SettingKind.BOOLEAN && value.equals("true", ignoreCase = true)

    val nextBooleanValue: String
        get() = if (isOn) "false" else "true"

    val booleanLabel: String
        get() = if (isOn) "On" else "Off"

    val booleanHoverText: String
        get() = if (isOn) "Click to turn off $label" else "Click to turn on $label"

    private companion object {
        val SAFE_ID_RE = Regex("[^A-Za-z0-9_-]")
    }
}

/**
 * One collapsible panel of related operator settings.
 */
data class SettingGroupModel(
    val name: String,
    val rows: List<SettingRowModel>,
    val id: String = defaultId(name),
    val help: PanelHelp? = null,
) {
    companion object {
        fun defaultId(name: String): String =
            "settings-" + name.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-')
    }
}

/**
 * Page-level view model for `oconeco/settings :: page(settings)`.
 */
data class SettingsPageModel(
    val groups: List<SettingGroupModel>,
    val overrideCount: Int = groups.sumOf { g -> g.rows.count { it.overridden } },
    val filterPlaceholder: String = "Filter settings by name or key...",
    val overrideCountLabel: String = "set in the database",
)

/**
 * Formats the `HX-Trigger` JSON payload consumed by `static/oconeco/js/undo-toast.js` so every
 * app's settings save/reset gets an Undo toast without writing per-app toast DOM code.
 *
 * Non-ASCII characters are escaped because HTTP header values are not reliably UTF-8.
 */
object SettingUndoTrigger {
    fun build(
        key: String,
        message: String,
        undoUrl: String,
        undoValue: String? = null,
    ): String {
        val vals = linkedMapOf("key" to key, "undo" to "true")
        if (undoValue != null) {
            vals["value"] = undoValue
        }
        val valsJson = vals.entries.joinToString(",", "{", "}") { (k, v) ->
            "${jsonString(k)}:${jsonString(v)}"
        }
        val target = """[data-setting-key="$key"]"""
        return """{"undo-toast":{"message":${jsonString(message)},"undoUrl":${jsonString(undoUrl)},"undoVals":$valsJson,"target":${jsonString(target)}}}"""
    }

    private fun jsonString(text: String): String = buildString {
        append('"')
        for (c in text) {
            when {
                c == '"' -> append("\\\"")
                c == '\\' -> append("\\\\")
                c.code < 0x20 || c.code > 0x7e -> append("\\u%04x".format(c.code))
                else -> append(c)
            }
        }
        append('"')
    }
}
