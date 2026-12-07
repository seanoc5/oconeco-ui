package com.oconeco.ui.keymap

/**
 * Server-visible catalog shape for rebindable keyboard shortcuts (issue #1204, epic #1071 UI
 * policy "Remappable shortcuts and profiles"; carved out of corpusminder in issue #1363). This
 * file holds the generic [KeymapScope]/[KeymapAction] shape plus [KeymapCatalog]'s lookup helpers;
 * a consuming app's own hand-maintained action list (e.g. corpusminder's
 * `com.oconeco.corpusminder.web.keymap.KeymapActionCatalog`) is app-specific and stays there,
 * wrapping a [KeymapCatalog] instance over its own [actions].
 */
enum class KeymapScope(val label: String) {
    GLOBAL("Global"),
    TABLE("Table"),
    PANEL("Panel"),
    EDITING("Editing"),
}

data class KeymapAction(
    val id: String,
    val scope: KeymapScope,
    val label: String,
    /** tinykeys key-sequence strings, in registration order -- the first is the primary chord shown when only one fits. */
    val defaultKeys: List<String>,
)

/** Lookup helpers over a fixed [actions] list -- an app's own catalog object wraps one instance of this. */
class KeymapCatalog(val actions: List<KeymapAction>) {
    private val byId = actions.associateBy { it.id }

    fun find(id: String): KeymapAction? = byId[id]

    /** Every other action sharing [scope], excluding [excludingId] -- the clash-check's search space. */
    fun inScope(scope: KeymapScope, excludingId: String): List<KeymapAction> =
        actions.filter { it.scope == scope && it.id != excludingId }
}
