package com.oconeco.ui.table

import org.springframework.web.util.HtmlUtils

/**
 * Builds safe, consistently styled formatted HTML for `oconeco/hover-card` popovers (issue #305,
 * UI-GEN-06, UI-TBL-11): column-header explanations, glyph tooltips, badge descriptions, and
 * owner hover cards. Every text value is escaped with [HtmlUtils.htmlEscape] so controllers can
 * assemble structured tooltips (heading, short paragraph, term/definition list, keyboard hint,
 * guide link) without hand-concatenating raw HTML.
 */
object HoverCardHtml {

    /**
     * Renders a structured hover-card body. Null/blank fields are omitted.
     *
     * @param heading Optional bold title line (e.g. a badge name, owner display name, or column topic).
     * @param body Optional plain-language explanation paragraph.
     * @param items Optional definition/key-value pairs rendered as a compact `<dl>` (e.g. explaining
     *   badge values such as `"Key-linked" to "Owned by an API client key linked to your account."`).
     * @param shortcut Optional keyboard shortcut hint rendered in `<kbd>`.
     * @param linkText Optional footer link text (paired with [linkHref]).
     * @param linkHref Optional footer link destination; must start with `/`, `#`, `http://`, or
     *   `https://` (anything else is ignored).
     */
    @JvmStatic
    @JvmOverloads
    fun of(
        heading: String? = null,
        body: String? = null,
        items: List<Pair<String, String>> = emptyList(),
        shortcut: String? = null,
        linkText: String? = null,
        linkHref: String? = null,
    ): String = buildString {
        val cleanHeading = heading?.trim()?.takeIf { it.isNotEmpty() }
        val cleanBody = body?.trim()?.takeIf { it.isNotEmpty() }
        val cleanShortcut = shortcut?.trim()?.takeIf { it.isNotEmpty() }
        val cleanItems = items.mapNotNull { (term, desc) ->
            val t = term.trim()
            val d = desc.trim()
            if (t.isEmpty() && d.isEmpty()) null else t to d
        }
        val cleanLinkText = linkText?.trim()?.takeIf { it.isNotEmpty() }
        val cleanLinkHref = linkHref?.trim()?.takeIf(::isSafeHref)

        if (cleanHeading != null || cleanShortcut != null) {
            append("<div class=\"flex items-baseline justify-between gap-2\">")
            if (cleanHeading != null) {
                append("<span class=\"font-semibold text-ink\">")
                append(HtmlUtils.htmlEscape(cleanHeading))
                append("</span>")
            }
            if (cleanShortcut != null) {
                append("<kbd class=\"rounded border border-line-strong bg-surface-2 px-1 py-0.5 font-mono text-[10px] text-ink\">")
                append(HtmlUtils.htmlEscape(cleanShortcut))
                append("</kbd>")
            }
            append("</div>")
        }
        if (cleanBody != null) {
            val topMargin = if (cleanHeading != null || cleanShortcut != null) " mt-1" else ""
            append("<p class=\"text-ink$topMargin\">")
            append(HtmlUtils.htmlEscape(cleanBody))
            append("</p>")
        }
        if (cleanItems.isNotEmpty()) {
            val topMargin = if (cleanHeading != null || cleanShortcut != null || cleanBody != null) " mt-1.5" else ""
            append("<dl class=\"space-y-1$topMargin\">")
            for ((term, desc) in cleanItems) {
                append("<div>")
                if (term.isNotEmpty()) {
                    append("<dt class=\"font-medium text-ink\">")
                    append(HtmlUtils.htmlEscape(term))
                    append("</dt>")
                }
                if (desc.isNotEmpty()) {
                    append("<dd class=\"text-ink-muted\">")
                    append(HtmlUtils.htmlEscape(desc))
                    append("</dd>")
                }
                append("</div>")
            }
            append("</dl>")
        }
        if (cleanLinkText != null && cleanLinkHref != null) {
            append("<p class=\"mt-1.5\"><a href=\"")
            append(HtmlUtils.htmlEscape(cleanLinkHref))
            append("\" class=\"text-accent-text hover:underline\">")
            append(HtmlUtils.htmlEscape(cleanLinkText))
            append("</a></p>")
        }
    }

    private val INTERACTIVE_TAG =
        Regex("""<\s*(?:a\b[^>]*\bhref\s*=|button\b|input\b|select\b|textarea\b)""", RegexOption.IGNORE_CASE)

    /**
     * True when [html] contains an interactive descendant (`<a href=...>`, `<button>`, `<input>`,
     * `<select>`, `<textarea>`). Hover cards with interactive elements must not use `role="tooltip"`
     * (screen readers flatten tooltip content to plain text); use `role="group"` instead (`oconeco-ui#334`).
     */
    @JvmStatic
    fun hasInteractiveContent(html: String?): Boolean =
        !html.isNullOrBlank() && INTERACTIVE_TAG.containsMatchIn(html)

    /**
     * Returns `"group"` when [html] contains interactive elements (`<a href=...>`, `<button>`, etc.),
     * otherwise `"tooltip"` (`oconeco-ui#334`).
     */
    @JvmStatic
    fun roleFor(html: String?): String = if (hasInteractiveContent(html)) "group" else "tooltip"

    private fun isSafeHref(href: String): Boolean =
        href.startsWith("/") || href.startsWith("#") ||
            href.startsWith("http://", ignoreCase = true) ||
            href.startsWith("https://", ignoreCase = true)
}
