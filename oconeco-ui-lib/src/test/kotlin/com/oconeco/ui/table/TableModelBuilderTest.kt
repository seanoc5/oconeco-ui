package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import org.springframework.web.util.UriComponentsBuilder

/** [TableModelBuilder] unit tests (issue #1092): sort/page param mapping and href building. */
class TableModelBuilderTest {

    private fun builder() = TableModelBuilder(tableId = "widgets", baseUrl = "/widgets")

    @Test
    fun `unsortable column gets no sort href`() {
        val table = builder().column("plain", "Plain").build()
        assertNull(table.columns.single().sortHref)
        assertNull(table.columns.single().sortDirection)
    }

    @Test
    fun `sortable column not currently sorted links to ascending with page reset to zero`() {
        val table = builder()
            .column("name", "Name", sortable = true)
            .sort("other", "desc")
            .page(3, 25, 100, 4, 25)
            .build()
        val col = table.columns.single()
        assertNull(col.sortDirection)
        assertTrue(col.sortHref!!.contains("sort=name,asc"))
        assertTrue(col.sortHref!!.contains("page=0"))
    }

    @Test
    fun `sortable column currently ascending flips to descending on next click`() {
        val table = builder()
            .column("name", "Name", sortable = true)
            .sort("name", "asc")
            .page(0, 25, 100, 4, 25)
            .build()
        val col = table.columns.single()
        assertEquals("asc", col.sortDirection)
        assertTrue(col.sortHref!!.contains("sort=name,desc"))
    }

    @Test
    fun `sortable column currently descending flips to ascending on next click`() {
        val table = builder()
            .column("name", "Name", sortable = true)
            .sort("name", "desc")
            .page(0, 25, 100, 4, 25)
            .build()
        val col = table.columns.single()
        assertEquals("desc", col.sortDirection)
        assertTrue(col.sortHref!!.contains("sort=name,asc"))
    }

    @Test
    fun `primary column sort href and direction follow the same rule as a regular column`() {
        val table = builder()
            .primaryColumn(label = "Label", sortKey = "label")
            .sort("label", "asc")
            .page(0, 25, 100, 4, 25)
            .build()
        assertEquals("asc", table.primarySortDirection)
        assertTrue(table.primarySortHref!!.contains("sort=label,desc"))
    }

    @Test
    fun `primary column without a sort key gets no sort href`() {
        val table = builder().primaryColumn(label = "Label").build()
        assertNull(table.primarySortHref)
        assertNull(table.primarySortDirection)
    }

    @Test
    fun `direction is lower-cased regardless of case passed in`() {
        val table = builder().sort("name", "DESC").build()
        assertEquals("desc", table.sort.direction)
        assertFalse(table.sort.isAsc())
    }

