package com.oconeco.ui.table

import org.springframework.web.util.UriComponentsBuilder

/** One mini-table column header (issue #1201). [sortHref]/[sortDirection] mirror [TableColumn]'s pair, built by [MiniTableModelBuilder]. */
data class MiniColumn(
    val key: String,
    val label: String,
    val align: ColumnAlign = ColumnAlign.LEFT,
    val sortable: Boolean = false,
    val sortHref: String? = null,
    val sortDirection: String? = null,
)

/**
 * One small icon-button row action (open/remove/...), rendered by `ui/mini-table.html` as a
 * `<button>`/`<form>` with no visible text -- [ariaLabel] carries the accessible name, per the
 * issue's "icon buttons with aria-labels, no 'Remove' words" requirement. Exactly one of [href]
 * (a GET navigation, e.g. "open") or ([method] + [url]) (a state-changing form submit, e.g.
 * "remove") is set.
 */
data class MiniRowAction(
    val icon: String,
    val ariaLabel: String,
    val href: String? = null,
    val method: String? = null,
    val url: String? = null,
)

/** A mini-table's plain row -- never a JPA entity, same rule as [TableRow]. */
data class MiniRow(
    val id: Any,
    val primaryLabel: String,
    val primaryHref: String? = null,
    val primaryHoverCardMeta: HoverCardMeta? = null,
    val cells: Map<String, Cell> = emptyMap(),
    val actions: List<MiniRowAction> = emptyList(),
    /**
     * Topics rail only (issue #1201, "clicking a topic filters Discussion and switches tabs"):
     * when set, the primary link also fires this HTMX GET (swapping [primaryHxTarget]) on plain
     * click, alongside its ordinary navigation to [primaryHref] -- a modified click (ctrl/cmd/
     * middle) still opens the topic's own page via [primaryHref] since only htmx's own listener
     * is suppressed for those, never the browser's native anchor behaviour. [primarySwitchTab]
     * names the tab id a `data-switch-tab` click delegate in forum-detail.js switches to.
     */
    val primaryHxGet: String? = null,
    val primaryHxTarget: String? = null,
    val primarySwitchTab: String? = null,
)

/**
 * One not-yet-linked add candidate (issue #1707): [label] is whatever the caller wants shown on
 * the add row (e.g. "username (Full Name)" for a user picker) -- the model carries no opinion on
 * format, only [id] (posted as [MiniTableModel.addFieldName]) and [label].
 */
data class MiniAddCandidate(val id: Long, val label: String)

/**
 * Everything `ui/mini-table :: mini-table(table)` needs (issue #1201): the shared compact table
 * used by the forum-detail rail (Topics/Questions/Attached corpora) and the Members card. Search
 * doubles as "add" -- [addLabel] non-null and a current [query] shows one "+ &lt;addLabel&gt;
 * '&lt;candidate.label&gt;'" row per [addCandidates] entry, each wired to [addFormUrl] (issue
 * #1707: was a single candidate, now a capped list -- the controller decides the cap/ordering,
 * this model just renders whatever it's given); see [MiniTableModelBuilder] for how a controller
 * builds one.
 */
data class MiniTableModel(
    val tableId: String,
    /** This mini-table's own GET endpoint (search/sort/page all target it) -- the search box's form action. */
    val baseUrl: String,
    /** Key into `oconeco/entity-icons.html` (e.g. "topic", "member"). */
    val entityIcon: String,
    val heading: String,
    val columns: List<MiniColumn>,
    val rows: List<MiniRow>,
    val page: TablePage,
    val query: String? = null,
    /** Current "field,dir" sort, re-sent as a hidden input by the search form so a search doesn't reset sort. Null when unsorted. */
    val currentSort: String? = null,
    val searchPlaceholder: String = "Search…",
    val canManage: Boolean = false,
    val addLabel: String? = null,
    val addFormUrl: String? = null,
    val addFieldName: String = "id",
    /** Not-yet-linked candidates matching [query] (issue #1707), most-relevant/alphabetical order as the controller built them. Empty with [addLabel] set and a non-blank [query] means nothing matched, offered a [createHref] instead if one exists. */
    val addCandidates: List<MiniAddCandidate> = emptyList(),
    val createLabel: String? = null,
    val createHref: String? = null,
    val emptyMessage: String = "Nothing here yet.",
    /** Deprecated since oconeco-ui#34: the panel body is now the one scroller (`max-h-[80vh]`, drag-resizable), so this no longer caps anything. Kept so existing callers compile. */
    val heightPx: Int = 280,
    /** A persistent note (issue #1201) shown regardless of whether [rows] is empty -- e.g. attached-but-not-visible-to-this-viewer corpora, which [emptyMessage] alone would hide once at least one row IS visible. Null renders nothing. */
    val hiddenNote: String? = null,
) {
    /** Whether to reserve a trailing actions column -- true when any row actually carries row actions (the controller only populates [MiniRow.actions] for an authorized viewer). */
    val hasRowActions: Boolean get() = rows.any { it.actions.isNotEmpty() }

    /**
     * The primary (first, unlabelled) column's width, as a percent -- every other column is a
     * fixed 13% and the actions column (when present) a fixed 16% (issue #1201 self-review: a
     * table with fewer columns, e.g. Members with its "Act." column hidden from a non-manager
     * viewer, must not leave a blank gap at a hardcoded 58%). Derived, not stored, so a caller
     * never has to compute it by hand when it omits a column.
     */
    val primaryColumnWidthPercent: Int get() = 100 - columns.size * 13 - (if (hasRowActions) 16 else 0)
}

