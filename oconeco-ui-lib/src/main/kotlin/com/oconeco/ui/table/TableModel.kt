package com.oconeco.ui.table

import com.oconeco.ui.kind.RecordKinds
import org.springframework.data.domain.Page
import org.springframework.web.util.HtmlUtils
import org.springframework.web.util.UriComponentsBuilder
import org.springframework.web.util.UriUtils
import java.math.BigDecimal
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

/**
 * Fallback chain for a row's primary, linked column (issue #1092, UI policy section 5):
 * label, then name, then title, then url, then "Untitled #id". A view model implements
 * whichever of [label]/[name]/[title]/[url] it actually has; the rest default to null.
 */
interface Labeled {
    val id: Any?
    val label: String? get() = null
    val name: String? get() = null
    val title: String? get() = null
    val url: String? get() = null

    val displayLabel: String
        get() = sequenceOf(label, name, title, url)
            .firstOrNull { !it.isNullOrBlank() }
            ?: "Untitled #${id ?: "?"}"
}

enum class ColumnAlign { LEFT, RIGHT }

/**
 * One non-primary column header. [sortHref] is null for an unsortable column or one
 * [TableModelBuilder] wasn't told a base URL for. [maxWidthRem], when set, caps a long-text cell
 * (description, notes) at that width and wraps it, instead of letting it stretch the row to the
 * content's full, uninterrupted length. [widthPercent], when set, pins this header's `<th>` width
 * the same way [TableModel.primaryColumnWidthPercent] pins the primary column -- needed once that
 * field is set, since `table-layout:fixed`'s equal-split fallback for the remaining columns does
 * not reliably hold across browsers (issue #1201, Discussion tab: an unset "Linked To" column
 * measured 28-32% in Chrome despite only ever rendering "--").
 *
 * [title] provides the column header's hover-card explanation (`oconeco/hover-card`, never
 * `title=`). Every non-trivial column header -- especially domain or pipeline columns such as NLP,
 * Embedded, Text, Fragments, Type -- should supply a plain-English [title] explaining what the
 * metric means, its values, and why a cell may be blank (UI policy §5, oconeco-ui#272).
 */
data class TableColumn(
    val key: String,
    val label: String,
    val sortable: Boolean = false,
    val align: ColumnAlign = ColumnAlign.LEFT,
    val title: String? = null,
    val maxWidthRem: Int? = null,
    val widthPercent: Int? = null,
    val sortHref: String? = null,
    val sortDirection: String? = null,
    /**
     * Starts unchecked in the column chooser (issue #1283) -- hidden until the viewer opts it
     * back in, or a saved [com.oconeco.corpusminder.domain.user.ViewPrefs.columns] names it. The
     * primary column has no [TableColumn] of its own, so it can never be hidden this way.
     */
    val hiddenByDefault: Boolean = false,
    /**
     * Column chooser entry text (issue #1303), when it must read differently from the `<th>`
     * header -- e.g. an icon-only header like `textIcon`'s, whose empty [label] would otherwise
     * leave a blank row in the chooser list. Null (the common case) falls back to [label]; see
     * [TableModel.columnChoices].
     */
    val chooserLabel: String? = null,
    /**
     * A bulk-select checkbox column built by hand via [TableModelBuilder.column] rather than
     * [TableModelBuilder.selectable] (e.g. navigation's Entries table, whose bulk-tier form
     * predates the kit's own bulk-action bar and submits through a plain `<form>` instead) --
     * never offered in the column chooser and never droppable by a `cols=` param or saved
     * [com.oconeco.corpusminder.domain.user.ViewPrefs.columns], the same way the primary column
     * can't be (issue #1307 round 2's self-review finding against `AdminNavigationController`'s
     * "select" column: the chooser let a viewer hide it, leaving the bulk-tier form with no
     * checkboxes to submit). [TableModelBuilder.build] enforces this generically by key, not by
     * special-casing any one page.
     */
    val pinned: Boolean = false,
    /**
     * A fixed width in rem for this column's `<th>` (UI policy §5 "Full by default; rows are one
     * line"). Meant for [TableModel.oneLineRows] tables, where every column but the primary one
     * should declare a width so the primary column takes what is left: dates, counts, badges and
     * glyph columns read better at a fixed rem than at a percentage of a table whose width varies.
     * When both are set, [widthPercent] wins. Null (the default) leaves the header unsized.
     */
    val widthRem: Int? = null,
    /**
     * Pre-rendered, trusted formatted HTML for the column header's `oconeco/hover-card` popover
     * (issue #305, UI-GEN-06, UI-TBL-11). Build with [HoverCardHtml.of] so headings, short
     * paragraphs, `<dl>` definitions, `<kbd>` hints and links are escaped and styled consistently.
     * When non-null, takes precedence over plain-text [title].
     */
    val helpHtml: String? = null,
    /**
     * Direction (`"asc"` or `"desc"`) of the first click on this column while the table is not sorted by it
     * (issue #507) -- a number column reads better largest first. Later clicks toggle as usual, and a sort the
     * viewer already has (URL or saved view) is never overridden. Null (the default) starts ascending, as before.
     */
    val firstSortDirection: String? = null,
) {
    /** ARIA role for this column's header hover card: `"group"` when [helpHtml] holds links/controls, else `"tooltip"` (`oconeco-ui#334`). */
    val helpRole: String
        get() = HoverCardHtml.roleFor(helpHtml)
}

/**
 * One row of the column chooser (issue #1283): every non-primary column, in declared order,
 * paired with whether [TableModelBuilder.build]'s resolution ended up showing it. Never built by
 * hand -- see [TableModel.columnChoices].
 */
data class ColumnChoice(
    val key: String,
    val label: String,
    val visible: Boolean,
    /** Visible with no `cols` (not hiddenByDefault); lets the chooser's Reset restore defaults client-side (issue #66). */
    val defaultVisible: Boolean = visible,
    /** Position in declared column order; Reset sorts by it. */
    val declaredIndex: Int = 0,
)

/** What kind of content a [Cell] carries, so `ui/table` knows how to render it without any logic of its own. */
enum class CellKind { TEXT, HTML, FRAGMENT, EMPTY }

/** Which GitHub object a [Cell.githubRef] points at: a pull request (short default) or an issue (`iss-` prefix). */
enum class GithubRefKind { PR, ISSUE }

/**
 * A [Cell.badge]'s colour, mapped to the shared `badge`/`badge-*` CSS classes (`tailwind-input.css`,
 * see `/admin/ui-kit`) instead of a literal Tailwind colour utility. Those classes are `@apply`-ed
 * directly in the stylesheet source, so -- unlike a `bg-purple-50`-style utility -- they survive in
 * the built CSS whether or not any template or JS file is scanned as mentioning them; a controller
 * building raw literal-colour class strings (issue #1103) can silently lose its styling the moment
 * nothing else in a scanned file happens to reference the same utility.
 */
enum class BadgeVariant(val cssClass: String?) {
    NEUTRAL(null),
    OK("badge-ok"),
    WARN("badge-warn"),
    BAD("badge-bad"),
    ACCENT("badge-accent"),
}

/**
 * Tone of a [Cell.status] cell (issue #337, policy section 5 "Status columns"): the theme token the
 * glyph and word are coloured with, plus the default icon. Every token is in the contrast-tested
 * set (4.5:1 on the surface in all themes), so the word never depends on colour alone and the
 * colour never fails contrast.
 */
enum class StatusTone(val colorToken: String, val icon: String) {
    OK("ok", "check"),
    WARN("warn", "clock"),
    BAD("bad", "alert"),
    ACTIVE("accent-text", "dot"),
    NEUTRAL("ink-muted", "dot"),
}

/**
 * One row/column intersection. Build with the factory functions, never the constructor directly:
 * - [Cell.text] for a plain, auto-escaped value.
 * - [Cell.html] for pre-rendered, already-escaped-or-trusted markup -- prefer [Cell.badge] over
 *   this for a status chip; reach for raw [Cell.html] only when no [BadgeVariant] fits.
 * - [Cell.badge] for an actual status chip, rendered with the shared `badge` classes rather than
 *   a literal Tailwind colour utility (issue #1103). Never wrap plain numeric counts or doc-type
 *   labels in bordered `.badge` boxes inside tables: use [Cell.number] / [Cell.text] for counts,
 *   [Cell.contentType] / [Cell.glyph] for coloured doc-type icons with hover-card descriptions,
 *   and reserve status colours (`text-ok`, `text-warn`, `text-bad` or a subtle status dot/pill)
 *   for actual status states (UI policy §5, oconeco-ui#272).
 * - [Cell.fragment] for a Thymeleaf fragment expression string (e.g. an existing lazy-load
 *   fragment) to `th:replace` in place -- the escape hatch for a cell `ui/table` has no kind for
 *   yet. The expression is evaluated against the page's own model, so only pass a trusted,
 *   controller-built string, never one built from request input.
 * - [Cell.empty] for "nothing to show here" (renders genuinely blank, UI-TBL-10).
 */
