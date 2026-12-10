package com.oconeco.ui.table

/**
 * One row of the smart search box's suggestion list (oconeco-ui#192). A suggest endpoint builds a list of these and
 * renders `oconeco/table-search :: suggestions(items)`; the lib highlights the typed words, so [title] and [snippet]
 * are plain text, never HTML.
 *
 * @property href where Enter or a click goes: the row's detail page (a path or URL on this site).
 * @property title the row's primary text.
 * @property snippet a short piece of the description, or null for none.
 */
data class TableSearchSuggestion(val href: String, val title: String, val snippet: String? = null)