    @Test
    fun `baseParams are carried onto every built href and page href`() {
        val table = builder()
            .baseParams(mapOf("q" to "invoices", "status" to "ACTIVE"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        val sortHref = table.columns.single().sortHref!!
        assertTrue(sortHref.contains("q=invoices"))
        assertTrue(sortHref.contains("status=ACTIVE"))
    }

    @Test
    fun `null and empty baseParams values are omitted from the built href`() {
        val table = builder()
            .baseParams(mapOf("q" to null, "status" to "", "owner" to "me"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        val sortHref = table.columns.single().sortHref!!
        assertFalse(sortHref.contains("q="))
        assertFalse(sortHref.contains("status="))
        assertTrue(sortHref.contains("owner=me"))
    }

    @Test
    fun `an Iterable baseParams value is emitted as one repeated param per element, not a single toString`() {
        val table = builder()
            .baseParams(mapOf("types" to listOf("QUESTION", "TOPIC")))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        val sortHref = table.columns.single().sortHref!!
        assertTrue(sortHref.contains("types=QUESTION"))
        assertTrue(sortHref.contains("types=TOPIC"))
        assertFalse(sortHref.contains("["))
        assertFalse(sortHref.contains("%5B"))
    }

    @Test
    fun `an empty Iterable baseParams value is omitted from the built href`() {
        val table = builder()
            .baseParams(mapOf("types" to emptyList<String>(), "owner" to "me"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        val sortHref = table.columns.single().sortHref!!
        assertFalse(sortHref.contains("types="))
        assertTrue(sortHref.contains("owner=me"))
    }

    @Test
    fun `page carries its own size onto a sort href, not the page size options default`() {
        val table = builder()
            .column("name", "Name", sortable = true)
            .page(0, 100, 500, 5, 100)
            .build()
        assertTrue(table.columns.single().sortHref!!.contains("size=100"))
    }

    @Test
    fun `page without a previous page omits prevHref`() {
        val table = builder().page(0, 25, 100, 4, 25).build()
        assertNull(table.page.prevHref)
    }

    @Test
    fun `page with a previous page builds prevHref at pageNumber minus one`() {
        val table = builder().sort("name", "asc").page(2, 25, 100, 4, 25).build()
        val href = table.page.prevHref!!
        assertTrue(href.contains("page=1"))
        assertTrue(href.contains("sort=name,asc"))
    }

    @Test
    fun `page on the last page omits nextHref`() {
        val table = builder().page(3, 25, 100, 4, 25).build()
        assertNull(table.page.nextHref)
    }

    @Test
    fun `page before the last page builds nextHref at pageNumber plus one`() {
        val table = builder().page(0, 25, 100, 4, 25).build()
        assertTrue(table.page.nextHref!!.contains("page=1"))
    }

    /** Decodes [href]'s query string the way Spring's own request-param binding does, to check a round trip. */
    private fun decodedQueryParam(href: String, name: String): String? {
        val raw = UriComponentsBuilder.fromUriString(href).build(true).queryParams.getFirst(name) ?: return null
        return org.springframework.web.util.UriUtils.decode(raw, Charsets.UTF_8)
    }

    @Test
    fun `a literal plus in a baseParams value round-trips through a built href, not decoded as a space`() {
        val table = builder()
            .baseParams(mapOf("q" to "c++"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        assertEquals("c++", decodedQueryParam(table.columns.single().sortHref!!, "q"))
    }

    @Test
    fun `an ampersand in a baseParams value round-trips without splitting into another param`() {
        val table = builder()
            .baseParams(mapOf("q" to "a&b"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        assertEquals("a&b", decodedQueryParam(table.columns.single().sortHref!!, "q"))
    }

    @Test
    fun `a space in a baseParams value round-trips through a built href`() {
        val table = builder()
            .baseParams(mapOf("q" to "two words"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        assertEquals("two words", decodedQueryParam(table.columns.single().sortHref!!, "q"))
    }

    @Test
    fun `non-ASCII text in a baseParams value round-trips through a built href`() {
        val table = builder()
            .baseParams(mapOf("q" to "café über"))
            .column("name", "Name", sortable = true)
            .page(0, 25, 100, 4, 25)
            .build()
        assertEquals("café über", decodedQueryParam(table.columns.single().sortHref!!, "q"))
    }

    @Test
    fun `column without maxWidthRem gets none, column with it carries it through`() {
        val table = builder()
            .column("name", "Name")
            .column("description", "Description", maxWidthRem = 22)
            .build()
        assertNull(table.columns[0].maxWidthRem)
        assertEquals(22, table.columns[1].maxWidthRem)
    }

    @Test
    fun `page built from a Spring Page copies its number size and totals`() {
        val springPage = PageImpl(listOf("a", "b"), PageRequest.of(1, 2), 10)
        val table = builder().page(springPage).build()
        assertEquals(1, table.page.number)
        assertEquals(2, table.page.size)
        assertEquals(10L, table.page.totalElements)
        assertEquals(5, table.page.totalPages)
        assertEquals(2, table.page.numberOfElements)
    }

    @Test
    fun `columnCount is primary plus columns plus an actions column when present`() {
        val withoutActions = builder().column("a", "A").column("b", "B").build()
        assertEquals(3, withoutActions.columnCount)

        val withActions = builder()
            .column("a", "A")
            .actionsColumn("Actions", "fragments/x :: actions")
            .build()
        assertEquals(3, withActions.columnCount)
    }

    // expandable() / dataAttributes (issue #1133)

    @Test
    fun `expandable without a detailRowFragment refuses to build`() {
        val ex = org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException::class.java) {
            builder().column("a", "A").expandable().build()
        }
        assertTrue(ex.message!!.contains("detailRowFragment"))
    }

    @Test
    fun `expandable with a detailRowFragment builds and adds no column to columnCount`() {
        val expandableTable = builder()
            .column("a", "A")
            .expandable()
            .detailRowFragment("fragments/x :: detail")
            .build()
        assertTrue(expandableTable.expandable)
        assertEquals(2, expandableTable.columnCount) // primary + 1 column; the toggle is the leading glyph, not a column

        val plainTable = builder().column("a", "A").build()
        assertEquals(2, plainTable.columnCount)
    }

    // selectable() / bulkAction() (issue #1282)

    @Test
    fun `selectable without a bulkAction refuses to build`() {
        val ex = org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException::class.java) {
            builder().column("a", "A").selectable().build()
        }
        assertTrue(ex.message!!.contains("bulkAction"))
    }

    @Test
    fun `selectable defaults its param name to ids, a custom name overrides it`() {
        val default = builder().column("a", "A").selectable().bulkAction("Do it", "/widgets/bulk").build()
        assertEquals("ids", default.selectionParamName)

        val custom = builder().column("a", "A").selectable("widgetIds").bulkAction("Do it", "/widgets/bulk").build()
        assertEquals("widgetIds", custom.selectionParamName)
    }

    @Test
    fun `selectable with a bulkAction builds and adds a column to columnCount`() {
        val selectableTable = builder().column("a", "A").selectable().bulkAction("Do it", "/widgets/bulk").build()
        assertTrue(selectableTable.selectable)
        assertEquals(3, selectableTable.columnCount) // primary + 1 column + select checkbox

        val plainTable = builder().column("a", "A").build()
        assertEquals(2, plainTable.columnCount)
    }

    @Test
    fun `selectable adds one column to an expandable table's columnCount`() {
        val table = builder()
            .column("a", "A")
            .selectable().bulkAction("Do it", "/widgets/bulk")
            .expandable().detailRowFragment("fragments/x :: detail")
            .build()
        assertEquals(3, table.columnCount) // primary + 1 column + select checkbox
    }

    @Test
    fun `bulkAction href bakes in baseParams sort page and size, plus its own extraParams`() {
        val table = builder()
            .baseParams(mapOf("status" to "ACTIVE"))
            .column("name", "Name", sortable = true)
            .sort("name", "desc")
            .page(2, 25, 100, 4, 25)
            .selectable()
            .bulkAction("Archive", "/widgets/archive", extraParams = mapOf("reason" to "stale"))
            .build()
        val href = table.bulkActions.single().href
        assertEquals("ACTIVE", decodedQueryParam(href, "status"))
        assertEquals("name,desc", decodedQueryParam(href, "sort"))
        assertEquals("2", decodedQueryParam(href, "page"))
        assertEquals("25", decodedQueryParam(href, "size"))
        assertEquals("stale", decodedQueryParam(href, "reason"))
        assertTrue(href.startsWith("/widgets/archive?"), "href must point at the action's own path, not baseUrl")
    }

    @Test
    fun `bulkAction label undoable and title are carried through to the built model`() {
        val table = builder()
            .column("a", "A")
            .selectable()
            .bulkAction("Archive", "/widgets/archive", undoable = true, title = "Archive selected")
            .build()
        val action = table.bulkActions.single()
        assertEquals("Archive", action.label)
        assertTrue(action.undoable)
        assertEquals("Archive selected", action.title)
    }

    @Test
    fun `bulkAction with no title defaults to null`() {
        val table = builder().column("a", "A").selectable().bulkAction("Archive", "/widgets/archive").build()
        assertNull(table.bulkActions.single().title)
    }

    @Test
    fun `multiple bulkAction calls are each baked into their own BulkAction, in order`() {
        val table = builder()
            .column("a", "A")
            .selectable()
            .bulkAction("Archive", "/widgets/archive")
            .bulkAction("Delete", "/widgets/delete", undoable = true)
            .build()
        assertEquals(listOf("Archive", "Delete"), table.bulkActions.map { it.label })
        assertFalse(table.bulkActions[0].undoable)
        assertTrue(table.bulkActions[1].undoable)
    }

    @Test
    fun `a non-selectable row renders no checkbox in its dataAttributeSpec, selectable defaults to true`() {
        val defaultRow = TableRow(id = 1, primaryLabel = "Row", primaryHref = null)
        assertTrue(defaultRow.selectable)

        val nonSelectableRow = TableRow(id = 1, primaryLabel = "Row", primaryHref = null, selectable = false)
        assertFalse(nonSelectableRow.selectable)
    }

    @Test
    fun `an invalid dataAttributes key throws`() {
        val ex = org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException::class.java) {
            TableRow(id = 1, primaryLabel = "Row", primaryHref = null, dataAttributes = mapOf("Forum-Id" to "1"))
        }
        assertTrue(ex.message!!.contains("Forum-Id"))
    }

    @Test
    fun `a null-valued dataAttributes entry is dropped from the rendered spec, a non-null one is kept`() {
        val row = TableRow(
            id = 1,
            primaryLabel = "Row",
            primaryHref = null,
            dataAttributes = mapOf("forum-id" to null, "can-edit" to "true"),
        )
        assertFalse(row.dataAttributeSpec.contains("forum-id"))
        assertTrue(row.dataAttributeSpec.contains("data-can-edit="))
    }

    @Test
    fun `build defaults activeFilterCount to zero and emptyMessage to a generic string`() {
        val table = builder().build()
        assertEquals(0, table.activeFilterCount)
        assertEquals("No results.", table.emptyMessage)
    }

    @Test
    fun `activeFilterCount error emptyMessage and actions fragment are carried through to the built model`() {
        val table = builder()
            .activeFilterCount(2)
            .emptyMessage("No widgets match this filter.")
            .error("Search backend unavailable.")
            .actionsColumn("Actions", "fragments/x :: actions")
            .detailRowFragment("fragments/x :: detail")
            .build()
        assertEquals(2, table.activeFilterCount)
        assertEquals("No widgets match this filter.", table.emptyMessage)
        assertEquals("Search backend unavailable.", table.error)
        assertEquals("Actions", table.actionsColumnLabel)
        assertEquals("fragments/x :: actions", table.actionsFragment)
        assertEquals("fragments/x :: detail", table.detailRowFragment)
    }

    // Column chooser (issue #1283): visibleColumns() resolution order and unknown-key handling.

    @Test
    fun `with no cols param every column not marked hiddenByDefault is visible`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B", hiddenByDefault = true)
            .column("c", "C")
            .build()
        assertEquals(listOf("a", "c"), table.columns.map { it.key })
        assertEquals("a,c", table.columnsParam)
    }

    @Test
    fun `an explicit cols param overrides hiddenByDefault, showing only the requested keys`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B", hiddenByDefault = true)
            .column("c", "C")
            .visibleColumns(listOf("b"))
            .build()
        assertEquals(listOf("b"), table.columns.map { it.key })
        assertEquals("b", table.columnsParam)
    }

    @Test
    fun `an unknown key in the cols param is dropped silently, not rejected`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B")
            .visibleColumns(listOf("a", "bogus"))
            .build()
        assertEquals(listOf("a"), table.columns.map { it.key })
    }

    @Test
    fun `the Reset sentinel means default columns, not a literal column key`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B", hiddenByDefault = true)
            .visibleColumns(listOf(TableModelBuilder.COLS_DEFAULT))
            .build()
        assertEquals(listOf("a"), table.columns.map { it.key })
    }

    private fun resetTable(cols: List<String>?) = builder()
        .column("a", "A", sortable = true)
        .column("b", "B", hiddenByDefault = true)
        .page(0, 25, 100, 4, 25)
        .selectable()
        .bulkAction("Archive", "/widgets/archive")
        .visibleColumns(cols)
        .build()

    @Test
    fun `after Reset every link carries the default-columns marker, so a saved order is not re-applied (issue 342)`() {
        val table = resetTable(listOf(TableModelBuilder.COLS_DEFAULT))
        assertEquals(listOf("a"), table.columns.map { it.key }, "visible columns stay the defaults")
        val links = listOf(
            table.columns.first().sortHref!!, table.page.nextHref!!, table.page.pageHrefTemplate!!,
            table.page.sizeHrefTemplate!!, table.bulkActions.single().href,
        )
        links.forEach { assertTrue(it.contains("cols=_default"), "missing marker in $it") }
        // The marker rides the hidden input as an explicit choice, never as a column key.
        assertEquals("_default", table.columnsParam)
        assertTrue(table.columnsExplicit)
        assertTrue(table.columnChoices.none { it.key == "_default" })
    }

    @Test
    fun `without any cols request the links stay clean (issue 342)`() {
        val table = resetTable(null)
        listOf(table.columns.first().sortHref!!, table.page.nextHref!!, table.page.pageHrefTemplate!!, table.bulkActions.single().href)
            .forEach { assertFalse(it.contains("cols="), it) }
        assertFalse(table.columnsExplicit)
    }

    @Test
    fun `a pager link built after Reset is not given the saved columns by the fresh-load redirect (issue 342)`() {
        val table = resetTable(listOf(TableModelBuilder.COLS_DEFAULT))
        val query = table.page.nextHref!!.substringAfter("?")
        val request = org.springframework.mock.web.MockHttpServletRequest("GET", "/widgets").apply {
            queryString = query
            org.springframework.web.util.UriComponentsBuilder.fromUriString("/widgets?$query").build().queryParams
                .forEach { (k, v) -> setParameter(k, *v.toTypedArray()) }
        }
        val saved = object : com.oconeco.ui.viewprefs.SavedViewPrefs {
            override val pageSize: Int? = null
            override val sortBy: String? = null
            override val sortDir: String? = null
            override val filterPanelOpen: Boolean? = null
            override val columns: List<String>? = listOf("b", "a")
            override val searchEngines: List<String>? = null
        }
        val redirect = com.oconeco.ui.viewprefs.ViewPrefsDefaults.redirectIfFresh(
            request = request, prefs = { saved }, viewKey = "widgets", baseUrl = "/widgets",
            tableParams = setOf("page", "size", "sort", "cols"), allowedSortFields = setOf("a"),
            pageSizeOptions = setOf(25), allowedColumnKeys = setOf("a", "b"),
        )
        assertNull(redirect, "the Reset must survive the next click")
    }

    @Test
    fun `an empty cols list hides every optional column, the primary stays unaffected`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B")
            .visibleColumns(emptyList())
            .build()
        assertTrue(table.columns.isEmpty())
        assertEquals("", table.columnsParam)
    }

    @Test
    fun `a pinned column is never offered in columnChoices (issue #1307 round 2)`() {
        val table = builder()
            .column("select", "", pinned = true)
            .column("a", "A")
            .build()
        assertEquals(listOf(ColumnChoice("a", "A", true, true, 1)), table.columnChoices)
    }

    @Test
    fun `a pinned column survives an explicit cols= that omits it`() {
        val table = builder()
            .column("select", "", pinned = true)
            .column("a", "A")
            .column("b", "B")
            .visibleColumns(listOf("a"))
            .build()
        assertEquals(listOf("select", "a"), table.columns.map { it.key })
        assertEquals("select,a", table.columnsParam)
    }

    @Test
    fun `a pinned column survives an explicit cols= that omits it even when it's an empty list`() {
        val table = builder()
            .column("select", "", pinned = true)
            .column("a", "A")
            .visibleColumns(emptyList())
            .build()
        assertEquals(listOf("select"), table.columns.map { it.key })
    }

    @Test
    fun `a pinned column stays visible with no cols param at all, same as a non-hidden column`() {
        val table = builder()
            .column("select", "", pinned = true, hiddenByDefault = false)
            .build()
        assertEquals(listOf("select"), table.columns.map { it.key })
    }

    @Test
    fun `columnChoices lists every declared column in order with its resolved visibility`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B", hiddenByDefault = true)
            .build()
        assertEquals(
            listOf(ColumnChoice("a", "A", true, true, 0), ColumnChoice("b", "B", false, false, 1)),
            table.columnChoices
        )
    }

    @Test
    fun `columnChoices falls back to label when chooserLabel is not set, uses chooserLabel when it is (issue #1303)`() {
        val table = builder()
            .column("a", "A")
            .column("textIcon", "", chooserLabel = "Description & notes")
            .build()
        assertEquals(
            listOf(ColumnChoice("a", "A", true, true, 0), ColumnChoice("textIcon", "Description & notes", true, true, 1)),
            table.columnChoices
        )
    }

    // Column ordering (issue #66): the requested cols= order is honoured.

    @Test
    fun `requested cols order is respected for header columns and columnsParam`() {
        val table = builder()
            .column("a", "A").column("b", "B").column("c", "C")
            .visibleColumns(listOf("c", "a", "b"))
            .build()
        assertEquals(listOf("c", "a", "b"), table.columns.map { it.key })
        assertEquals("c,a,b", table.columnsParam)
    }

    @Test
    fun `pinned column stays first even when cols lists it last`() {
        val table = builder()
            .column("select", "", pinned = true)
            .column("a", "A").column("b", "B")
            .visibleColumns(listOf("b", "select", "a"))
            .build()
        assertEquals(listOf("select", "b", "a"), table.columns.map { it.key })
        assertEquals("select,b,a", table.columnsParam)
    }

    @Test
    fun `unknown and duplicate keys in an ordered cols list are dropped`() {
        val table = builder()
            .column("a", "A").column("b", "B")
            .visibleColumns(listOf("b", "nope", "a", "b"))
            .build()
        assertEquals(listOf("b", "a"), table.columns.map { it.key })
    }

    @Test
    fun `no cols param keeps declared order`() {
        val table = builder()
            .column("a", "A").column("b", "B", hiddenByDefault = true).column("c", "C")
            .build()
        assertEquals(listOf("a", "c"), table.columns.map { it.key })
        assertEquals("a,c", table.columnsParam)
    }

    @Test
    fun `columnChoices list visible columns in current order then hidden ones in declared order`() {
        val table = builder()
            .column("a", "A").column("b", "B").column("c", "C").column("d", "D")
            .visibleColumns(listOf("d", "b"))
            .build()
        assertEquals(
            listOf(ColumnChoice("d", "D", true, true, 3), ColumnChoice("b", "B", true, true, 1), ColumnChoice("a", "A", false, true, 0), ColumnChoice("c", "C", false, true, 2)),
            table.columnChoices
        )
    }

    @Test
    fun `requested order carries through a prefixed table's cols param and sort hrefs`() {
        val table = builder()
            .paramPrefix("m")
            .column("a", "A", sortable = true).column("b", "B", sortable = true)
            .visibleColumns(listOf("b", "a"))
            .build()
        assertEquals(listOf("b", "a"), table.columns.map { it.key })
        assertEquals("b,a", decodedQueryParam(table.columns.first().sortHref!!, "m_cols"))
    }

    @Test
    fun `hidden columns are excluded from columnCount`() {
        val table = builder()
            .column("a", "A")
            .column("b", "B")
            .visibleColumns(listOf("a"))
            .build()
        assertEquals(2, table.columnCount) // primary + "a" only
    }

    @Test
    fun `a sort href carries the explicitly-requested cols selection forward`() {
        val table = builder()
            .column("a", "A", sortable = true)
            .column("b", "B")
            .visibleColumns(listOf("a"))
            .build()
        assertEquals("a", decodedQueryParam(table.columns.single().sortHref!!, "cols"))
    }

    @Test
    fun `columnsExplicit is false with no cols param, true once one is explicitly requested`() {
        val defaultTable = builder().column("a", "A").build()
        assertFalse(defaultTable.columnsExplicit)

        val explicitTable = builder().column("a", "A").visibleColumns(listOf("a")).build()
        assertTrue(explicitTable.columnsExplicit)

        val explicitEmptyTable = builder().column("a", "A").visibleColumns(emptyList()).build()
        assertTrue(explicitEmptyTable.columnsExplicit)
    }

    @Test
    fun `a sort href omits cols entirely when nothing was explicitly requested`() {
        val table = builder()
            .column("a", "A", sortable = true)
            .build()
        assertNull(decodedQueryParam(table.columns.single().sortHref!!, "cols"))
    }

    // Labeled.displayLabel fallback chain: label -> name -> title -> url -> "Untitled #id".

    private class FullyLabeled(override val id: Any?) : Labeled {
        override val label = "a-label"
        override val name = "a-name"
        override val title = "a-title"
        override val url = "a-url"
    }

    private class NameOnly(override val id: Any?, override val name: String?) : Labeled

    private class TitleOnly(override val id: Any?, override val title: String?) : Labeled

    private class UrlOnly(override val id: Any?, override val url: String?) : Labeled

    private class NoFields(override val id: Any?) : Labeled

    @Test
    fun `displayLabel prefers label over every other field`() {
        assertEquals("a-label", FullyLabeled(1).displayLabel)
    }

    @Test
    fun `displayLabel falls back to name when label is null`() {
        assertEquals("a-name", NameOnly(1, "a-name").displayLabel)
    }

    @Test
    fun `displayLabel falls back to title when label and name are null`() {
        assertEquals("a-title", TitleOnly(1, "a-title").displayLabel)
    }

    @Test
    fun `displayLabel falls back to url when label name and title are null`() {
        assertEquals("a-url", UrlOnly(1, "a-url").displayLabel)
    }

    @Test
    fun `displayLabel falls back to Untitled with id when nothing is set`() {
        assertEquals("Untitled #42", NoFields(42).displayLabel)
    }

    @Test
    fun `displayLabel falls back to Untitled with a literal question mark when id is also null`() {
        assertEquals("Untitled #?", NoFields(null).displayLabel)
    }

    @Test
    fun `displayLabel treats a blank label the same as a null one`() {
        assertEquals("a-name", LabelOnlyThenName(1, "   ", "a-name").displayLabel)
    }

    private class LabelOnlyThenName(override val id: Any?, override val label: String?, override val name: String?) : Labeled

    // Search-engine chips and compare link (issue #1284)

    @Test
    fun `no searchEngines call leaves chips and compareHref null`() {
        val table = builder().column("a", "A").build()
        assertNull(table.searchEngineChips)
        assertNull(table.compareHref)
    }

    @Test
    fun `each engine option becomes a chip reflecting its own selected state`() {
        val table = builder()
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr"),
            )
            .build()
        val chips = table.searchEngineChips!!
        assertEquals(2, chips.size)
        assertTrue(chips[0].selected)
        assertFalse(chips[1].selected)
    }

    @Test
    fun `clicking a selected chip's href drops it from the engines param, resetting to page 0`() {
        val table = builder()
            .baseParams(mapOf("q" to "climate"))
            .page(2, 25, 100, 4, 25)
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr", "pgvector"),
            )
            .build()
        val solrChip = table.searchEngineChips!!.first { it.key == "solr" }
        assertTrue(solrChip.href.contains("engines=pgvector"))
        assertFalse(solrChip.href.contains("engines=solr"))
        assertTrue(solrChip.href.contains("page=0"))
        assertTrue(solrChip.href.contains("q=climate"))
    }

    @Test
    fun `clicking an unselected chip's href adds it to the engines param`() {
        val table = builder()
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr"),
            )
            .build()
        val semanticChip = table.searchEngineChips!!.first { it.key == "pgvector" }
        assertTrue(semanticChip.href.contains("engines=solr"))
        assertTrue(semanticChip.href.contains("engines=pgvector"))
    }