data class Cell(
    val kind: CellKind,
    val text: String? = null,
    val html: String? = null,
    val fragment: String? = null,
    /** Optional pre-rendered, trusted formatted HTML for a fragment cell's `oconeco/hover-card` popover (issue #305). */
    val hoverHtml: String? = null,
    /** Plain visible word for a [Cell.status] cell, passed to the fragment as a value (`${'$'}{cell.word}`), never spliced into the expression (issue #451). */
    val word: String? = null,
) {
    companion object {
        fun text(value: String?) = if (value.isNullOrEmpty()) empty() else Cell(CellKind.TEXT, text = value)
        fun html(markup: String) = Cell(CellKind.HTML, html = markup)
        fun fragment(expression: String) = Cell(CellKind.FRAGMENT, fragment = expression)
        fun empty() = Cell(CellKind.EMPTY)

        /**
         * Compact visibility glyph (issue #166, policy section 5 "Visibility glyph"): a lock in the
         * purple `--vis-private` token for `PRIVATE`, a globe in plain ink for `PUBLIC`, the raw
         * name in muted text for any other state, blank for null/blank (UI-TBL-10). Pass the enum's `name`
         * (or any string); the shared `oconeco/visibility` fragment owns the state map, so a new
         * state is one line there. Declare the column narrow, e.g.
         * `.column("vis", "Vis", title = "Visibility", widthRem = 4, chooserLabel = "Visibility")`.
         *
         * The state is placed inside a Thymeleaf string literal, so only letters, digits, space,
         * `_` and `-` survive (other characters are dropped, `__` collapsed, 40 chars max): a
         * state name can never break out of the literal or trigger `__..__` preprocessing.
         */
        fun visibility(state: String?): Cell {
            val safe = state.orEmpty().filter { it.isLetterOrDigit() || it == ' ' || it == '_' || it == '-' }
                .replace(Regex("_{2,}"), "_").take(40)
            return fragment("oconeco/visibility :: glyph('$safe')")
        }

        /**
         * One badge/chip, auto-escaped, with an optional extra class (e.g. `ml-1`/`mr-1 mb-1` for
         * spacing between adjacent badges or chips). Prefer [hoverHtml] (built with [HoverCardHtml.of])
         * over plain-text [title]; when either is non-blank, the explanation renders as an
         * `oconeco/hover-card` popover (never `title=`, UI-GEN-06). [extraClass] is for layout only --
         * never pass a colour utility there, or this defeats the point of having this factory at all.
         */
        @JvmOverloads
        fun badge(
            text: String,
            variant: BadgeVariant = BadgeVariant.NEUTRAL,
            extraClass: String? = null,
            title: String? = null,
            hoverHtml: String? = null,
        ): Cell {
            val classes = listOfNotNull("badge", variant.cssClass, extraClass).joinToString(" ")
            val escaped = HtmlUtils.htmlEscape(text)
            if (!hoverHtml.isNullOrBlank()) {
                val id = nextCardId()
                val role = HoverCardHtml.roleFor(hoverHtml)
                val ariaLabel = if (role == "group") " aria-label=\"$escaped\"" else ""
                return html(
                    "<span class=\"$classes\" tabindex=\"0\" data-hover-card-trigger=\"$id\" aria-describedby=\"$id\">$escaped</span>" +
                        "<div id=\"$id\" class=\"hidden fixed z-50 max-w-sm rounded-md border border-line-strong bg-surface px-3 py-2 text-left text-xs font-normal normal-case text-ink shadow-lg whitespace-normal break-words\" " +
                        "popover=\"auto\" role=\"$role\"$ariaLabel>$hoverHtml</div>"
                )
            }
            if (!title.isNullOrBlank()) {
                val id = nextCardId()
                return html(
                    "<span class=\"$classes\" tabindex=\"0\" data-hover-card-trigger=\"$id\" aria-describedby=\"$id\">$escaped</span>" +
                        hoverCardDiv(id, HtmlUtils.htmlEscape(title))
                )
            }
            return html("<span class=\"$classes\">$escaped</span>")
        }

        /**
         * Compact relative time (issue #176): `3 h`, `2 d`, `3 wk`, `2 mo`, `1 y` ([RelativeTime.agoCompact]),
         * with the full form ("2 months ago -- Tuesday 2026-10-03 15:15 EST", [RelativeTime.full]) in an
         * `oconeco/hover-card` popover (never `title=`). Null renders blank (UI-TBL-10). [zone] defaults to the server zone.
         */
        @JvmOverloads
        fun agoCompact(instant: Instant?, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): Cell {
            if (instant == null) return empty()
            return html(dateSpan(RelativeTime.agoCompact(instant, now), RelativeTime.full(instant, now, zone)))
        }

        /**
         * Compact absolute date (issue #176): `MM-dd` in the current year, `yyyy-MM-dd` for older
         * (or future-year) dates -- a bare `09-30` on a 2024 row would read as this year. Same
         * full-form tooltip as [agoCompact]. Null renders blank (UI-TBL-10).
         */
        @JvmOverloads
        fun dateCompact(instant: Instant?, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): Cell {
            if (instant == null) return empty()
            return html(dateSpan(RelativeTime.dateCompact(instant, now, zone), RelativeTime.full(instant, now, zone)))
        }

        /**
         * Glyph cell for a small categorical set (issue #179, policy section 5 "Glyph cells"): a ~14px
         * icon from the lib icon set ([icon] = an `oconeco/entity-icons` name), coloured by the theme
         * token `--[colorToken]` (e.g. `type-pdf`), with a hover card carrying [label] (or formatted
         * [hoverHtml], built via [HoverCardHtml.of], issue #305) -- never `title=`.
         * The cell also carries the label as screen-reader text and [key] as `data-glyph`, so
         * sorting and filtering keep using the text value. Declare the column narrow
         * (`widthRem = 3`). For a content type use [contentType], which owns the shared map; for an
         * owner column use [owner].
         *
         * [key], [label], [icon] and [colorToken] go inside a Thymeleaf string literal, so only letters,
         * digits, space, `_` and `-` survive (40 chars max; a token keeps only `a-z0-9-`).
         * [hoverHtml] is stored on [Cell.hoverHtml] and referenced as `${cell.hoverHtml}` rather than
         * inlined into the fragment expression, so quotes and special characters never break SpEL.
         */
        @JvmOverloads
        fun glyph(
            key: String?,
            label: String?,
            colorToken: String?,
            icon: String = "dot",
            hoverHtml: String? = null,
        ): Cell {
            val k = literalSafe(key)
            val l = literalSafe(label).ifEmpty { k }
            if (k.isEmpty() && l.isEmpty()) return empty()
            val token = colorToken.orEmpty().lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '-' }.take(40)
            val ic = icon.lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '-' }.take(40)
            val id = nextCardId()
            if (hoverHtml.isNullOrBlank()) {
                return fragment("oconeco/glyph :: cell('$k', '$l', '$token', '$ic', '$id')")
            }
            return Cell(
                kind = CellKind.FRAGMENT,
                fragment = "oconeco/glyph :: rich('$k', '$l', '$token', '$ic', '$id', \${cell.hoverHtml})",
                hoverHtml = hoverHtml,
            )
        }

        /**
         * Status cell (issue #337, policy section 5 "Status columns"): a ~14px coloured glyph plus a
         * short visible [word] (`Failed`, `Running`, `Pending`) on one line, so a failure scans without
         * hovering and meaning never rests on colour alone. Use this for Status columns only;
         * Visibility, Owner, Pipeline stage, Notes presence and Content type stay compact glyphs
         * ([glyph], [visibility], [owner], [contentType]). [key] is the sort/filter value
         * (`data-status`, restricted to letters, digits, space, `_`, `-`); [icon] overrides the [tone]'s default icon.
         * The visible [word] keeps ordinary punctuation (`N/A`, `Failed (3)`): it travels as a value and is
         * HTML-escaped on output, not built into the fragment expression (issue #451). Control characters are
         * dropped and it is cut at 40 characters.
         * A blank [word] and [key] gives an empty cell (UI-TBL-10).
         */
        @JvmOverloads
        fun status(key: String?, word: String?, tone: StatusTone = StatusTone.NEUTRAL, icon: String? = null): Cell {
            val k = literalSafe(key)
            // The word is passed as a value (th:text escapes it), not spliced into the fragment
            // expression, so punctuation such as "N/A" or "Failed (3)" survives safely (issue #451).
            val w = word.orEmpty().filterNot { it.isISOControl() }.trim().take(40).ifEmpty { k }
            if (w.isEmpty()) return empty()
            val ic = (icon ?: tone.icon).lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '-' }.take(40)
            return Cell(
                kind = CellKind.FRAGMENT,
                fragment = "oconeco/glyph :: status('${k.ifEmpty { literalSafe(w).ifEmpty { "status" } }}', ${'$'}{cell.word}, '${tone.colorToken}', '$ic')",
                word = w,
            )
        }

        /**
         * Compact Owner glyph (issue #305, UI-TBL-64): renders a colour-coded icon distinguishing
         * [OwnerKind.HUMAN] (`user` in `--owner-human`), [OwnerKind.BOT] (`bot` in `--owner-bot`),
         * and [OwnerKind.SHARED] (`member` in `--owner-shared`), with the owner's display name,
         * handle or id and kind in a formatted `oconeco/hover-card` popover (never `title=`).
         * Null [kind] with blank [name] renders blank (UI-TBL-10).
         */
        @JvmOverloads
        fun owner(
            kind: OwnerKind?,
            name: String? = null,
            detail: String? = null,
            hoverHtml: String? = null,
        ): Cell {
            val cleanName = name?.trim()?.takeIf { it.isNotEmpty() }
            if (kind == null) {
                if (cleanName == null) return empty()
                val html = hoverHtml?.takeIf { it.isNotBlank() }
                    ?: HoverCardHtml.of(heading = cleanName, body = detail?.trim()?.takeIf { it.isNotEmpty() } ?: "Owner")
                return glyph("unknown", cleanName, "type-other", "dot", html)
            }
            val srLabel = if (cleanName != null) "${kind.label} - $cleanName" else kind.label
            val cleanDetail = detail?.trim()?.takeIf { it.isNotEmpty() }
            val html = hoverHtml?.takeIf { it.isNotBlank() } ?: when {
                cleanName != null && cleanDetail != null -> HoverCardHtml.of(
                    heading = cleanName,
                    body = cleanDetail,
                    items = listOf("Owner type" to kind.label),
                )
                cleanName != null -> HoverCardHtml.of(
                    heading = cleanName,
                    body = kind.label,
                )
                else -> HoverCardHtml.of(
                    heading = kind.label,
                    body = cleanDetail ?: kind.defaultExplanation,
                )
            }
            return glyph(kind.key, srLabel, kind.colorToken, kind.icon, html)
        }

        /**
         * String-key convenience overload of [owner]: maps `"human"`/`"user"` -> [OwnerKind.HUMAN],
         * `"bot"`/`"system"`/`"api_client"`/`"api-client"`/`"service"` -> [OwnerKind.BOT],
         * `"shared"`/`"unowned"` -> [OwnerKind.SHARED]; an unknown non-blank key falls back to a
         * neutral dot labelled with [name] (or the raw key).
         */
        @JvmOverloads
        fun owner(
            kindKey: String?,
            name: String? = null,
            detail: String? = null,
            hoverHtml: String? = null,
        ): Cell {
            val parsed = OwnerKind.fromKey(kindKey)
            if (parsed != null) return owner(parsed, name, detail, hoverHtml)
            val fallbackName = name?.trim()?.takeIf { it.isNotEmpty() }
                ?: kindKey?.trim()?.takeIf { it.isNotEmpty() }
                ?: return empty()
            return owner(null as OwnerKind?, fallbackName, detail, hoverHtml)
        }

        /** Content-type glyph via [ContentTypeGlyphs]: a known key gets its icon, colour and label; an unknown one a neutral dot and its raw name. */
        fun contentType(type: String?): Cell {
            if (type.isNullOrBlank()) return empty()
            val g = ContentTypeGlyphs.forKey(type)
            return glyph(ContentTypeGlyphs.normalize(type), g.label, g.colorToken, g.icon)
        }

        /**
         * Record-kind cell (issue #234): the app's [type] key (a forum, a question, a term ...) as the shared
         * [RecordKinds] chip, icon plus label in the kind's `--kind-*` colours. [aliases] maps the app's own
         * keys to a kind (see [RecordKinds.forKey]); an unmapped key is a neutral chip with its raw name.
         * [iconOnly] gives the compact `oconeco/glyph` cell instead (icon in the kind colour, label in a hover
         * card) for a narrow Type column. Blank or null renders the muted dash.
         */
        @JvmOverloads
        fun recordKind(type: String?, aliases: Map<String, String> = emptyMap(), iconOnly: Boolean = false): Cell {
            if (type.isNullOrBlank()) return empty()
            val kind = RecordKinds.forKey(type, aliases)
            if (iconOnly) return glyph(kind.key, kind.label, kind.colorToken, kind.icon)
            val key = if (kind.known) kind.key else ""
            val icon = kind.icon.filter { it in 'a'..'z' || it in '0'..'9' || it == '-' }
            return fragment("oconeco/type-chip :: chip('$key', '${literalSafe(kind.label)}', '${kind.family.key}', '$icon')")
        }

        /**
         * Stacked two-line date (issue #179): line 1 the compact absolute date ([RelativeTime.dateCompact],
         * `12-08` this year, `2024-12-08` older), line 2 smaller and muted the compact relative form
         * ([RelativeTime.dayRelative]: `today`, `yesterday`, `4 wk`, `2 y`). The hover card (never `title=`)
         * holds the same full text as [dateCompact] ([RelativeTime.full]). Needs two lines of row height;
         * otherwise use [dateCompact]. Null renders the muted dash.
         */
        @JvmOverloads
        fun dateStacked(instant: Instant?, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): Cell {
            if (instant == null) return empty()
            val id = nextCardId()
            val line1 = HtmlUtils.htmlEscape(RelativeTime.dateCompact(instant, now, zone))
            val line2 = HtmlUtils.htmlEscape(RelativeTime.dayRelative(instant, now, zone))
            val full = HtmlUtils.htmlEscape(RelativeTime.full(instant, now, zone))
            return html(
                "<span class=\"inline-flex flex-col leading-tight tabular-nums\" tabindex=\"0\" data-date-stacked " +
                    "data-hover-card-trigger=\"$id\"><span>$line1</span><span class=\"text-xs text-ink-muted\">$line2</span></span>" +
                    "<div id=\"$id\" class=\"hidden fixed z-50 rounded-md border border-line-strong bg-surface px-2 py-1 text-xs shadow-lg\" " +
                    "popover=\"auto\" role=\"tooltip\">$full</div>"
            )
        }

        /**
         * Compact GitHub reference (issue #385): a PR is the short default (`pdocs#72`, or `#72` with no
         * [slug]); an issue is longer and visibly different (`pdocs#iss-72`, or `iss-72`), so the
         * `iss-` text, not colour, carries the distinction (the `gh-ref-issue` class only adds a dashed edge).
         * [fullRef] (e.g. `seanoc5/publicdocs-harvest-py#72`) goes in an `oconeco/hover-card` popover
         * (never `title=`, UI-GEN-06) and in `sr-only` text, so a client-side table filter matches both
         * the short slug and the canonical `owner/repo`. A safe [href] (http(s) or site-relative) renders an `<a>` with
         * `target="_blank" rel="noopener noreferrer"`, else a `<span role="img">`. Style: `css/gh-ref.css`.
         * A null/zero-or-negative [number] renders blank (UI-TBL-10). Everything is HTML-escaped.
         */
        @JvmOverloads
        fun githubRef(
            number: Long?,
            kind: GithubRefKind = GithubRefKind.PR,
            slug: String? = null,
            fullRef: String? = null,
            href: String? = null,
        ): Cell {
            if (number == null || number <= 0) return empty()
            val issue = kind == GithubRefKind.ISSUE
            val slugText = slug.orEmpty().trim()
            val shown = if (issue) (if (slugText.isEmpty()) "iss-$number" else "$slugText#iss-$number") else "$slugText#$number"
            val full = fullRef?.trim().orEmpty()
            val noun = if (issue) "Issue" else "Pull request"
            // The label already says the number, so drop a trailing "#<number>" from the full ref.
            val fullForLabel = full.removeSuffix("#$number")
            val label = HtmlUtils.htmlEscape(
                if (fullForLabel.isNotEmpty()) "$noun $number in $fullForLabel"
                else if (!slug.isNullOrBlank()) "$noun $number in ${slug.trim()}"
                else "$noun $number"
            )
            val classes = if (issue) "gh-ref gh-ref-issue tabular-nums" else "gh-ref gh-ref-pr tabular-nums"
            val id = nextCardId()
            val trigger = "class=\"$classes\" data-kind=\"${kind.name.lowercase()}\" aria-label=\"$label\""
            val body = HtmlUtils.htmlEscape(shown) +
                (if (full.isNotEmpty()) "<span class=\"sr-only\"> ${HtmlUtils.htmlEscape(full)}</span>" else "")
            val hover = if (full.isNotEmpty()) " tabindex=\"0\" data-hover-card-trigger=\"$id\" aria-describedby=\"$id\"" else ""
            val safeHref = href?.trim()?.takeIf(::isSafeGithubHref)
            val tag = if (safeHref != null) {
                "<a $trigger$hover href=\"${HtmlUtils.htmlEscape(safeHref)}\" target=\"_blank\" rel=\"noopener noreferrer\">$body</a>"
            } else {
                // No role on a bare span would let screen readers ignore aria-label.
                "<span role=\"img\" $trigger$hover>$body</span>"
            }
            return html(if (full.isNotEmpty()) tag + hoverCardDiv(id, HtmlUtils.htmlEscape(full)) else tag)
        }

        /** http(s) or a site-relative path (`/x`, never protocol-relative `//x` or `/\\x`); anything else is not a link. */
        private fun isSafeGithubHref(href: String): Boolean =
            href.startsWith("http://", ignoreCase = true) || href.startsWith("https://", ignoreCase = true) ||
                (href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\"))

        private val GLYPH_IDS = AtomicLong()

        private fun nextCardId(): String = "glyph-card-${GLYPH_IDS.incrementAndGet()}"

        private fun hoverCardDiv(id: String, escapedText: String): String =
            "<div id=\"$id\" class=\"hidden fixed z-50 max-w-xs rounded-md border border-line-strong bg-surface px-2 py-1.5 text-left text-xs font-normal normal-case text-ink shadow-lg whitespace-normal break-words\" " +
                "popover=\"auto\" role=\"tooltip\">$escapedText</div>"

        private fun literalSafe(value: String?): String =
            value.orEmpty().trim().filter { it.isLetterOrDigit() || it == ' ' || it == '_' || it == '-' }
                .replace(Regex("_{2,}"), "_").take(40)

        private fun dateSpan(shown: String, full: String): String {
            val id = nextCardId()
            return "<span class=\"tabular-nums\" tabindex=\"0\" data-hover-card-trigger=\"$id\" aria-describedby=\"$id\">${HtmlUtils.htmlEscape(shown)}</span>" +
                hoverCardDiv(id, HtmlUtils.htmlEscape(full))
        }

        /**
         * Compact/full-toggle numeric cell (issue #1301): renders both of [CompactNumber]'s two
         * pre-formatted strings for [value] -- the compact one (`12.3k`) visible by default, with
         * the full one (`12,345`) in its `oconeco/hover-card` popover (never `title=`), and the
         * full one hidden alongside it.
         * [TableModelBuilder.numberToggle] renders a header button that `number-toggle.js` (loaded
         * globally) wires up to flip a `data-number-mode` attribute on the table wrapper, which the
         * `.cell-number-compact`/`.cell-number-full` CSS rules (`tailwind-input.css`) key off of to
         * swap which span is visible. Both strings are formatted here, server-side, per CLAUDE.md
         * ("duct tape" rule) -- the toggle only ever switches which pre-rendered string shows,
         * never reformats one in JS.
         */
        /**
         * [lowerBound] (issue #1301 round 3) flags [value] as an undercount -- e.g. the forums
         * list's Words total when a contributing document has no `word_count` yet -- by folding
         * [CompactNumber.lowerBoundNote] into the compact span's hover card and giving the full
         * span its own hover card with its own unique popover id (the full span otherwise carries
         * no hover card, since it already displays the unrounded count).
         */
        fun number(value: Long, lowerBound: Boolean = false): Cell =
            numberToggleCell(CompactNumber.compact(value), CompactNumber.full(value), lowerBound, value == 0L)

        /**
         * [BigDecimal] variant of [number] (issue #1303) -- for a metric that can carry a
         * fractional value (e.g. `/corpora`'s weighted hit count), unlike the integer-only [Long]
         * overload above. Same compact/full toggle markup; both strings keep one decimal place
         * ([CompactNumber.compact]/[CompactNumber.full]).
         */
        fun number(value: BigDecimal, lowerBound: Boolean = false): Cell =
            numberToggleCell(CompactNumber.compactDecimal(value), CompactNumber.fullDecimal(value), lowerBound, value.signum() == 0)

        private fun numberToggleCell(compact: String, full: String, lowerBound: Boolean, isZero: Boolean): Cell {
            val compactId = nextCardId()
            val compactTitle = if (lowerBound) "$full (${CompactNumber.lowerBoundNote()})" else full
            // A zero is muted (issue #176): visible, but it stops competing with real numbers.
            val muted = if (isZero) " cell-empty" else ""
            val compactSpan =
                "<span class=\"cell-number-compact$muted\" tabindex=\"0\" data-hover-card-trigger=\"$compactId\" aria-describedby=\"$compactId\">${HtmlUtils.htmlEscape(compact)}</span>"
            val compactCard = hoverCardDiv(compactId, HtmlUtils.htmlEscape(compactTitle))
            if (!lowerBound) {
                val fullSpan = "<span class=\"cell-number-full$muted\">${HtmlUtils.htmlEscape(full)}</span>"
                return html(compactSpan + fullSpan + compactCard)
            }
            val fullId = nextCardId()
            val fullSpan =
                "<span class=\"cell-number-full$muted\" tabindex=\"0\" data-hover-card-trigger=\"$fullId\" aria-describedby=\"$fullId\">${HtmlUtils.htmlEscape(full)}</span>"
            val fullCard = hoverCardDiv(fullId, HtmlUtils.htmlEscape(CompactNumber.lowerBoundNote()))
            return html(compactSpan + fullSpan + compactCard + fullCard)
        }

        /**
         * Narrow document icon for a row whose text lives elsewhere (a lazy-loaded detail panel
         * or hover card), shown only when there's something to read (issue #1301, promoted into
         * the kit and shared with `/corpora` in issue #1303 round 2 -- both callers previously
         * carried their own copy of this exact markup). [hasText] is the caller's own
         * `!description.isNullOrBlank() || !notes.isNullOrBlank()` check; this factory holds no
         * entity-shape knowledge of its own. Empty rather than a hidden element when there's
         * nothing to show, same as every other [Cell] -- a caller that needs to live-update this
         * cell after an inline edit (without a full row re-render) re-renders the row instead of
         * reaching for a stable id here.
         */
        fun textIcon(hasText: Boolean): Cell {
            if (!hasText) return empty()
            val id = nextCardId()
            return html(
                "<span class=\"inline-flex\" tabindex=\"0\" role=\"img\" aria-label=\"Description and notes\" " +
                    "data-hover-card-trigger=\"$id\" aria-describedby=\"$id\">" +
                    "<svg class=\"w-4 h-4 text-ink-muted\" fill=\"none\" stroke=\"currentColor\" viewBox=\"0 0 24 24\" aria-hidden=\"true\">" +
                    "<path stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\" d=\"M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z\"/>" +
                    "</svg></span>" +
                    hoverCardDiv(id, "Description and notes")
            )
        }
    }
}

