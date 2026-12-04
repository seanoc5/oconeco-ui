package com.oconeco.ui.field

/**
 * One `<option>` for `oconeco/field :: fieldSelectStatic` and `fieldSelectPlain`: a value/label pair
 * with an optional description (rendered as `data-description` for a page's own JS; the attribute
 * is omitted when null). [value] is always a String, so an enum or Int binding is compared by
 * `String.valueOf(current)` (oconeco-ui#136).
 */
data class SelectOption(val value: String, val label: String, val description: String? = null)