/**
 * Builder for [MiniTableModel]. [baseUrl] is the GET endpoint that re-renders this mini-table
 * (search/sort/page, issue #1201) -- always this fragment's own `th:replace` target id, since
 * every interaction here is a full fragment outerHTML swap, same convention as the rest of this
 * page's sections.
 */
class MiniTableModelBuilder(private val tableId: String, private val baseUrl: String) {
    private val columns = mutableListOf<MiniColumn>()
    private var rows: List<MiniRow> = emptyList()
    private var page = TablePage(0, DEFAULT_PAGE_SIZE, 0, 0, 0)
    private var sortField: String? = null
    private var sortDirection: String = "asc"
    private var query: String? = null
    private var entityIcon: String = "forum"
    private var heading: String = tableId
    private var canManage = false
    private var addLabel: String? = null
    private var addFormUrl: String? = null
    private var addFieldName: String = "id"
    private var addCandidates: List<MiniAddCandidate> = emptyList()
    private var createLabel: String? = null
    private var createHref: String? = null
    private var emptyMessage = "Nothing here yet."
    private var heightPx = 280
    private var searchPlaceholder = "Search…"
    private var hiddenNote: String? = null

    companion object {
        const val DEFAULT_PAGE_SIZE = PageSizePolicy.RAIL_DEFAULT
    }

    fun entityIcon(icon: String) = apply { this.entityIcon = icon }
    fun heading(label: String) = apply { this.heading = label }
    fun column(key: String, label: String, align: ColumnAlign = ColumnAlign.LEFT, sortable: Boolean = false) =
        apply { columns.add(MiniColumn(key, label, align, sortable = sortable)) }
    fun rows(rows: List<MiniRow>) = apply { this.rows = rows }
    fun page(number: Int, size: Int, totalElements: Long, totalPages: Int, numberOfElements: Int) =
        apply { this.page = TablePage(number, size, totalElements, totalPages, numberOfElements) }
    fun sort(field: String?, direction: String) = apply { this.sortField = field; this.sortDirection = direction.lowercase() }
    fun query(q: String?) = apply { this.query = q?.takeIf { it.isNotBlank() } }
    fun canManage(canManage: Boolean) = apply { this.canManage = canManage }
    /** [label] is what the add row says ("Link topic", "Invite", "Attach"); [formUrl] is POSTed [fieldName]=candidateId. */
    fun add(label: String, formUrl: String, fieldName: String = "id") = apply {
        this.addLabel = label; this.addFormUrl = formUrl; this.addFieldName = fieldName
    }
    /** Single-candidate convenience (Topics/Questions/Attached-corpora, issue #1201): a null [id] clears any previous candidate. */
    fun addCandidate(id: Long?, label: String?) = apply {
        this.addCandidates = if (id != null && label != null) listOf(MiniAddCandidate(id, label)) else emptyList()
    }
    /** Multi-candidate add (issue #1707): the controller caps/orders [candidates] -- this just renders them as given. */
    fun addCandidates(candidates: List<MiniAddCandidate>) = apply { this.addCandidates = candidates }
    /** Fallback link ("+ Create new topic") when [query] matches no linkable candidate at all. */
    fun create(label: String, href: String) = apply { this.createLabel = label; this.createHref = href }
    fun emptyMessage(message: String) = apply { this.emptyMessage = message }
    fun heightPx(px: Int) = apply { this.heightPx = px }
    fun searchPlaceholder(placeholder: String) = apply { this.searchPlaceholder = placeholder }
    fun hiddenNote(note: String?) = apply { this.hiddenNote = note }

    fun build(): MiniTableModel {
        val builtColumns = columns.map { col ->
            if (!col.sortable) col
            else {
                val nextDir = if (sortField == col.key && sortDirection == "asc") "desc" else "asc"
                col.copy(
                    sortHref = hrefFor(sort = col.key, direction = nextDir, pageNumber = 0),
                    sortDirection = if (sortField == col.key) sortDirection else null,
                )
            }
        }
        val builtPage = page.copy(
            prevHref = if (page.hasPrevious()) hrefFor(sortField, sortDirection, page.number - 1) else null,
            nextHref = if (page.hasNext()) hrefFor(sortField, sortDirection, page.number + 1) else null,
        )
        return MiniTableModel(
            tableId = tableId,
            baseUrl = baseUrl,
            entityIcon = entityIcon,
            heading = heading,
            columns = builtColumns,
            rows = rows,
            page = builtPage,
            query = query,
            currentSort = sortField?.let { "$it,$sortDirection" },
            searchPlaceholder = searchPlaceholder,
            canManage = canManage,
            addLabel = addLabel,
            addFormUrl = addFormUrl,
            addFieldName = addFieldName,
            addCandidates = addCandidates,
            createLabel = createLabel,
            createHref = createHref,
            emptyMessage = emptyMessage,
            heightPx = heightPx,
            hiddenNote = hiddenNote,
        )
    }

    private fun hrefFor(sort: String?, direction: String, pageNumber: Int, q: String? = query): String {
        val builder = UriComponentsBuilder.fromPath(baseUrl)
        if (!q.isNullOrBlank()) builder.queryParam("q", TableModelBuilder.encodeQueryValue(q))
        if (sort != null) builder.queryParam("sort", TableModelBuilder.encodeQueryValue("$sort,$direction"))
        builder.queryParam("page", pageNumber)
        return builder.build(true).toUriString()
    }
}