/**
 * Server-side number formatting for [Cell.number] (issue #1301) -- [compact] rounds to one
 * decimal of thousands/millions/billions (`12.3k`, `1.2M`); [full] is the US-grouped integer
 * (`12,345`). Locale is pinned to US regardless of request locale, matching every other
 * US-formatted number already in this codebase's templates (e.g. `#numbers.formatInteger` calls
 * elsewhere default to the server locale, not the viewer's).
 */
object CompactNumber {
    // @JvmStatic (issue #1301 round-2 self-review finding): forums.html's hand-written
    // forum-row-primary-tr fragment calls these via Thymeleaf's T() operator, which resolves a
    // *static* method by reflection -- without this, a Kotlin `object`'s members only exist as
    // instance methods on its singleton, and SpEL's T(...).full(...) throws EL1004E "Method
    // full(java.lang.Long) cannot be found" at render time. Cell.number's direct Kotlin call
    // never hit this, since the compiler resolves the singleton INSTANCE itself.
    @JvmStatic
    fun full(value: Long): String = String.format(Locale.US, "%,d", value)

    /**
     * [BigDecimal] variant of [full] (issue #1303) -- one decimal place, comma-grouped, for a
     * fractional metric (e.g. a weighted hit count) that [full]'s integer-only overload can't
     * carry without losing precision. A distinct name, not an overload of [full]: forums.html's
     * `T(CompactNumber).full(docs)` resolves by SpEL reflection, which -- unlike Kotlin's own
     * static overload resolution -- treats an `Integer` argument as viable for either a `Long` or
     * a `BigDecimal` parameter via implicit conversion and throws EL1033E "ambiguous" instead of
     * picking one.
     */
    @JvmStatic
    fun fullDecimal(value: BigDecimal): String = String.format(Locale.US, "%,.1f", value)

    /** Shared wording for [Cell.number]'s `lowerBound` flag -- a single source so the generic and forums.html's hand-written render paths can't drift on the caveat's text. */
    @JvmStatic
    fun lowerBoundNote(): String = "lower bound -- some documents have no word count yet"

    @JvmStatic
    fun compact(value: Long): String {
        val abs = kotlin.math.abs(value)
        // Thresholds are shifted down from the exact unit boundary (1_000_000L, 1_000_000_000L) by
        // half the smallest %.1f increment: a value like 999_950 is >= 1_000_000 - 50_000 and so
        // takes the M tier (1.0M), rather than the k tier rounding its own display to "1000.0k".
        return when {
            abs >= 999_950_000L -> String.format(Locale.US, "%.1fB", value / 1_000_000_000.0)
            abs >= 999_950L -> String.format(Locale.US, "%.1fM", value / 1_000_000.0)
            abs >= 1_000L -> String.format(Locale.US, "%.1fk", value / 1_000.0)
            else -> value.toString()
        }
    }

    /**
     * [BigDecimal] variant of [compact] (issue #1303) -- same k/M/B tiers (via `toDouble()`, since
     * a display-only compact string needs no more precision than that), but below the `k` tier
     * falls back to [fullDecimal] (one decimal place) instead of [compact]'s bare
     * `value.toString()`, since a fractional value below 1000 (e.g. a weighted hit count of 42.5)
     * still needs its decimal shown. A distinct name, not an overload of [compact] -- see
     * [fullDecimal]'s KDoc for why.
     */
    @JvmStatic
    fun compactDecimal(value: BigDecimal): String {
        val doubleValue = value.toDouble()
        val abs = kotlin.math.abs(doubleValue)
        return when {
            abs >= 999_950_000.0 -> String.format(Locale.US, "%.1fB", doubleValue / 1_000_000_000.0)
            abs >= 999_950.0 -> String.format(Locale.US, "%.1fM", doubleValue / 1_000_000.0)
            abs >= 1_000.0 -> String.format(Locale.US, "%.1fk", doubleValue / 1_000.0)
            else -> fullDecimal(value)
        }
    }
}

/**
 * Server-side relative-time phrasing (issue #1417's Recent-activity column), ported from
 * forum-detail.js's `relativeTimeFrom` so both sides round the same way -- that JS enhancer is
 * scoped to the forum-detail page only (a `data-relative-ts` + client-side upgrade), which the
 * forums index table deliberately doesn't pull in just for one column.
 */