    @Test
    fun `compareHref is null with fewer than two engines selected even when a compareUrl is configured`() {
        val table = builder()
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr"),
                compareUrl = "/content/compare",
            )
            .build()
        assertNull(table.compareHref)
    }

    @Test
    fun `compareHref is null with two engines selected but no compareUrl configured`() {
        val table = builder()
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr", "pgvector"),
            )
            .build()
        assertNull(table.compareHref)
    }

    @Test
    fun `a sort or page href keeps the current engine selection when the controller puts engines in baseParams`() {
        // Mirrors ContentController/AdminUiKitController: they bake the current selection into
        // baseParams themselves, since buildHref's own callers for sort/page links never pass
        // extraParams (self-review finding, issue #1284 -- without this, following a sort or page
        // link silently dropped back to the "keyword" default).
        val table = builder()
            .column("name", "Name", sortable = true)
            .baseParams(mapOf("q" to "climate", "engines" to listOf("pgvector")))
            .page(0, 25, 100, 4, 25)
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("pgvector"),
            )
            .build()
        assertTrue(table.columns.single().sortHref!!.contains("engines=pgvector"))
        assertTrue(table.page.nextHref!!.contains("engines=pgvector"))
    }

    @Test
    fun `a search-engine chip's href still overrides the baseParams engine selection with its own toggled set`() {
        // The chip link must win over whatever the controller baked into baseParams, or toggling
        // a chip would have no effect once baseParams also carries "engines".
        val table = builder()
            .baseParams(mapOf("engines" to listOf("pgvector")))
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("pgvector"),
            )
            .build()
        val solrChip = table.searchEngineChips!!.first { it.key == "solr" }
        assertTrue(solrChip.href.contains("engines=solr"))
        assertTrue(solrChip.href.contains("engines=pgvector"))
    }

    @Test
    fun `a chip landing on rankOnlySelection uses the rank sort instead of carrying forward the current sort`() {
        // Issue #1309 self-review: every chip href bakes in the current sort by default, so
        // without rankOnlySelection, toggling "solr" off from {solr, pgvector} to land on
        // {pgvector} alone would carry forward "title,asc" and defeat the rank default entirely.
        val table = builder()
            .sort("title", "asc")
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr", "pgvector"),
                rankOnlySelection = setOf("pgvector"),
                rankSortField = "match",
            )
            .build()
        val solrChip = table.searchEngineChips!!.first { it.key == "solr" }
        assertTrue(solrChip.href.contains("sort=match,desc"))
        assertFalse(solrChip.href.contains("title"))
    }

    @Test
    fun `a chip landing on a selection other than rankOnlySelection keeps carrying forward the current sort`() {
        val table = builder()
            .sort("title", "asc")
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("pgvector"),
                rankOnlySelection = setOf("pgvector"),
                rankSortField = "match",
            )
            .build()
        // Toggling "solr" on from {pgvector} lands on {solr, pgvector}, not rankOnlySelection --
        // the user's own explicit "title,asc" sort must survive unchanged.
        val solrChip = table.searchEngineChips!!.first { it.key == "solr" }
        assertTrue(solrChip.href.contains("sort=title,asc"))
    }

    @Test
    fun `compareHref points at the configured compareUrl with every selected engine and the table's other params, not the table's own baseUrl`() {
        val table = builder()
            .baseParams(mapOf("q" to "climate"))
            .searchEngines(
                options = listOf(SearchEngineOption("solr", "Keyword"), SearchEngineOption("pgvector", "Semantic")),
                selectedKeys = setOf("solr", "pgvector"),
                compareUrl = "/content/compare",
            )
            .build()
        val href = table.compareHref!!
        assertTrue(href.startsWith("/content/compare"))
        assertTrue(href.contains("engines=solr"))
        assertTrue(href.contains("engines=pgvector"))
        assertTrue(href.contains("q=climate"))
    }

    @Test
    fun `one-line rows is the default and wrapRows turns it off with its reason`() {
        val plain = builder().column("c", "C", widthRem = 7).actionsColumnWidth(6).build()
        assertTrue(plain.oneLineRows)
        assertNull(plain.wrapRowsReason)
        assertEquals(6, plain.actionsColumnWidthRem)
        assertEquals(7, plain.columns.single().widthRem)

        val wrapped = builder().wrapRows("  addresses span lines ").build()
        assertFalse(wrapped.oneLineRows)
        assertEquals("addresses span lines", wrapped.wrapRowsReason)
    }

    @Test
    fun `wrapRows needs a non-blank reason`() {
        org.junit.jupiter.api.assertThrows<IllegalArgumentException> { builder().wrapRows("") }
        org.junit.jupiter.api.assertThrows<IllegalArgumentException> { builder().wrapRows("   ") }
    }

    @Test
    fun `expandMode follows the row click owner - kit, panel, inline, or none`() {
        fun b() = TableModelBuilder("t", "/t").primaryColumn("Title")
        assertEquals("inline", b().build().expandMode)
        assertEquals("kit", b().detailRowFragment("f :: d").expandable().build().expandMode)
        val panel = b().detailsPanel("#details").build()
        assertEquals("panel", panel.expandMode)
        assertEquals(null, b().wrapRows("multi-line on purpose").build().expandMode)
        // a detail row without expandable() is a page's own bespoke expander: the lib stays out
        assertEquals(null, b().detailRowFragment("f :: d").build().expandMode)
        assertEquals("kit", b().wrapRows("multi-line on purpose").detailRowFragment("f :: d").expandable().build().expandMode)
        // tree (issue #501): with details a click opens them (kit); without, a click does nothing (none)
        assertEquals("kit", b().detailRowFragment("f :: d").expandable().tree().build().expandMode)
        assertEquals("none", b().tree().build().expandMode)
        assertEquals("panel", b().detailsPanel("#details").tree().build().expandMode)
        assertEquals(null, b().detailRowFragment("f :: d").tree().build().expandMode)
    }

    @Test
    fun `expandable and detailsPanel can't both own the row click`() {
        assertThrows<IllegalStateException> {
            TableModelBuilder("t", "/t").detailRowFragment("f :: d").expandable().detailsPanel("#details").build()
        }
        assertThrows<IllegalArgumentException> { TableModelBuilder("t", "/t").detailsPanel(" ") }
    }

    @Test
    fun `entityIcon sets the table's leading glyph`() {
        assertEquals("topic", TableModelBuilder("t", "/t").entityIcon("topic").build().entityIcon)
        assertEquals(null, TableModelBuilder("t", "/t").build().entityIcon)
    }
}
