package com.oconeco.ui.table

/**
 * Tree-table helpers (issue #106), working on rows in pre-order with [TableRow.depth]: the shape
 * [TableModelBuilder.tree] expects.
 */
object TreeRows {

    /**
     * The id of each row's parent, by row index (null for a root), derived from depth and order:
     * a row's parent is the nearest earlier row one level up. Fails fast on a depth that jumps
     * down a level without the row above it (the first row must be depth 0; each row may be at
     * most one deeper than the one before) and on a [TableRow.parentId] that disagrees.
     */
    internal fun parentIndexes(rows: List<TableRow>): IntArray {
        val parents = IntArray(rows.size) { -1 }
        val lastAtDepth = ArrayList<Int>() // index of the latest row seen at each depth
        rows.forEachIndexed { i, row ->
            require(row.depth <= lastAtDepth.size) {
                "Tree row \"${row.primaryLabel}\" (id ${row.id}) has depth ${row.depth}, but the row before it only reaches " +
                    "depth ${lastAtDepth.size - 1}: tree rows must be in pre-order, each at most one level deeper than the last."
            }
            while (lastAtDepth.size > row.depth) lastAtDepth.removeAt(lastAtDepth.size - 1)
            val parent = if (row.depth == 0) -1 else lastAtDepth[row.depth - 1]
            parents[i] = parent
            lastAtDepth.add(i)
            val declared = row.parentId
            if (declared != null || row.depth == 0) {
                val implied = if (parent < 0) null else rows[parent].id
                require(declared == implied) {
                    "Tree row \"${row.primaryLabel}\" (id ${row.id}) says parentId=$declared, but its depth and position make its parent $implied."
                }
            }
        }
        return parents
    }

    /** First-render state for every row; see [TreeRowState]. Used by [TableModelBuilder.build]. */
    internal fun states(rows: List<TableRow>, expandToDepth: Int, expandAncestorsOf: Set<Any>): Map<Any, TreeRowState> {
        val parents = parentIndexes(rows)
        val childCounts = IntArray(rows.size)
        parents.forEach { if (it >= 0) childCounts[it]++ }
        val forcedOpen = HashSet<Int>()
        rows.forEachIndexed { i, row ->
            if (row.id in expandAncestorsOf) {
                var p = parents[i]
                while (p >= 0) { forcedOpen.add(p); p = parents[p] }
            }
        }
        val out = LinkedHashMap<Any, TreeRowState>()
        val hidden = BooleanArray(rows.size)
        val open = BooleanArray(rows.size)
        rows.forEachIndexed { i, row ->
            val isParent = childCounts[i] > 0 || row.childCount > 0
            open[i] = isParent && (i in forcedOpen || (row.expanded ?: (row.depth < expandToDepth)))
            val p = parents[i]
            hidden[i] = p >= 0 && (hidden[p] || !open[p])
            require(out.put(row.id, TreeRowState(
                parent = isParent,
                expanded = open[i],
                hidden = hidden[i],
                childCount = if (row.childCount > 0) row.childCount else childCounts[i],
                parentId = if (p >= 0) rows[p].id else null,
            )) == null) { "Duplicate row id ${row.id} in a tree table" }
        }
        return out
    }

    /**
     * Search and filters in a tree (issue #106): keeps every row [matches] accepts plus all of its
     * ancestors, so a matching descendant is never orphaned, and drops the rest. Kept ancestors that
     * don't match themselves open (`expanded = true`) so the matches show; their [TableRow.childCount]
     * is set to the original number of children, so the count still reads true. Row order, depth
     * and [TableRow.parentId] are untouched, so the result is valid builder input. Pass the whole
     * tree (pre-order), not a page of it.
     */
    fun keepMatchesWithAncestors(rows: List<TableRow>, matches: (TableRow) -> Boolean): List<TableRow> {
        val parents = parentIndexes(rows)
        val childCounts = IntArray(rows.size)
        parents.forEach { if (it >= 0) childCounts[it]++ }
        val keep = BooleanArray(rows.size)
        val isMatch = BooleanArray(rows.size)
        rows.forEachIndexed { i, row ->
            if (matches(row)) {
                isMatch[i] = true
                var p = i
                while (p >= 0 && !keep[p]) { keep[p] = true; p = parents[p] }
            }
        }
        return rows.indices.filter { keep[it] }.map { i ->
            val row = rows[i]
            if (isMatch[i] && childCounts[i] == 0) row
            else if (isMatch[i]) row.copy(childCount = if (row.childCount > 0) row.childCount else childCounts[i])
            else row.copy(expanded = true, childCount = if (row.childCount > 0) row.childCount else childCounts[i])
        }
    }
}