object RelativeTime {
    private val EXACT_UTC_FORMAT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneOffset.UTC)

    /**
     * The exact-UTC tooltip text paired with [ago] (self-review finding, PR #1425): Thymeleaf's own
     * `#temporals.format` has no timezone argument and renders in the server's default zone, so a
     * non-UTC server would show a time that disagrees with the "UTC" label and with [ago]'s own
     * UTC-based rounding. Both render paths call this instead of `#temporals.format` directly.
     */
    @JvmStatic
    fun exactUtc(instant: Instant): String = EXACT_UTC_FORMAT.format(instant) + " UTC"

    // @JvmStatic: forums.html's hand-written forum-row-primary-tr fragment calls this via
    // Thymeleaf's T() operator, same reflection requirement as CompactNumber's own methods above.
    @JvmStatic
    @JvmOverloads
    fun ago(instant: Instant, now: Instant = Instant.now()): String {
        val seconds = Duration.between(instant, now).seconds.coerceAtLeast(0)
        if (seconds < 45) return "just now"
        val minutes = Math.round(seconds / 60.0)
        if (minutes < 60) return "$minutes " + (if (minutes == 1L) "minute ago" else "minutes ago")
        val hours = Math.round(minutes / 60.0)
        if (hours < 24) return "$hours " + (if (hours == 1L) "hour ago" else "hours ago")
        val days = Math.round(hours / 24.0)
        if (days < 7) return "$days " + (if (days == 1L) "day ago" else "days ago")
        if (days < 30) {
            val weeks = Math.round(days / 7.0)
            return "$weeks " + (if (weeks == 1L) "week ago" else "weeks ago")
        }
        if (days < 365) {
            val months = Math.round(days / 30.0)
            return "$months " + (if (months == 1L) "month ago" else "months ago")
        }
        val years = Math.round(days / 365.0)
        return "$years " + (if (years == 1L) "year ago" else "years ago")
    }

    private val FULL_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("EEEE yyyy-MM-dd HH:mm z", Locale.US)

    /**
     * Compact form (issue #176): `now`, `5 min`, `3 h`, `2 d`, `3 wk`, `2 mo`, `1 y`. Same rounding and
     * thresholds as [ago]; the unit is the only difference.
     */
    @JvmStatic
    @JvmOverloads
    fun agoCompact(instant: Instant, now: Instant = Instant.now()): String {
        val seconds = Duration.between(instant, now).seconds.coerceAtLeast(0)
        if (seconds < 45) return "now"
        val minutes = Math.round(seconds / 60.0)
        if (minutes < 60) return "$minutes min"
        val hours = Math.round(minutes / 60.0)
        if (hours < 24) return "$hours h"
        val days = Math.round(hours / 24.0)
        if (days < 7) return "$days d"
        if (days < 30) return "${Math.round(days / 7.0)} wk"
        if (days < 365) return "${Math.round(days / 30.0)} mo"
        return "${Math.round(days / 365.0)} y"
    }

    /** `MM-dd` for a date in [now]'s year (in [zone]), `yyyy-MM-dd` otherwise (issue #176). */
    @JvmStatic
    @JvmOverloads
    fun dateCompact(instant: Instant, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String {
        val date = instant.atZone(zone).toLocalDate()
        val pattern = if (date.year == now.atZone(zone).year) "MM-dd" else "yyyy-MM-dd"
        return DateTimeFormatter.ofPattern(pattern, Locale.US).format(date)
    }

    /**
     * Second line of [Cell.dateStacked] (issue #179): `today` / `yesterday` by calendar day in [zone],
     * otherwise [agoCompact] (`3 d`, `4 wk`, `2 y`). A future instant gives `now`.
     */
    @JvmStatic
    @JvmOverloads
    fun dayRelative(instant: Instant, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String {
        val days = java.time.temporal.ChronoUnit.DAYS.between(instant.atZone(zone).toLocalDate(), now.atZone(zone).toLocalDate())
        return when {
            days < 0 -> "now"
            days == 0L -> "today"
            days == 1L -> "yesterday"
            else -> agoCompact(instant, now)
        }
    }

    /** Hover text for the compact forms: "2 months ago -- Tuesday 2026-10-03 15:15 EST" (server zone, weekday, 24 h). */
    @JvmStatic
    @JvmOverloads
    fun full(instant: Instant, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String =
        ago(instant, now) + " \u2014 " + FULL_FORMAT.format(instant.atZone(zone))
}

/**
 * One bulk-action-bar button (issue #1282). [href] is already baked with the current
 * filter/sort/page/size state by [TableModelBuilder.bulkAction] -- `ui/table`'s button only needs
 * to add the checked row ids via `hx-include`. [undoable] is rendered as a `data-bulk-undoable`
 * marker for future use; neither pilot migration needs it yet (both actions' only undo path would
 * be a second manual action, not the `undo-toast` HX-Trigger contract). [title] is an optional
 * tooltip -- term-triage's "Skip selected" button names the filtered corpus here, same as its
 * per-row skip button already did before this issue.
 */
data class BulkAction(val label: String, val href: String, val undoable: Boolean = false, val title: String? = null)

/** A table row's plain values -- never a JPA entity (CLAUDE.md lazy-loading rule). */
data class TableRow(
    val id: Any,
    val primaryLabel: String,
    val primaryHref: String?,
    /** Pre-rendered, trusted markup overriding [primaryLabel] for the link text (e.g. search-match highlighting). Null uses the plain, escaped [primaryLabel]. */
    val primaryLabelHtml: String? = null,
    /** Pre-rendered, trusted markup appended after the primary link (e.g. access badges). */
    val primaryBadgesHtml: String? = null,
    /** Pre-rendered, trusted markup shown under the primary cell (e.g. a search-match snippet). */
    val primarySnippetHtml: String? = null,
    /**
     * This row's shared primary-field hover card (issue #1094/#1107, UI policy section 5) -- a
     * table has no id column, so a non-null value here renders id/uuid/created/updated beside
     * the primary link via `oconeco/hover-card :: card(meta)`, wired up by the already-global
     * `hover-card.js`. Null renders no card for this row (e.g. a page not yet carrying one).
     */
    val primaryHoverCardMeta: HoverCardMeta? = null,
    val cells: Map<String, Cell> = emptyMap(),
    /**
     * The object [TableModel.actionsFragment] and [TableModel.detailRowFragment] receive as their
     * `row` argument -- an escape hatch so a page's own existing fragments (which may still take
     * an entity, unaffected by this migration) keep working untouched. `ui/table` itself never
     * reads a property off this value.
     */
    val raw: Any? = null,
    /**
     * Extra CSS class(es) appended to this row's `<tr>` -- an escape hatch for a page's own
     * pre-existing row-level JS hooks (a class its keyboard-nav/expand script already queries
     * for, e.g. forums' `forum-data-row`, issue #1107). `ui/table` itself assigns no meaning to
     * it; null adds nothing.
     */
    val rowCssClass: String? = null,
    /**
     * Extra `data-*` attributes rendered on this row's data `<tr>` (issue #1133) -- a page-level
     * escape hatch for a per-row JS/test hook `ui/table` has no built-in slot for (e.g.
     * search-list's `data-can-edit`/`data-forum-id`). A null value is omitted entirely rather than
     * rendered as the literal string "null"; every value (null or not) goes through Thymeleaf's
     * normal attribute escaping, never `utext`. Keys are controller-built, never request input,
     * and are validated below so a typo fails fast instead of silently rendering nothing.
     */
    val dataAttributes: Map<String, String?> = emptyMap(),
    /**
     * Whether this row renders a bulk-select checkbox when [TableModel.selectable] is on (issue
     * #1282). Default true; a page sets this false for a row with no corresponding single-row
     * action either (e.g. term-triage's already-FILED/SKIPPED rows) so bulk-select can never act
     * on a row the per-row UI itself wouldn't let a reviewer touch. `ui/table` still renders the
     * column's `<td>` either way, empty when false, so cell alignment never shifts row to row.
     */
    val selectable: Boolean = true,
    /**
     * When set, this row polls its own row fragment via htmx (issue #1498): `hx-get=pollHref`,
     * `hx-trigger="every 5s [this.offsetParent !== null]"`, `hx-swap="outerHTML"` on the row's
     * own data `<tr>` -- the same self-polling pattern `fragments/ui/job-card :: card` already
     * uses for a whole card, just scoped to one `ui/table` row. The endpoint this points at
     * should render `oconeco/table :: dataRow(table, row)` for just this one row's data `<tr>`
     * (the same `table` the full list render used, so column defs/widths stay identical) -- never
     * the combined `row(table, row, oob)` fragment, which would also re-emit a fresh, always-
     * collapsed detail `<tr>` on every poll (see `oconeco/table.html`'s own `dataRow` KDoc). Null (the
     * default) renders no poll attributes; a caller nulls this out once the row's own state is
     * terminal, so a finished row's own re-render stops polling without the page noticing.
     */
    val pollHref: String? = null,
    /**
     * This row's leading-glyph name in `oconeco/entity-icons` (UI policy §5 "The label is the only link; the leading glyph expands"),
     * overriding [TableModel.entityIcon] for a table that mixes kinds (a Discussion
     * table of questions, answers and comments). Null uses the table's default.
     */
    val entityIcon: String? = null,
    /**
     * Where a row click loads this row's details, on a table with [TableModel.detailsPanelTarget]
     * (a workspace with a details panel, UI policy §5). Null: a click on this row does nothing.
     */
    val panelHref: String? = null,
    /**
     * Tree-table mode only ([TableModel.tree], issue #106): how deep this row sits, 0 for a root.
     * Rows must arrive in pre-order (a parent, then its whole subtree, then the next sibling), and
     * a row's depth is at most one more than the row before it; [TableModelBuilder.build] rejects
     * anything else. The primary cell indents by about 1rem per level and `aria-level` is
     * `depth + 1`. Ignored (leave 0) on a flat table.
     */
    val depth: Int = 0,
    /**
     * Tree-table mode only: the [id] of this row's parent, or null for a root. Optional, since
     * the structure already follows from [depth] and row order; when set it must equal the row
     * that order implies (a mismatch fails fast in [TableModelBuilder.build]). Rendered as
     * `data-tree-parent` so a page's own script can find a row's parent.
     */
    val parentId: Any? = null,
    /**
     * Tree-table mode only: how many direct children this row has, for the "(n)" count beside
     * its label. 0 (the default) means "use the number of child rows actually in [TableModel.rows]";
     * set it when the page knows more children exist than it rendered (a filtered tree, or
     * subtrees to load later). A row is a parent (gets the ▸/▾ toggle) when it has child rows
     * here or a non-zero [childCount].
     */
    val childCount: Int = 0,
    /**
     * Tree-table mode only: forces this parent open (true) or closed (false) on first render,
     * over the table's [TableModelBuilder.tree] `expandToDepth` rule. Null follows that rule.
     * Use it for "show this node"; see also `expandAncestorsOf` on the builder.
     */
    val expanded: Boolean? = null,
) {
    init {
        require(depth >= 0) { "TableRow.depth must be >= 0 (was $depth)" }
        dataAttributes.keys.forEach { key ->
            require(DATA_ATTRIBUTE_KEY.matches(key)) {
                "Invalid TableRow.dataAttributes key \"$key\": must match ${DATA_ATTRIBUTE_KEY.pattern}"
            }
        }
    }

    /**
     * Pre-built `th:attr` spec fragment for [dataAttributes] (a leading comma when non-empty, so
     * `ui/table.html` can simply concatenate it after `data-row-id=...`) -- preprocessed via
     * Thymeleaf's `__...__` syntax, since a single `th:attr` can only appear once per tag and the
     * set of keys here is dynamic per row. Each value still goes through the engine's own
     * attribute-value escaping in the second parse pass; null-valued entries are dropped here so
     * they never render at all.
     */
    val dataAttributeSpec: String
        get() = dataAttributes.entries
            .filter { it.value != null }
            .joinToString("") { (key, _) -> ",data-$key=\${row.dataAttributes.get('$key')}" }

    companion object {
        private val DATA_ATTRIBUTE_KEY = Regex("^[a-z][a-z0-9-]*$")
    }
}

/**
 * One row's first-render tree state (tree-table mode, issue #106), computed by
 * [TableModelBuilder.build] from [TableRow.depth] and row order and read by `oconeco/table` as
 * `table.treeStates.get(row.id)`. [parent] is whether the row gets a toggle; [expanded] only means
 * something when it is; [hidden] is true when any ancestor starts collapsed (the row renders with
 * class `hidden`, and `table-tree.js` shows it when the ancestors open). [childCount] is the
 * number shown beside the label.
 */
data class TreeRowState(
    val parent: Boolean,
    val expanded: Boolean,
    val hidden: Boolean,
    val childCount: Int,
    val parentId: Any?,
)

data class TableSort(val field: String?, val direction: String) {
    fun isAsc() = direction.equals("asc", ignoreCase = true)
}

/** One engine a table's search bar can offer as a [SearchEngineChip] (issue #1284, UI policy section 5) -- [key] is the query-param value, [label] the chip text. */
data class SearchEngineOption(val key: String, val label: String)

/**
 * One search-engine chip rendered next to a table's free-text search box (issue #1284) -- a
 * pre-built toggle link baking in every [TableModelBuilder.baseParams], the current sort, and
 * page size, following [TableColumn.sortHref]'s existing controller-builds-the-href pattern
 * rather than a checkbox needing `hx-include`. [href] always resets to page 0 -- changing which
 * engines are selected changes which rows match at all, so an existing page number would no
 * longer mean the same thing.
 */
data class SearchEngineChip(
    val key: String,
    val label: String,
    val selected: Boolean,
    val href: String,
)

/** Paging state plus the already-built, already-encoded links for the top/bottom pager. */
data class TablePage(
    val number: Int,
    val size: Int,
    val totalElements: Long,
    val totalPages: Int,
    val numberOfElements: Int,
    val prevHref: String? = null,
    val nextHref: String? = null,
    /**
     * The same link as [prevHref]/[nextHref] but for any page: its page param holds [PAGE_TOKEN]
     * (the 0-based page number goes there). The pager's page-number box and the `[` `]` keys (issue
     * #193) fill it in client side, so every filter/sort/cols param still rides along. Null in a tree.
     */
    val pageHrefTemplate: String? = null,
    /** Like [pageHrefTemplate] for the page-size select: page 0 and [SIZE_TOKEN] as the size. Null in a tree. */
    val sizeHrefTemplate: String? = null,
) {
    companion object {
        const val PAGE_TOKEN = "__PAGE__"
        const val SIZE_TOKEN = "__SIZE__"
    }

    fun hasPrevious(): Boolean = number > 0
    fun hasNext(): Boolean = number < totalPages - 1
    val firstIndex: Long get() = if (numberOfElements == 0) 0 else number.toLong() * size + 1
    val lastIndex: Long get() = number.toLong() * size + numberOfElements
}

/**
 * Everything `ui/table :: table(table)` needs to render one list page. Build one with
 * [TableModelBuilder] from a controller handler, after you already have a `Page<T>` from your
 * repository/service -- see the builder's own KDoc for a worked example.
 *
 * `ui/table` renders, in order: the top pager, sortable column headers (primary column first;
 * each row's [TableRow.primaryHref] is its label link and the leading glyph, see [entityIcon], expands the row), the rows (an error row if [error] is set, an empty
 * state with [emptyMessage] if [rows] is empty, otherwise one `<tr>` per row), and the bottom
 * pager. [actionsFragment] and [detailRowFragment] are optional per-row extension points for a
 * page's own markup (an actions menu, an expandable detail row) -- `ui/table` forwards
 * [TableRow.raw] to them and never looks inside it itself.
 */
data class TableModel(
    val tableId: String,
    val primaryColumnLabel: String,
    val primarySortHref: String?,
    val primarySortDirection: String?,
    val columns: List<TableColumn>,
    val rows: List<TableRow>,
    val sort: TableSort,
    val page: TablePage,
    val pageSizeOptions: List<Int> = PageSizePolicy.BASE_OPTIONS,
    val activeFilterCount: Int = 0,
    val emptyMessage: String = "No results.",
    /**
     * Pre-rendered, trusted markup shown instead of [emptyMessage] when a page's empty state needs
     * more than plain text -- e.g. a "Create the first forum" / "Login to create or join" link
     * (issue #1107). Null (the default) keeps every other page's plain-text [emptyMessage] exactly
     * as before this field existed.
     */
    val emptyMessageHtml: String? = null,
    /** Plain-text header hover-card help for the primary column (issue #305, UI-TBL-11). */
    val primaryColumnTitle: String? = null,
    /** Pre-rendered, trusted formatted HTML header hover card for the primary column (issue #305, UI-TBL-11); takes precedence over [primaryColumnTitle]. */
    val primaryColumnHelpHtml: String? = null,
    val error: String? = null,
    val actionsColumnLabel: String = "Actions",
    val actionsFragment: String? = null,
    val detailRowFragment: String? = null,
    /**
     * Makes `table-expand.js` (issue #1133) act on
     * this table (`data-table-expand="kit"`). Requires [detailRowFragment] -- [TableModelBuilder]
     * enforces this at [TableModelBuilder.build] time, since a toggle with nothing to expand is a
     * builder mistake, not a renderable state.
     */
    val expandable: Boolean = false,
    /**
     * Opts an [expandable] table's detail row into lazy loading (issue #1477): `table-expand.js`
     * fires a `table-expand:load` event at the detail row's `[data-table-expand-content]` element
     * on every expand (an `hx-get` the page's own markup wires up) and clears that element's
     * `innerHTML` on collapse. The clear matters as much as the fetch -- a [detailRowFragment] that
     * reuses fixed-id markup (a fragment written for one-instance-per-page use, e.g.
     * `question-sections :: answers-section`'s `#answers-section`) is only safe across many rows
     * because exactly one row's content ever exists in the DOM at a time; without the clear, a
     * second expand would leave a stale duplicate id behind from the first. Requires [expandable];
     * [detailRowFragment] should then render a thin placeholder (a loading indicator plus the
     * `hx-get` wiring), never the real content inline, or there is nothing left to lazily load.
     */
    val lazyDetail: Boolean = false,
    /**
     * When set, pins the primary column to this percent width (`table-layout:fixed`, issue #1201)
     * instead of letting the browser auto-size it -- the Discussion tab's inputs table needs its
     * primary "Title / Excerpt" column at >=55% so type/author/date don't crowd it out. Null (the
     * default) renders exactly as before this field existed.
     */
    val primaryColumnWidthPercent: Int? = null,
    /**
     * Pins the primary column's `<th>` to at least this many `rem` wide (issue #1301) -- unlike
     * [primaryColumnWidthPercent], this works in the default (non-`table-layout:fixed`) rendering
     * mode, so it's the right knob for "make this one column wider" without forcing every other
     * column onto a percent width too. Null (the default) renders exactly as before this field
     * existed.
     */
    val primaryColumnMinWidthRem: Int? = null,
    /**
     * First-click sort direction of the primary column (issue #507); see [TableColumn.firstSortDirection].
     */
    val primaryFirstSortDirection: String? = null,
    /**
     * Renders a header "Show full numbers" / "Show compact numbers" toggle button (issue #1301)
     * that `number-toggle.js` (loaded globally) wires to flip every [Cell.number] cell in this
     * table between its compact and full string, persisting the choice (compact/full) for the
     * viewer in `localStorage`. Set this whenever a table has at least one [Cell.number] column --
     * `ui/table` itself renders the button unconditionally when true, regardless of whether any
     * row actually has a numeric cell.
     */
    val numberToggle: Boolean = false,
    /**
     * Renders a leading bulk-select checkbox column, a header "select all on this page" checkbox,
     * and the bulk-action bar (issue #1282). [TableModelBuilder] enforces at build time that this
     * is only ever true alongside at least one [bulkActions] entry -- a checkbox column with no
     * bulk action to run is a builder mistake, not a renderable state.
     */
    val selectable: Boolean = false,
    /** Request param name the row checkboxes submit under (e.g. `ids`, `contentIds`). */
    val selectionParamName: String = "ids",
    /**
     * Extra CSS selector `ui/table`'s bulk-action buttons add to their `hx-include`, on top of
     * this table's own checked row checkboxes -- for filter state a page's own
     * [TableModelBuilder.baseParams] doesn't already cover under the bulk endpoint's own param
     * name (e.g. term-triage's `queueCorpusId`, a different name than the GET list's `corpusId`).
     * Null adds nothing.
     */
    val bulkIncludeSelector: String? = null,
    val bulkActions: List<BulkAction> = emptyList(),
    /**
     * Every declared non-primary column (issue #1283), paired with whether it's currently
     * visible -- the column chooser's own checkbox list (`oconeco/column-chooser ::
     * chooser(table)`). [columns] above is already filtered down to the visible subset, so
     * `ui/table` itself renders no hidden column's header or cell without needing to know this
     * field exists.
     */
    val columnChoices: List<ColumnChoice> = emptyList(),
    /**
     * The currently-visible column keys, comma-joined -- always populated (never null) -- except
     * right after a Reset, when it is the marker `_default` (`COLS_DEFAULT`) instead. It is meant to
     * be echoed as-is in the page's own hidden `cols` input (never split into keys), so the marker
     * keeps travelling and the saved-prefs redirect leaves the defaults alone (see `oconeco/column-chooser`'s KDoc). Either way a plain form
     * resubmit that doesn't touch the chooser still carries the current state forward, the
     * same way the `sort` hidden input already does for [sort].
     */
    val columnsParam: String = "",
    /**
     * True only when the viewer (or a one-time saved-prefs redirect) explicitly chose a `cols`
     * selection -- i.e. a `cols` request param was present, however it got there, including the
     * Reset marker `_default` (so it stays true after a Reset) -- as opposed to
     * every column simply defaulting to visible. The page's hidden `cols` input is only rendered
     * with `name="cols"` when this is true: a plain resubmit of a page nobody has ever customized
     * must NOT start pinning today's default column set into the URL (and, via the view-prefs
     * Save button, into saved prefs), or a column added later would silently start hidden for
     * every user who merely searched or sorted that page once.
     */
    val columnsExplicit: Boolean = false,
    /** Search-engine chips (issue #1284), or null for a table that doesn't offer engine selection at all -- rendered by `oconeco/table :: searchEngineChips(chips)`, called explicitly by the page inside its own filter form, next to `q` (not auto-embedded in `table(table)`'s wrapper, same convention as `view-prefs-toolbar`). */
    val searchEngineChips: List<SearchEngineChip>? = null,
    /** Compare-view link (issue #1284), non-null only when 2+ engines are selected and the page configured a compare URL. */
    val compareHref: String? = null,
    /**
     * Comma-joined currently-selected engine keys (issue #1284), or null when the page never
     * called [TableModelBuilder.searchEngines] -- the `searchEngineChips` fragment renders this
     * into a hidden `name="engines"` input inside the same `data-view-prefs-source` form so
     * `view-prefs-toolbar.js`'s Save reads the live selection the same way it reads `size`/`sort`.
     */
    val selectedSearchEngineKeysCsv: String? = null,
    /**
     * Optional fixed `max-height` in rem on the table's scroll wrapper (issue #1497).
     *
     * **Discouraged on main tables inside an `oconeco/panel` (oconeco-ui#272):** `oconeco/panel`
     * enables viewport-fit (`data-fit-viewport="true"`, up to 90-95% of the viewport) and vertical
     * drag-resize (`resize-y`) by default, and `oconeco/table` marks itself `data-fill` so a
     * 20-row table opens tall enough without cramped internal scrolling when the viewport allows.
     * Avoid hardcoded small caps (such as `28`) on main tables; use [boundedHeightRem] only when a
     * bare table outside a panel truly needs a fixed rem ceiling.
     */
    val boundedHeightRem: Int? = null,
    /**
     * Why this table opts out of one-line rows (UI policy §5 "Full by default; rows are one line":
     * "opt-out with a one-line reason"). Null (the default) means one-line rows; see [oneLineRows].
     * Set it with [TableModelBuilder.wrapRows]; it is rendered as `data-wrap-rows-reason` on the
     * `<table>` so the exception is visible in the page source.
     */
    val wrapRowsReason: String? = null,
    /**
     * Table-level switch for the pop-out column (issue #195). Null (the default) infers it from the
     * rows ([hasPopout]). A page that renders ONE row on its own (a `row.pollHref` endpoint swapping the
     * `dataRow` fragment) must set this to the full table's value via [TableModelBuilder.popoutColumn],
     * else a one-row model with no detail URL drops the cell and the row is a cell short of the header.
     */
    val popoutColumn: Boolean? = null,
    /** Fixed width in rem of the actions column's `<th>`; see [oneLineRows]. Null leaves it unsized. */
    val actionsColumnWidthRem: Int? = null,
    /**
     * Issue #8: when true, sort and pager links also carry `hx-get` + `hx-target` (the table wrapper)
     * + `hx-swap="outerHTML"` + `hx-push-url` + `hx-indicator` (the `-loading` element), so a sort or
     * page change swaps the table fragment in place and updates the URL. False (the default) leaves
     * the markup as plain links.
     *
     * Controller contract: return the `oconeco/table :: table` fragment only when `HX-Request` is set,
     * `HX-Boosted` is not, AND `HX-History-Restore-Request` is not (htmx also sends `HX-Request` when a Back/Forward
     * misses its history cache, and a bare fragment there would render with no page chrome), and send
     * `Vary` on those headers. [TableFragmentRequest.wantsFragment] does both.
     *
     * Known limitation: the page's filter `<form>` (its `sort`/`size` hidden inputs and the
     * [searchEngineChips] hrefs) sits outside the swapped wrapper, so it keeps the pre-sort values
     * after an in-place sort. Until those are refreshed out-of-band by the consuming page, the next
     * filter change reverts the sort and "Save view" stores the old sort. Prefer plain links
     * (leave this off) on a table whose page has such a filter form.
     */
    val inPlace: Boolean = false,
    /**
     * The leading glyph's `oconeco/entity-icons` name for every row (UI policy §5 "The label is the only link;
     * the leading glyph expands"): `topic`, `question`, ... It is the expand button at the start of the primary cell. A row with a [TableRow.primaryHref]
     * renders its label as the row's one link to the detail page.
     * Null (and no [TableRow.entityIcon]) falls back to `expand` where the glyph is the expand button; a table with no expand mode (every tree table) draws no glyph at all then (issue #176).
     */
    val entityIcon: String? = null,
    /**
     * A workspace with a details panel (UI policy §5): a row click loads the row's
     * [TableRow.panelHref] into this CSS selector (htmx GET, innerHTML) instead of expanding the
     * row. Set with [TableModelBuilder.detailsPanel]; can't be combined with [expandable].
     */
    val detailsPanelTarget: String? = null,
    /**
     * Tree-table mode (issue #106): the rows are a hierarchy, rendered with the same columns, the
     * primary cell indented by [TableRow.depth] behind a ▸/▾ toggle, and `table-tree.js` collapsing
     * and expanding subtrees client side (click the toggle, or ←/→ on a focused row; ARIA treegrid:
     * `aria-level`, `aria-expanded` on parents). Sorting and paging are off, since a sorted or
     * paged tree would cut subtrees apart; the table says so ([treeNote]). Set with
     * [TableModelBuilder.tree]. Not combinable with [expandable]: a detail row isn't part of the
     * tree, so it would stay visible under a collapsed parent; [TableModelBuilder.build] rejects it.
     * Also not combinable with [TableRow.pollHref]: a polled row is swapped in with its first-render
     * open/closed state, losing the viewer's collapse or expand; [TableModelBuilder.build] rejects that too.
     */
    val tree: Boolean = false,
    /** Per-row first-render tree state, keyed by [TableRow.id]; empty unless [tree]. */
    val treeStates: Map<Any, TreeRowState> = emptyMap(),
    /** The line shown above a tree table saying why paging and sorting are off. Null unless [tree]. */
    val treeNote: String? = null,
    /**
     * Whether the item count also shows in the top pager bar (issue #102; the bottom bar always shows it).
     * Null (the default) applies the rule: on at `xl` and wider, for a table with at least
     * [TOP_COUNT_MIN_CONTENT_COLUMNS] body-content columns, off otherwise. `true` forces it on at every
     * width, `false` off. Either way a multi-page table keeps its top Previous/Next controls; only
     * the count text goes. Set with [TableModelBuilder.topCount].
     */
    val showTopCount: Boolean? = null,
) {
    /** CSS selector of the swappable table wrapper (stable id, see table.html). */
    val swapTarget: String get() = "#$tableId-wrap"

    /** CSS selector of the `htmx-indicator` "Loading" element inside the wrapper, for `hx-indicator` on in-place links. */
    val loadingSelector: String get() = "#$tableId-loading"

    /**
     * Body-content (data) columns: the primary column plus every visible column that is not [TableColumn.pinned]
     * (a hand-built select checkbox). The bulk-select, expand-toggle and actions columns are not counted.
     * Issue #102.
     */
    val contentColumnCount: Int get() = 1 + columns.count { !it.pinned }

    /**
     * How the top pager bar shows the item count (issue #102): `always`, `xl` (visible from Tailwind's `xl`,
     * 1280px, up) or `off`. The template turns this into responsive classes; no JS measures anything.
     */
    val topCountMode: String
        get() = when (showTopCount) {
            true -> "always"
            false -> "off"
            null -> if (contentColumnCount >= TOP_COUNT_MIN_CONTENT_COLUMNS) "xl" else "off"
        }

    /** Total `<td>`s in a row, for a detail row's `colspan`: primary + columns + an actions column + a bulk-select column (the expand toggle is the leading glyph in the primary cell, not a column of its own) + the pop-out column ([hasPopout]), each if present. */
    val columnCount: Int get() = 1 + columns.size + (if (actionsFragment != null) 1 else 0) + (if (selectable) 1 else 0) + (if (hasPopout) 1 else 0)

    /**
     * Whether the table draws the narrow last "open detail page" pop-out column (issue #195, UI
     * policy §5): true when at least one row has a detail URL ([TableRow.primaryHref]). A row without
     * one gets an empty cell, so the columns stay aligned.
     */
    val hasPopout: Boolean get() = popoutColumn ?: rows.any { it.primaryHref != null }

    /**
     * The URL a polling row fetches (issue #217): [TableRow.pollHref] plus `popout=1` or `popout=0`
     * ([POPOUT_PARAM]) saying whether this table has the pop-out column. The poll endpoint reads it with
     * [TableModelBuilder.popoutColumnParam], so its one-row model keeps the same cell count as the header
     * without the app hard-coding the table's setting. Null when the row does not poll.
     */
    fun pollUrl(row: TableRow): String? {
        val href = row.pollHref ?: return null
        val hash = href.indexOf('#')
        val base = if (hash >= 0) href.substring(0, hash) else href
        val frag = if (hash >= 0) href.substring(hash) else ""
        if (Regex("[?&]$POPOUT_PARAM=").containsMatchIn(base)) return href
        return base + (if ('?' in base) "&" else "?") + "$POPOUT_PARAM=" + (if (hasPopout) "1" else "0") + frag
    }

    /**
     * One-line rows (UI policy §5 "Full by default; rows are one line"), on unless [wrapRowsReason]
     * is set. The table renders with `table-layout:fixed; width:100%`, and every cell's content sits in
     * a one-line clip box (`truncate`, `min-width:0` on its children): never wrapped, never
     * scrolled, cut off with "…". A cell whose text really is cut off shows its fuller text (up to
     * ~400 characters) in a hover card after ~400ms, or on `i` with the row focused
     * (`hover-card.js`). Content can then never set the table's width, so the actions column stays
     * in view. Give every non-primary column a width ([TableColumn.widthRem] or
     * [TableColumn.widthPercent]) and the actions column [actionsColumnWidthRem]; the primary column
     * takes the rest. This is the default; [wrapRowsReason] turns it off.
     */
    val oneLineRows: Boolean get() = wrapRowsReason == null

    /**
     * What a click on a row (anywhere but a link, button or field) does, rendered as
     * `data-table-expand` and acted on by `table-expand.js` (UI policy §5 "Click anywhere else
     * expands the row"):
     * - `kit`: [expandable] -- opens the row's detail row (and un-clips the row's cells);
     * - `panel`: [detailsPanelTarget] -- loads the row's [TableRow.panelHref] into the panel;
     * - `inline`: every other [oneLineRows] table -- the row's cells show their full text (a cell
     *   past about half its panel's height scrolls inside itself); `o` opens the row's detail link.
     *   A row with nothing cut off draws no expand cue (table-expand.js, oconeco-ui#181);
     * - null: a [wrapRowsReason] table with no detail row, whose rows already show everything; or
     *   a table with a [detailRowFragment] but no [expandable], i.e. a page whose own script
     *   expands its rows (corpusminder's forums index, admin navigation): the lib stays out of
     *   its way rather than acting on the same click twice. Moving it to [expandable] opts in.
     */
    val expandMode: String?
        get() = when {
            expandable -> "kit"
            detailsPanelTarget != null -> "panel"
            detailRowFragment != null -> null
            oneLineRows -> "inline"
            else -> null
        }

    /** ARIA role for the primary column's header hover card: `"group"` when [primaryColumnHelpHtml] holds links/controls, else `"tooltip"` (`oconeco-ui#334`). */
    val primaryColumnHelpRole: String
        get() = HoverCardHtml.roleFor(primaryColumnHelpHtml)

    /**
     * The primary column's `<th>` width in one-line mode: [primaryColumnWidthPercent] if set, else
     * whatever the columns' [TableColumn.widthPercent]s leave (at least 10%), so under the table's
     * auto layout it takes the rest of the width without squeezing percentage columns out.
     */
    /**
     * Minimum width of the whole `<table>` in rem when the primary column has both a percentage and a floor
     * under `table-layout:fixed` (issue #507), where a `<th>` min-width is ignored: floor / percent, rounded up,
     * so the percentage column never drops below [primaryColumnMinWidthRem]. Null when either value is unset
     * or in one-line mode (auto layout honours the `<th>` min-width itself).
     */
    val primaryColumnFixedLayoutMinWidthRem: Int?
        get() {
            val pct = primaryColumnWidthPercent ?: return null
            val floor = primaryColumnMinWidthRem ?: return null
            if (oneLineRows || pct <= 0) return null
            return Math.ceil(floor * 100.0 / pct).toInt()
        }

    val oneLinePrimaryWidthPercent: Int
        get() = primaryColumnWidthPercent ?: (100 - columns.sumOf { it.widthPercent ?: 0 }).coerceAtLeast(10)

    companion object {
        /** Query parameter the lib adds to every polling row's URL ([pollUrl]), issue #217. */
        const val POPOUT_PARAM = "popout"

        /** Body-content columns at which the top count shows by default (on `xl`+), issue #102. */
        const val TOP_COUNT_MIN_CONTENT_COLUMNS = 6
    }
}

/**
 * Small Kotlin builder for a [TableModel]. A controller handler builds one after it already has a
 * `Page<T>` (or any list) of rows, maps that page's content to [TableRow]s itself (pulling plain
 * values off entities -- never passing an entity through, except opaquely as [TableRow.raw] for
 * an existing per-row fragment that already took one before this migration), and renders
 * `ui/table :: table(${table})`:
 *
 * ```kotlin
 * val pageResult: Page<Corpus> = corpusService.searchIndex(...)
 * val table = TableModelBuilder(tableId = "corpora", baseUrl = "/corpora")
 *     .baseParams(mapOf("q" to query, "status" to status?.name, "size" to pageResult.size))
 *     .primaryColumn(label = "Label", sortKey = "label")
 *     .column("owner", "Owner")
 *     .column("status", "Status", sortable = true)
 *     .sort(sortField, if (ascending) "asc" else "desc")
 *     .page(pageResult)
 *     .emptyMessage("No corpora match this filter.")
 *     .rows(
 *         pageResult.content.map { corpus ->
 *             TableRow(
 *                 id = corpus.id!!,
 *                 primaryLabel = corpus.label ?: "Untitled #${corpus.id}",
 *                 primaryHref = "/corpora/${corpus.id}",
 *                 cells = mapOf(
 *                     "owner" to Cell.text(corpus.ownerUserId?.let { "user-$it" } ?: "Shared"),
 *                     "status" to Cell.text(corpus.status.name),
 *                 ),
 *             )
 *         }
 *     )
 *     .build()
 * model.addAttribute("table", table)
 * ```
 *
 * [baseParams] is every non-paging, non-sort query param the current view should keep across a
 * page/sort link (filters, the free-text query, the page size) -- `page` and `sort` are added
 * automatically by [build]. A value of `null` in [baseParams] is simply omitted. An [Iterable]
 * value (a multi-select filter) is emitted as one repeated query param per element, e.g.
 * `types=QUESTION&types=TOPIC` -- never `toString()`'d as a single `types=[QUESTION, TOPIC]`
 * param, which Spring would then split on `,` into two params neither matching any real value
 * (issue #1158's self-review finding, against `ForumController`'s `types` filter).
 */
class TableModelBuilder(private val tableId: String, private val baseUrl: String) {
    private val columns = mutableListOf<TableColumn>()
    private var primaryColumnLabel = "Name"
    private var primarySortKey: String? = null
    private var primaryColumnTitle: String? = null
    private var primaryColumnHelpHtml: String? = null
    private var rows: List<TableRow> = emptyList()
    private var sort = TableSort(null, "asc")
    private var page = TablePage(0, PageSizePolicy.DEFAULT, 0, 0, 0)
    private var baseParams: Map<String, Any?> = emptyMap()
    private var pageSizeOptions = PageSizePolicy.BASE_OPTIONS
    private var activeFilterCount = 0
    private var emptyMessage = "No results."
    private var emptyMessageHtml: String? = null
    private var error: String? = null
    private var actionsColumnLabel = "Actions"
    private var actionsFragment: String? = null
    private var detailRowFragment: String? = null
    private var expandable = false
    private var lazyDetail = false
    private var primaryColumnWidthPercent: Int? = null
    private var primaryColumnMinWidthRem: Int? = null
    private var primaryFirstSortDirection: String? = null
    private var numberToggle = false
    private var boundedHeightRem: Int? = null
    private var wrapRowsReason: String? = null
    private var popoutColumn: Boolean? = null
    private var actionsColumnWidthRem: Int? = null
    private var inPlace = false
    private var entityIcon: String? = null
    private var showTopCount: Boolean? = null
    private var detailsPanelTarget: String? = null
    private var selectable = false
    private var selectionParamName = "ids"
    private var bulkIncludeSelector: String? = null
    private var bulkActions: List<PendingBulkAction> = emptyList()
    private var requestedVisibleColumns: List<String>? = null

    /** True when the request said `cols=_default` (column chooser Reset): columns stay the defaults, but every built link must keep saying so (issue #342). */
    private var colsResetRequested = false
    private var tree = false
    private var treeExpandToDepth = 1
    private var treeExpandAncestorsOf: Set<Any> = emptySet()

    /** The resolved `cols=...` value to append to every built href once [build] has run; null before then or when nothing was explicitly requested. */
    private var resolvedColsParam: String? = null

    /** One queued [bulkAction] call, baked into a real [BulkAction] at [build] time once `sort`/`page`/`size` are final. */
    private data class PendingBulkAction(val label: String, val href: String, val undoable: Boolean, val extraParams: Map<String, Any?>, val title: String?)
    private var searchEngineOptions: List<SearchEngineOption> = emptyList()
    private var selectedEngineKeys: Set<String> = emptySet()
    private var engineParamName = "engines"
    private var compareUrl: String? = null
    private var rankOnlySelection: Set<String>? = null
    private var rankSortField: String = "match"
    private var pageParamName = "page"
    private var sizeParamName = "size"
    private var sortParamName = "sort"
    private var colsParamName = "cols"

    fun primaryColumn(
        label: String,
        sortKey: String? = null,
        title: String? = null,
        helpHtml: String? = null,
        firstSortDirection: String? = null,
    ) = apply {
        primaryFirstSortDirection = normalizeFirstDir(firstSortDirection)
        primaryColumnLabel = label
        primarySortKey = sortKey
        primaryColumnTitle = title
        primaryColumnHelpHtml = helpHtml
    }

    fun column(
        key: String,
        label: String,
        sortable: Boolean = false,
        align: ColumnAlign = ColumnAlign.LEFT,
        title: String? = null,
        maxWidthRem: Int? = null,
        widthPercent: Int? = null,
        hiddenByDefault: Boolean = false,
        chooserLabel: String? = null,
        pinned: Boolean = false,
        widthRem: Int? = null,
        helpHtml: String? = null,
        firstSortDirection: String? = null,
    ) = apply { columns.add(TableColumn(key, label, sortable, align, title, maxWidthRem, widthPercent, hiddenByDefault = hiddenByDefault, chooserLabel = chooserLabel, pinned = pinned, widthRem = widthRem, helpHtml = helpHtml, firstSortDirection = normalizeFirstDir(firstSortDirection))) }

    private fun normalizeFirstDir(dir: String?): String? = dir?.lowercase()?.also {
        require(it == "asc" || it == "desc") { "firstSortDirection must be \"asc\" or \"desc\", got \"$dir\"" }
    }

    fun rows(rows: List<TableRow>) = apply { this.rows = rows }

    /** [direction] is case-insensitive; stored lower-case to match the `sort=field,dir` URL convention. */
    fun sort(field: String?, direction: String) = apply { this.sort = TableSort(field, direction.lowercase()) }

    fun page(number: Int, size: Int, totalElements: Long, totalPages: Int, numberOfElements: Int) =
        apply { this.page = TablePage(number, size, totalElements, totalPages, numberOfElements) }

    fun page(springPage: Page<*>) =
        apply { this.page = TablePage(springPage.number, springPage.size, springPage.totalElements, springPage.totalPages, springPage.numberOfElements) }

    fun baseParams(params: Map<String, Any?>) = apply { this.baseParams = params }

    /**
     * Explicit per-page override (issue #1329 scope item 4) -- a heavy page caps the offered
     * choices below [user]'s own role maximum (e.g. content fragments' `[10, 20, 50, 100]`), never
     * above it. Most tables should call [pageSizeOptionsForUser] instead and let [PageSizePolicy]
     * decide; reach for this only with a one-line reason in a comment at the call site.
     */
    fun pageSizeOptions(options: List<Int>) = apply { this.pageSizeOptions = options }

    fun activeFilterCount(count: Int) = apply { this.activeFilterCount = count }
    fun emptyMessage(message: String) = apply { this.emptyMessage = message }
    /** Trusted markup (issue #1107) shown instead of [emptyMessage] -- e.g. a "Create the first X" link. */
    fun emptyMessageHtml(html: String?) = apply { this.emptyMessageHtml = html }
    fun error(message: String?) = apply { this.error = message }
    fun actionsColumn(label: String, fragment: String) = apply {
        actionsColumnLabel = label
        actionsFragment = fragment
    }
    fun detailRowFragment(fragment: String?) = apply { this.detailRowFragment = fragment }

    /** Opts this table into the leading expand-toggle column and `table-expand.js` (issue #1133). Requires [detailRowFragment] -- enforced in [build]. */
    fun expandable() = apply { this.expandable = true }

    /** Opts an [expandable] table's detail row into lazy loading (issue #1477); see [TableModel.lazyDetail]. Requires [expandable] -- enforced in [build]. */
    fun lazyDetail() = apply { this.lazyDetail = true }

    /** Pins the primary column to [percent] width (issue #1201). Null clears it back to auto-sizing. */
    fun primaryColumnWidthPercent(percent: Int?) = apply { this.primaryColumnWidthPercent = percent }

    /** Pins the primary column's `<th>` to at least [rem] wide (issue #1301). Null clears it back to auto-sizing. */
    fun primaryColumnMinWidth(rem: Int?) = apply { this.primaryColumnMinWidthRem = rem }

    /** Opts this table into the header compact/full number toggle (issue #1301); see [TableModel.numberToggle]. */
    fun numberToggle() = apply { this.numberToggle = true }

    /**
     * Sets an explicit `max-height` in rem on the table's scroll wrapper (issue #1497).
     * Discouraged on main tables inside an `oconeco/panel`: let the panel's default `panelfit` +
     * `resize-y` size the `data-fill` table to the viewport instead of hardcoding a small cap such
     * as `boundedHeight(28)` (oconeco-ui#272); see [TableModel.boundedHeightRem].
     */
    fun boundedHeight(rem: Int) = apply { this.boundedHeightRem = rem }

    /**
     * Opts this table out of one-line rows (UI policy §5: "opt-out with a one-line reason"), so its
     * cells wrap as before. [reason] is required: say in one line why this table can't be one line,
     * e.g. "multi-line address cells are the point of this table". See [TableModel.oneLineRows].
     */
    fun wrapRows(reason: String) = apply {
        require(reason.isNotBlank()) { "wrapRows needs a one-line reason (UI policy §5)" }
        this.wrapRowsReason = reason.trim()
    }

    /**
     * Pins the pop-out column on or off for this model instead of inferring it from the rows (see
     * [TableModel.popoutColumn]). A row-poll endpoint passes the full table's setting (`true` when the
     * table has the column) so the polled `<tr>` always has the cell, empty if the row has no detail URL.
     */
    fun popoutColumn(present: Boolean) = apply { this.popoutColumn = present }

    /**
     * For a row-poll endpoint: pass the request's `popout` query parameter ([TableModel.POPOUT_PARAM],
     * which the lib adds to every `row.pollHref` it renders, issue #217). `"1"` or `"0"` pins the column
     * as [popoutColumn] does; null or anything else leaves it inferred. Call it on every poll endpoint's builder.
     */
    fun popoutColumnParam(value: String?) = apply {
        when (value) {
            "1" -> popoutColumn(true)
            "0" -> popoutColumn(false)
        }
    }

    /** The leading glyph for every row; see [TableModel.entityIcon]. */
    fun entityIcon(name: String) = apply { this.entityIcon = name }

    /**
     * Row click loads the row's [TableRow.panelHref] into [target] (a CSS selector, e.g.
     * `#details`) instead of expanding the row; see [TableModel.detailsPanelTarget].
     */
    fun detailsPanel(target: String) = apply {
        require(target.isNotBlank()) { "detailsPanel needs a target selector" }
        this.detailsPanelTarget = target
    }

    /**
     * Renders [rows] as a tree-table (issue #106; see [TableModel.tree]): give every [TableRow] a
     * [TableRow.depth] and send the rows in pre-order. Column sorting and paging switch off (their
     * links are dropped and the pager is hidden), because a page or sort boundary would cut a
     * subtree apart; search and filters still work, if the controller keeps the ancestors of every
     * match ([TreeRows.keepMatchesWithAncestors] does that).
     *
     * First-render expansion: a parent row opens when its depth is below [expandToDepth] (default 1:
     * roots open, so depth-1 rows show and deeper levels start collapsed; 0 collapses everything),
     * unless its own [TableRow.expanded] says otherwise. Every ancestor of an id in
     * [expandAncestorsOf] opens too, so a selected node starts in view (the node itself stays as
     * it is).
     *
     * Not combinable with [TableRow.pollHref] (a polled row would reset its open/closed state every
     * poll); [build] fails with a clear message if any row sets it.
     */
    fun tree(expandToDepth: Int = 1, expandAncestorsOf: Set<Any> = emptySet()) = apply {
        require(expandToDepth >= 0) { "tree(expandToDepth) must be >= 0" }
        this.tree = true
        this.treeExpandToDepth = expandToDepth
        this.treeExpandAncestorsOf = expandAncestorsOf
    }
    /** Forces the top item count on or off; null (the default) applies the rule in [TableModel.showTopCount] (issue #102). */
    fun topCount(show: Boolean?) = apply { this.showTopCount = show }

    /** Fixed width in rem for the actions column; see [TableModel.actionsColumnWidthRem]. */
    fun actionsColumnWidth(rem: Int) = apply { this.actionsColumnWidthRem = rem }

    /** Issue #8: sort and pager links swap the table in place via htmx instead of reloading the page. */
    fun inPlace() = apply { this.inPlace = true }

    /**
     * Opts this table into a leading bulk-select checkbox column, a header select-all-on-page
     * checkbox, and the bulk-action bar (issue #1282). Requires at least one [bulkAction] --
     * enforced in [build]. [paramName] is the request param the row checkboxes submit under.
     * [includeSelector] is an extra CSS selector the bulk bar's buttons add to their `hx-include`
     * for filter state [baseParams] doesn't already cover under the bulk endpoint's own param name
     * -- see [TableModel.bulkIncludeSelector].
     */
    fun selectable(paramName: String = "ids", includeSelector: String? = null) = apply {
        selectable = true
        selectionParamName = paramName
        bulkIncludeSelector = includeSelector
    }

    /**
     * Queues one bulk-action-bar button. [href] is baked at [build] time with the same
     * `baseParams`/sort/page/size the pager/sort links already carry, plus [extraParams] (literal
     * per-action values, e.g. `skipEverywhere=true` for a "Skip everywhere" variant) -- see
     * [TableModel.BulkAction] and this class's KDoc. [title] is an optional tooltip.
     */
    fun bulkAction(label: String, href: String, undoable: Boolean = false, extraParams: Map<String, Any?> = emptyMap(), title: String? = null) = apply {
        bulkActions = bulkActions + PendingBulkAction(label, href, undoable, extraParams, title)
    }

    /**
     * Resolves the column chooser's visible set (issue #1283, UI policy §5 "Also standard") from
     * the request's own `cols=a,b,c` param, already split by the caller -- P7's "URL state always
     * wins" means this is the *only* input [build] consults; a caller that wants a fresh load's
     * saved [com.oconeco.corpusminder.domain.user.ViewPrefs.columns] applied folds that into the
     * request first via [ViewPrefsDefaults.redirectIfFresh], the same way it already does for
     * `ViewPrefs.pageSize`/`ViewPrefs.sortBy`. Null (no `cols` param at all) falls back to every
     * column not marked [TableColumn.hiddenByDefault]; a non-null but empty list means "hide
     * every optional column" (also a legitimate choice, not an error). An unknown key is dropped
     * silently rather than rejected (the list order is the column order, issue #66; pinned columns always lead), matching `ViewPrefsService`'s "shape-valid but unknown"
     * posture.
     */
    fun visibleColumns(keys: List<String>?) = apply {
        val trimmed = keys?.map { it.trim() }?.filter { it.isNotEmpty() }
        // The chooser's Reset sends the sentinel instead of dropping `cols`, so the URL still carries a table
        // param (ViewPrefsDefaults.redirectIfFresh treats that as an existing view, not a fresh visit that
        // gets sent back onto the saved order). It means "default columns", same as no param at all.
        this.colsResetRequested = trimmed == listOf(COLS_DEFAULT)
        this.requestedVisibleColumns = if (colsResetRequested) null else trimmed
    }

    /**
     * Offers search-engine chips next to this table's search box (issue #1284, UI policy section
     * 5). [selectedKeys] is this request's current selection (from the `engines` query param,
     * defaulted/validated by the controller); [compareUrl], when given, turns on
     * [TableModel.compareHref] once 2+ engines are selected.
     *
     * [rankOnlySelection], when given, is the one engine-selection set (e.g. `{"semantic"}`) that
     * has its own rank-based default sort rather than this table's usual column default (issue
     * #1309). Without this, a chip click that lands on exactly that selection would otherwise
     * carry forward whatever `sort.field`/`sort.direction` was already active (self-review on PR
     * #1310: *every* chip href bakes in the request's current sort, per [buildHref] below, so the
     * destination request always sees that sort as an explicit, user-chosen `sort` param -- the
     * rank default could then only ever apply on a sort-param-less direct URL visit, never from
     * clicking the chip itself). When the toggled selection equals [rankOnlySelection], the chip's
     * own href uses ([rankSortField], "desc") instead of the current sort, so arriving at that
     * selection always starts fresh at its own default; leaving it again is unaffected (an
     * already-invalid-for-the-new-mode `sort` field already falls back to the controller's normal
     * default on its own, as every other out-of-range `sort` value does).
     */
    fun searchEngines(
        options: List<SearchEngineOption>,
        selectedKeys: Set<String>,
        paramName: String = "engines",
        compareUrl: String? = null,
        rankOnlySelection: Set<String>? = null,
        rankSortField: String = "match",
    ) = apply {
        this.searchEngineOptions = options
        this.selectedEngineKeys = selectedKeys
        this.engineParamName = paramName
        this.compareUrl = compareUrl
        this.rankOnlySelection = rankOnlySelection
        this.rankSortField = rankSortField
    }

    /**
     * Sub-table URL params carry a prefix (issue #1498, UI policy section 5 "Sub-tables"): this
     * table's page/size/sort/cols params become `<prefix>_page`, `<prefix>_size`,
     * `<prefix>_sort`, `<prefix>_cols` instead of the bare names every top-level list table uses
     * -- so several sub-tables on one detail page (and that page's own top-level table, if it has
     * one) never collide on the same pager/sort-header click. Call this before [build]; every
     * other builder method and [TableModel] field is unaffected. The controller must read/bind
     * these same prefixed names itself (e.g. `@Qualifier(prefix) Pageable`) -- this only changes
     * the hrefs this builder emits, never what Spring MVC binds on the way in.
     */
    fun paramPrefix(prefix: String) = apply {
        pageParamName = "${prefix}_page"
        sizeParamName = "${prefix}_size"
        sortParamName = "${prefix}_sort"
        colsParamName = "${prefix}_cols"
    }

    fun build(): TableModel {
        check(!expandable || detailRowFragment != null) {
            "TableModelBuilder.expandable() requires detailRowFragment(...) to be set -- there is nothing for the toggle to expand"
        }
        check(!lazyDetail || expandable) {
            "TableModelBuilder.lazyDetail() requires expandable() -- there is no detail row to load lazily"
        }
        check(!expandable || detailsPanelTarget == null) {
            "TableModelBuilder.expandable() and detailsPanel(...) both claim the row click -- pick one (UI policy §5)"
        }
        check(!tree || !expandable) {
            "TableModelBuilder.tree() and expandable() can't be combined: an open detail row would stay on screen under a collapsed parent (issue #106)"
        }
        check(!tree || rows.none { it.pollHref != null }) {
            "TableModelBuilder.tree() and TableRow.pollHref can't be combined: a polled row re-renders with its first-render open/closed state and loses the viewer's collapse or expand (issue #106)"
        }
        check(!tree || page.totalElements <= rows.size) {
            "TableModelBuilder.tree() needs the whole tree in one render, but page.totalElements=${page.totalElements} exceeds the ${rows.size} rows given: the tree would be silently cut off at the page size. Load every row (an unpaged query) and pass page(..., totalElements = rows.size) (issue #109)"
        }
        check(!selectable || bulkActions.isNotEmpty()) {
            "TableModelBuilder.selectable() requires at least one bulkAction(...) -- there is nothing for the bulk bar to do"
        }
        // Column chooser (issue #1283): resolved before every href below is built, so a sort/page/
        // bulk-action link carries the viewer's chosen `cols` forward too -- see buildHref().
        val knownColumnKeys = columns.map { it.key }.toSet()
        // A pinned column (issue #1307 round 2) is never offered in the chooser and never dropped
        // by a `cols=` param or saved ViewPrefs.columns, the same way the primary column can't be
        // hidden -- forced back into the visible set below regardless of requestedVisibleColumns.
        val pinnedKeys = columns.filter { it.pinned }.map { it.key }.toSet()
        val defaultVisibleKeys = columns.filterNot { it.hiddenByDefault }.map { it.key }
        // Column ordering (issue #66): a requested `cols=` list is honoured in the requested order
        // (distinct, unknown keys dropped); no `cols` falls back to declared order. Pinned columns
        // always lead, in declared order, ahead of the requested keys.
        val pinnedOrdered = columns.filter { it.pinned }.map { it.key }
        val requestedKeys = requestedVisibleColumns
            ?.filter { it in knownColumnKeys && it !in pinnedKeys }
            ?.distinct()
        val visibleKeys = pinnedOrdered + (requestedKeys ?: defaultVisibleKeys.filter { it !in pinnedKeys })
        val visibleKeySet = visibleKeys.toSet()
        // Reset (issue #342): the links keep `cols=_default` so redirectIfFresh still sees an explicit view and does not
        // put the saved columns back. The marker is only a link/hidden-input value, never a column key.
        resolvedColsParam = if (colsResetRequested) COLS_DEFAULT else requestedVisibleColumns?.let { visibleKeys.joinToString(",") }
        val columnsByKey = columns.associateBy { it.key }
        // Chooser lists visible columns in their current order, then hidden ones in declared order.
        val declaredIndex = columns.withIndex().associate { it.value.key to it.index }
        val columnChoices = (visibleKeys + columns.map { it.key }.filter { it !in visibleKeySet })
            .map { columnsByKey.getValue(it) }
            .filterNot { it.pinned }
            .map { ColumnChoice(it.key, it.chooserLabel ?: it.label, it.key in visibleKeySet, !it.hiddenByDefault, declaredIndex.getValue(it.key)) }

        val builtColumns = visibleKeys.map { columnsByKey.getValue(it) }.map { col ->
            if (!col.sortable || tree) col
            else {
                val nextDir = nextDirectionFor(col.key, col.firstSortDirection)
                col.copy(sortHref = hrefFor(col.key, nextDir), sortDirection = if (sort.field == col.key) sort.direction else null)
            }
        }
        val primarySortHref = if (tree) null else primarySortKey?.let { hrefFor(it, nextDirectionFor(it, primaryFirstSortDirection)) }
        val primarySortDirection = if (tree) null else primarySortKey?.let { if (sort.field == it) sort.direction else null }
        val builtPage = page.copy(
            prevHref = if (!tree && page.hasPrevious()) pageHrefFor(page.number - 1) else null,
            nextHref = if (!tree && page.hasNext()) pageHrefFor(page.number + 1) else null,
            pageHrefTemplate = if (!tree) buildHref(sort.field, sort.direction, 0, pageToken = TablePage.PAGE_TOKEN) else null,
            sizeHrefTemplate = if (!tree) buildHref(sort.field, sort.direction, 0, sizeToken = TablePage.SIZE_TOKEN) else null,
        )
        val builtTreeStates = if (tree) TreeRows.states(rows, treeExpandToDepth, treeExpandAncestorsOf) else emptyMap()
        val builtBulkActions = bulkActions.map { pending ->
            BulkAction(label = pending.label, href = actionHrefFor(pending.href, pending.extraParams), undoable = pending.undoable, title = pending.title)
        }
        val builtEngineChips = searchEngineOptions.takeIf { it.isNotEmpty() }?.map { option ->
            val isSelected = option.key in selectedEngineKeys
            val newSelected = if (isSelected) selectedEngineKeys - option.key else selectedEngineKeys + option.key
            val (hrefSortField, hrefSortDirection) = if (newSelected == rankOnlySelection) {
                rankSortField to "desc"
            } else {
                sort.field to sort.direction
            }
            SearchEngineChip(
                key = option.key,
                label = option.label,
                selected = isSelected,
                href = buildHref(hrefSortField, hrefSortDirection, 0, extraParams = mapOf(engineParamName to newSelected.toList())),
            )
        }
        val compareUrlNow = compareUrl
        val builtCompareHref = if (selectedEngineKeys.size >= 2 && compareUrlNow != null) {
            buildHref(sort.field, sort.direction, 0, path = compareUrlNow, extraParams = mapOf(engineParamName to selectedEngineKeys.toList()))
        } else null
        return TableModel(
            tableId = tableId,
            primaryColumnLabel = primaryColumnLabel,
            primarySortHref = primarySortHref,
            primarySortDirection = primarySortDirection,
            columns = builtColumns,
            rows = rows,
            sort = sort,
            page = builtPage,
            pageSizeOptions = pageSizeOptions,
            activeFilterCount = activeFilterCount,
            emptyMessage = emptyMessage,
            emptyMessageHtml = emptyMessageHtml,
            primaryColumnTitle = primaryColumnTitle,
            primaryColumnHelpHtml = primaryColumnHelpHtml,
            error = error,
            actionsColumnLabel = actionsColumnLabel,
            actionsFragment = actionsFragment,
            detailRowFragment = detailRowFragment,
            expandable = expandable,
            lazyDetail = lazyDetail,
            primaryColumnWidthPercent = primaryColumnWidthPercent,
            primaryColumnMinWidthRem = primaryColumnMinWidthRem,
            primaryFirstSortDirection = primaryFirstSortDirection,
            numberToggle = numberToggle,
            boundedHeightRem = boundedHeightRem,
            wrapRowsReason = wrapRowsReason,
            popoutColumn = popoutColumn,
            actionsColumnWidthRem = actionsColumnWidthRem,
            inPlace = inPlace,
            entityIcon = entityIcon,
            detailsPanelTarget = detailsPanelTarget,
            tree = tree,
            treeStates = builtTreeStates,
            treeNote = if (tree) TREE_NOTE else null,
            showTopCount = showTopCount,
            selectable = selectable,
            selectionParamName = selectionParamName,
            bulkIncludeSelector = bulkIncludeSelector,
            bulkActions = builtBulkActions,
            columnChoices = columnChoices,
            columnsParam = if (colsResetRequested) COLS_DEFAULT else visibleKeys.joinToString(","),
            columnsExplicit = requestedVisibleColumns != null || colsResetRequested,
            searchEngineChips = builtEngineChips,
            compareHref = builtCompareHref,
            selectedSearchEngineKeysCsv = if (searchEngineOptions.isNotEmpty()) selectedEngineKeys.joinToString(",") else null,
        )
    }

    /** Toggles when the table is already sorted by [key]; otherwise [firstDirection] (issue #507), default ascending. */
    private fun nextDirectionFor(key: String, firstDirection: String? = null): String =
        if (sort.field == key) (if (sort.isAsc()) "desc" else "asc") else (firstDirection ?: "asc")

    private fun hrefFor(sortField: String, direction: String): String =
        buildHref(sortField = sortField, direction = direction, pageNumber = 0)

    private fun pageHrefFor(pageNumber: Int): String =
        buildHref(sortField = sort.field, direction = sort.direction, pageNumber = pageNumber)

    /** A bulk action's href carries the same current filter/sort/page/size state as the pager/sort links, plus [extraParams] (issue #1282). */
    private fun actionHrefFor(actionUrl: String, extraParams: Map<String, Any?>): String =
        buildHref(sortField = sort.field, direction = sort.direction, pageNumber = page.number, path = actionUrl, extraParams = extraParams)

    /**
     * [extraParams] is merged over [baseParams] (`baseParams + extraParams`, so a key present in
     * both takes [extraParams]'s value, never both) using the same encoding rules -- the
     * search-engine chips rely on this to override a page's current engine selection with the
     * one a given chip link toggles to, while the pager/sort links (which pass no [extraParams])
     * still carry the current selection via [baseParams] unchanged.
     * [path] points the built href at a different path than this table's own [baseUrl] (a bulk
     * action's own endpoint, issue #1282; the compare view, issue #1284) while keeping every
     * other param identical.
     */
    private fun buildHref(
        sortField: String?,
        direction: String,
        pageNumber: Int,
        path: String = baseUrl,
        extraParams: Map<String, Any?> = emptyMap(),
        pageToken: String? = null,
        sizeToken: String? = null,
    ): String {
        val builder = UriComponentsBuilder.fromPath(path)
        (baseParams + extraParams).forEach { (key, value) ->
            when {
                value == null -> Unit
                value is Iterable<*> -> value.forEach { item ->
                    if (item != null && item != "") builder.queryParam(key, encodeQueryValue(item.toString()))
                }
                value != "" -> builder.queryParam(key, encodeQueryValue(value.toString()))
            }
        }
        if (sortField != null) builder.queryParam(sortParamName, encodeQueryValue("$sortField,$direction"))
        builder.queryParam(pageParamName, pageToken ?: pageNumber)
        builder.queryParam(sizeParamName, sizeToken ?: page.size)
        // Issue #1283: only when the viewer explicitly set `cols` -- an untouched table (every
        // column at its default visibility) keeps clean sort/page/bulk-action links, same as
        // every other "default means omitted" param here (e.g. ownerMode above).
        resolvedColsParam?.let { builder.queryParam(colsParamName, encodeQueryValue(it)) }
        // build(true) -- every value was already percent-encoded above by encodeQueryValue, so the
        // builder must not re-encode (that would turn our own '%'s into '%25's).
        return builder.build(true).toUriString()
    }

    companion object {
        /** Reserved `cols` value meaning "default columns, explicitly" (column chooser Reset, issue #66). Mirrored in column-chooser.js. */
        const val COLS_DEFAULT = "_default"

        /** Shown above a tree table (issue #106): why sorting and paging are off. */
        const val TREE_NOTE = "Sorting and paging are off in tree view, so a branch is never split across pages."

        /**
         * [UriUtils.encodeQueryParam] percent-encodes everything a query value needs (space, `&`,
         * non-ASCII) *except* `+`, which RFC 3986 allows unescaped in a query -- but a servlet
         * container decodes a query string using `application/x-www-form-urlencoded` rules, where an
         * unescaped `+` means a space. A literal `+` in a filter value (`c++`) would otherwise come
         * back from a sort/page click as `c  `. Escape it to `%2B` ourselves on top of the normal
         * encoding.
         */
        fun encodeQueryValue(value: String): String =
            UriUtils.encodeQueryParam(value, StandardCharsets.UTF_8).replace("+", "%2B")
    }
}

/**
 * The shared content-type glyph map (issue #179): one icon (an `oconeco/entity-icons` name) and one
 * `--type-*` theme token per type, so every app draws a webpage, PDF or email the same way. Keys are
 * matched case-insensitively with spaces, dashes and slashes folded to `_` (`GitHub issue` is
 * `github_issue`). An unknown key falls back to a neutral dot in `--type-other`, labelled with its raw
 * name, so a new type never renders blank. Adding a type: one line here, one `--type-*` token in every
 * theme of `themes.css` (the contrast test enforces both).
 */
object ContentTypeGlyphs {
    data class Glyph(val label: String, val icon: String, val colorToken: String)

    val MAP: Map<String, Glyph> = linkedMapOf(
        "webpage" to Glyph("Webpage", "globe", "type-webpage"),
        "article" to Glyph("Article", "file-text", "type-article"),
        "pdf" to Glyph("PDF", "file", "type-pdf"),
        "video" to Glyph("Video", "video", "type-video"),
        "email" to Glyph("Email", "mail", "type-email"),
        "github_issue" to Glyph("GitHub issue", "issue", "type-github"),
        "github_pr" to Glyph("GitHub pull request", "git-pull-request", "type-github"),
        "note" to Glyph("Note", "note", "type-note"),
        "document" to Glyph("Document", "document", "type-document"),
        "blog_post" to Glyph("Blog post", "blog", "type-blog"),
        "forum_post" to Glyph("Forum post", "forum-post", "type-forum"),
        "social_media" to Glyph("Social media", "social", "type-social"),
        "image" to Glyph("Image", "image", "type-image"),
        "data" to Glyph("Data", "database", "type-data"),
        "code" to Glyph("Code", "code", "type-code"),
        "other" to Glyph("Other", "dot", "type-other"),
    )

    /** Every `--type-*` token the map (and its fallback) uses; each theme must define all of them. */
    val TOKENS: Set<String> = MAP.values.map { it.colorToken }.toSet()

    fun normalize(key: String): String = key.trim().lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_')

    fun forKey(key: String?): Glyph {
        val raw = key.orEmpty().trim()
        return MAP[normalize(raw)] ?: Glyph(raw, "dot", "type-other")
    }
}

/**
 * Shared Owner glyph kinds (issue #305, UI-TBL-64): compact colour-coded icons distinguishing
 * human users, bots/API clients/system processes, and shared/unowned records. Each token is
 * defined in every theme of `themes.css` and contrast-checked at >= 4.5:1 by `ThemesCssContrastTest`.
 */
enum class OwnerKind(
    val key: String,
    val label: String,
    val icon: String,
    val colorToken: String,
    val defaultExplanation: String,
) {
    HUMAN("human", "Human", "user", "owner-human", "Owned by a human user."),
    BOT("bot", "Bot / API client", "bot", "owner-bot", "Owned by a system process or API client key."),
    SHARED("shared", "Shared", "member", "owner-shared", "Shared or unowned across users.");

    companion object {
        val TOKENS: Set<String> = entries.map { it.colorToken }.toSet()

        fun fromKey(raw: String?): OwnerKind? = when (raw.orEmpty().trim().lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_')) {
            "human", "user", "person" -> HUMAN
            "bot", "system", "api_client", "apiclient", "service", "key" -> BOT
            "shared", "unowned", "group", "team" -> SHARED
            else -> null
        }
    }
}
