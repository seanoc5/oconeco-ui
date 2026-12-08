package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * [Cell.textIcon] unit tests (issue #1303 round 2) -- promoted into the kit from two identical
 * per-controller copies (`ForumController.forumTextIconCell`, `CorpusController.corpusTextIconCell`).
 */
class CellTest {

    @Test
    fun `textIcon with no text renders nothing, not a hidden element`() {
        val cell = Cell.textIcon(false)
        assertEquals(CellKind.EMPTY, cell.kind)
        assertNull(cell.html)
    }

    @Test
    fun `textIcon with text renders the icon span, visible`() {
        val cell = Cell.textIcon(true)
        assertEquals(CellKind.HTML, cell.kind)
        val html = requireNotNull(cell.html)
        assert("<svg" in html) { "expected an icon; got: $html" }
        assert("title=\"Description and notes\"" in html) { "expected the tooltip; got: $html" }
        assert("hidden" !in html) { "a visible icon should carry no hidden class/attribute; got: $html" }
    }

    @Test
    fun `zero numbers carry cell-empty, real numbers do not (issue 176)`() {
        assertTrue(Cell.number(0L).html!!.contains("cell-empty"))
        assertTrue(Cell.number(java.math.BigDecimal.ZERO).html!!.contains("cell-empty"))
        assertFalse(Cell.number(7L).html!!.contains("cell-empty"))
    }

    @Test
    fun `agoCompact and dateCompact carry the full form as tooltip, null is empty`() {
        val now = java.time.Instant.parse("2026-12-07T12:00:00Z")
        val at = java.time.Instant.parse("2026-10-03T19:15:00Z")
        val utc = java.time.ZoneOffset.UTC
        val ago = Cell.agoCompact(at, now, utc).html!!
        assertTrue(ago.contains(">2 mo<") && ago.contains("2 months ago"), ago)
        val date = Cell.dateCompact(at, now, utc).html!!
        assertTrue(date.contains(">10-03<") && date.contains("Saturday 2026-10-03 19:15 Z"), date)
        assertEquals(CellKind.EMPTY, Cell.agoCompact(null).kind)
        assertEquals(CellKind.EMPTY, Cell.dateCompact(null).kind)
    }

    private val utc = java.time.ZoneOffset.UTC
    private val nowI = java.time.Instant.parse("2026-12-08T15:00:00Z")

    @Test
    fun `glyph map covers every listed type and falls back for an unknown one (issue 179)`() {
        for (k in listOf("webpage", "article", "pdf", "video", "email", "github_issue", "github_pr", "note", "other",
            "document", "blog_post", "forum_post", "social_media", "image", "data", "code")) {
            assertTrue(k in ContentTypeGlyphs.MAP, "missing $k")
        }
        assertEquals(16, ContentTypeGlyphs.MAP.size)
        val newSeven = listOf("document", "blog_post", "forum_post", "social_media", "image", "data", "code").map { ContentTypeGlyphs.MAP.getValue(it) }
        assertEquals(7, newSeven.map { it.icon }.toSet().size, "icons must be distinct")
        assertEquals(7, newSeven.map { it.colorToken }.toSet().size, "tokens must be distinct")
        assertTrue(newSeven.none { it.icon == "dot" }, "no new type may use the fallback dot")
        assertEquals("Blog post", ContentTypeGlyphs.forKey("BLOG_POST").label)
        assertEquals("PDF", ContentTypeGlyphs.forKey("PDF").label)
        assertEquals("GitHub issue", ContentTypeGlyphs.forKey("GitHub issue").label)
        assertEquals("git-pull-request", ContentTypeGlyphs.forKey("github-pr").icon)
        val unknown = ContentTypeGlyphs.forKey("Podcast")
        assertEquals("dot", unknown.icon)
        assertEquals("Podcast", unknown.label)
        assertEquals("type-other", unknown.colorToken)
    }

    @Test
    fun `glyph cell is a fragment with a unique card id and a sanitised label`() {
        val a = Cell.contentType("PDF")
        val b = Cell.contentType("PDF")
        assertEquals(CellKind.FRAGMENT, a.kind)
        assertTrue(a.fragment!!.startsWith("oconeco/glyph :: cell('pdf', 'PDF', 'type-pdf', 'file', 'glyph-card-"), a.fragment)
        assertTrue(a.fragment != b.fragment, "each cell needs its own card id")
        assertEquals(CellKind.EMPTY, Cell.contentType(null).kind)
        assertTrue("'" !in Cell.glyph("k", "x') + evil('", "ok").fragment!!.substringAfter("cell('k', '").substringBefore("', 'ok'"))
    }

    @Test
    fun `dayRelative says today and yesterday by calendar day, then compact relative`() {
        assertEquals("today", RelativeTime.dayRelative(java.time.Instant.parse("2026-12-08T01:00:00Z"), nowI, utc))
        assertEquals("yesterday", RelativeTime.dayRelative(java.time.Instant.parse("2026-12-07T23:00:00Z"), nowI, utc))
        assertEquals("4 wk", RelativeTime.dayRelative(java.time.Instant.parse("2026-11-10T12:00:00Z"), nowI, utc))
        assertEquals("2 y", RelativeTime.dayRelative(java.time.Instant.parse("2024-12-08T12:00:00Z"), nowI, utc))
    }

    @Test
    fun `dateStacked shows compact date over muted relative, with a hover card and no title attribute`() {
        val today = Cell.dateStacked(java.time.Instant.parse("2026-12-08T09:00:00Z"), nowI, utc).html!!
        assertTrue(today.contains("<span>12-08</span>") && today.contains(">today<"), today)
        assertTrue(today.contains("Tuesday 2026-12-08 09:00 Z") && today.contains("data-hover-card-trigger"), today)
        assertFalse(today.contains("title="), today)
        val yest = Cell.dateStacked(java.time.Instant.parse("2026-12-07T09:00:00Z"), nowI, utc).html!!
        assertTrue(yest.contains("<span>12-07</span>") && yest.contains(">yesterday<"), yest)
        val thisYear = Cell.dateStacked(java.time.Instant.parse("2026-03-05T09:00:00Z"), nowI, utc).html!!
        assertTrue(thisYear.contains("<span>03-05</span>") && thisYear.contains(">9 mo<"), thisYear)
        val older = Cell.dateStacked(java.time.Instant.parse("2024-12-08T09:00:00Z"), nowI, utc).html!!
        assertTrue(older.contains("<span>2024-12-08</span>") && older.contains(">2 y<"), older)
        assertEquals(CellKind.EMPTY, Cell.dateStacked(null).kind)
    }
}
