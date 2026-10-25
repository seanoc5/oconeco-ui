package com.oconeco.ui.viewprefs

/**
 * A viewer's saved per-view table preferences (issue #1363 extraction), read-only from
 * [ViewPrefsDefaults]'s point of view: paging/sort/filter-panel/column/search-engine state a
 * consuming app resolved and persisted its own way (a database row, a session, anything) over its
 * own `viewKey`-keyed store. A consuming app implements this directly on its own saved-prefs type
 * -- e.g. corpusminder's `ViewPrefs` domain class -- rather than converting into a separate value
 * each call, since every field here already has a natural 1:1 counterpart there.
 */
interface SavedViewPrefs {
    val pageSize: Int?
    val sortBy: String?
    val sortDir: String?
    val filterPanelOpen: Boolean?
    val columns: List<String>?
    val searchEngines: List<String>?
}
