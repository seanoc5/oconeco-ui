package com.oconeco.ui.table

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import java.math.BigDecimal

/**
 * [Cell] factory unit tests -- including hover-card popover markup (never `title=`, issue #291).
 */
class CellTest {

    private val triggerRegex = Regex("""data-hover-card-trigger="([^"]+)"""")

    private fun extractTriggerIds(html: String): List<String> =
        triggerRegex.findAll(html).map { it.groupValues[1] }.toList()

    @Test
    fun `textIcon with no text renders nothing, not a hidden element`() {
        val cell = Cell.textIcon(false)
        assertEquals(CellKind.EMPTY, cell.kind)
        assertNull(cell.html)
    }

    @Test
    fun `textIcon with text renders a visible icon span and hover card popover without title attribute`() {
        val first = requireNotNull(Cell.textIcon(true).html)
        val second = requireNotNull(Cell.textIcon(true).html)
        val triggerSpan = first.substringBefore("<div")
        assertTrue("<svg" in triggerSpan, first)
        assertFalse(
            Regex("""(?<!aria-)\bhidden\b""").containsMatchIn(triggerSpan),
            "the visible trigger span should carry no hidden class/attribute; got: $triggerSpan",
        )
        assertFalse("title=" in first, first)
        assertTrue("aria-label=\"Description and notes\"" in triggerSpan, first)
        assertTrue("popover=\"auto\" role=\"tooltip\">Description and notes</div>" in first, first)
        val firstId = extractTriggerIds(first).single()
        val secondId = extractTriggerIds(second).single()
        assertTrue("id=\"$firstId\"" in first, first)
        assertNotEquals(firstId, secondId, "each textIcon cell needs its own popover id")
    }

    @Test
    fun `zero numbers carry cell-empty, real numbers do not (issue 176)`() {
        assertTrue(Cell.number(0L).html!!.contains("cell-empty"))
        assertTrue(Cell.number(BigDecimal.ZERO).html!!.contains("cell-empty"))
        assertFalse(Cell.number(7L).html!!.contains("cell-empty"))
    }

    @Test
    fun `Cell number emits hover card popovers with unique per-element ids and no title attributes (issue 291)`() {
        val plain = Cell.number(12_345L).html!!
        assertFalse(plain.contains("title="), plain)
        assertTrue(plain.contains(">12.3k</span>"), plain)
        assertTrue(plain.contains(">12,345</span>"), plain)
        val plainIds = extractTriggerIds(plain)
        assertEquals(1, plainIds.size, "plain count needs a hover card only on the compact span: $plain")
        assertTrue(plain.contains("id=\"${plainIds[0]}\"") && plain.contains("role=\"tooltip\">12,345</div>"), plain)

        val lower = Cell.number(12_345L, lowerBound = true).html!!
        assertFalse(lower.contains("title="), lower)
        val lowerIds = extractTriggerIds(lower)
        assertEquals(2, lowerIds.size, "lowerBound count needs distinct cards on compact and full spans: $lower")
        assertNotEquals(lowerIds[0], lowerIds[1], "compact and full spans must not share a popover id")
        assertTrue(lower.contains("id=\"${lowerIds[0]}\"") && lower.contains("12,345 (${CompactNumber.lowerBoundNote()})</div>"), lower)
        assertTrue(lower.contains("id=\"${lowerIds[1]}\"") && lower.contains("role=\"tooltip\">${CompactNumber.lowerBoundNote()}</div>"), lower)
        assertNotEquals(plainIds[0], lowerIds[0], "popover ids must be unique across cells")

        val decimal = Cell.number(BigDecimal("1234.5"), lowerBound = true).html!!
        assertFalse(decimal.contains("title="), decimal)
        val decimalIds = extractTriggerIds(decimal)
        assertEquals(2, decimalIds.size, decimal)
        assertEquals(2, decimalIds.toSet().size, decimal)
        assertTrue(decimal.contains("1,234.5 (${CompactNumber.lowerBoundNote()})</div>"), decimal)
    }

    @Test
    fun `agoCompact and dateCompact carry the full form in a hover card popover without title attribute, null is empty`() {
        val now = java.time.Instant.parse("2026-12-07T12:00:00Z")
        val at = java.time.Instant.parse("2026-10-03T19:15:00Z")
        val utc = java.time.ZoneOffset.UTC
        val ago = Cell.agoCompact(at, now, utc).html!!
        assertTrue(ago.contains(">2 mo<") && ago.contains("2 months ago"), ago)
        assertFalse(ago.contains("title="), ago)
        val agoId = extractTriggerIds(ago).single()
        assertTrue(ago.contains("id=\"$agoId\"") && ago.contains("popover=\"auto\" role=\"tooltip\""), ago)

        val date = Cell.dateCompact(at, now, utc).html!!
        assertTrue(date.contains(">10-03<") && date.contains("Saturday 2026-10-03 19:15 Z"), date)
        assertFalse(date.contains("title="), date)
        val dateId = extractTriggerIds(date).single()
        assertTrue(date.contains("id=\"$dateId\"") && date.contains("popover=\"auto\" role=\"tooltip\""), date)
        assertNotEquals(agoId, dateId, "each date span needs its own popover id")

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
    fun `status cell is a fragment with word, tone token and default icon (issue 337)`() {
        val c = Cell.status("FAILED", "Failed", StatusTone.BAD)
        assertEquals(CellKind.FRAGMENT, c.kind)
        assertEquals("oconeco/glyph :: status('FAILED', ${'$'}{cell.word}, 'bad', 'alert')", c.fragment)
        assertEquals("Failed", c.word)
        assertEquals("oconeco/glyph :: status('x', ${'$'}{cell.word}, 'accent-text', 'dot')", Cell.status("x", "Running", StatusTone.ACTIVE).fragment)
        assertEquals("oconeco/glyph :: status('p', ${'$'}{cell.word}, 'warn', 'skip')", Cell.status("p", "Pending", StatusTone.WARN, "skip").fragment)
        assertEquals(CellKind.EMPTY, Cell.status(null, null).kind)
        assertEquals(CellKind.EMPTY, Cell.status("", " ").kind)
        val evil = Cell.status("k", "a') + evil('", StatusTone.OK)
        assertFalse("evil" in evil.fragment!!, evil.fragment)
    }

    private fun renderStatus(cell: Cell): String {
        val resolver = ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        }
        val engine = TemplateEngine().apply { setTemplateResolver(resolver) }
        val ctx = Context().apply { setVariable("cell", cell) }
        return engine.process("test/glyph-callers", setOf("cellOne"), ctx)
    }

    @Test
    fun `status word keeps ordinary punctuation in rendered html (issue 451)`() {
        assertTrue(renderStatus(Cell.status("NA", "N/A", StatusTone.NEUTRAL)).contains(">N/A<"))
        assertTrue(renderStatus(Cell.status("F", "Failed (3)", StatusTone.BAD)).contains(">Failed (3)<"))
    }

    @Test
    fun `status word with quote and angle bracket stays harmless (issue 451)`() {
        val html = renderStatus(Cell.status("x", "a'\"<b>#{x}${'$'}{1+1}", StatusTone.WARN))
        assertFalse(html.contains("<b>"), html)
        assertTrue(html.contains("&lt;b&gt;"), html)
        assertFalse(html.contains(">a'\"<"), html)
        assertTrue(html.contains("${'$'}{1+1}"), html)
    }

    @Test
    fun `status cell renders glyph plus visible word on one line without title or hover card (issue 337)`() {
        val resolver = ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        }
        val engine = TemplateEngine().apply { setTemplateResolver(resolver) }
        val ctx = Context().apply { setVariable("cell", Cell.status("FAILED", "Failed", StatusTone.BAD)) }
        val html = engine.process("test/glyph-callers", setOf("cellOne"), ctx)
        assertTrue(html.contains("color:var(--bad)"), html)
        assertTrue(html.contains("data-status=\"FAILED\""), html)
        assertTrue(html.contains("whitespace-nowrap"), html)
        assertTrue(html.contains(">Failed<"), html)
        assertTrue(html.contains("<svg"), html)
        assertTrue(html.contains("aria-hidden=\"true\""), html)
        assertFalse(html.contains("title="), html)
        assertFalse(html.contains("data-hover-card-trigger"), html)
    }

    @Test
    fun `every status tone colour token is in the contrast-tested set (issue 337)`() {
        val css = java.io.File("src/main/resources/static/oconeco/css/themes.css").readText()
        for (t in StatusTone.values()) {
            assertTrue(Regex("""--${t.colorToken}:""").containsMatchIn(css), "theme token --${t.colorToken} missing")
        }
        val contrast = java.io.File("src/test/kotlin/com/oconeco/ui/theme/ThemesCssContrastTest.kt").readText()
        for (t in StatusTone.values()) assertTrue("\"${t.colorToken}\"" in contrast, "--${t.colorToken} not covered by ThemesCssContrastTest")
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

    @Test
    fun `HoverCardHtml escapes text, renders structured items, and drops unsafe hrefs (issue 305)`() {
        val safe = HoverCardHtml.of(
            heading = "Key-linked <tag>",
            body = "Owned by an API client & linked to you.",
            items = listOf("Owner" to "api-client-9"),
            shortcut = "o",
            linkText = "Guide",
            linkHref = "/help#corpora",
        )
        assertTrue(safe.contains("Key-linked &lt;tag&gt;"), safe)
        assertTrue(safe.contains("API client &amp; linked"), safe)
        assertTrue(safe.contains("<dt class=\"font-medium text-ink\">Owner</dt>"), safe)
        assertTrue(safe.contains("<dd class=\"text-ink-muted\">api-client-9</dd>"), safe)
        assertTrue(safe.contains("<kbd"), safe)
        assertTrue(safe.contains("href=\"/help#corpora\""), safe)

        val unsafe = HoverCardHtml.of(heading = "X", linkText = "Bad", linkHref = "javascript:alert(1)")
        assertFalse(unsafe.contains("javascript:"), unsafe)
        assertFalse(unsafe.contains("<a "), unsafe)

        // Interactive hover cards use role="group"; plain/non-interactive cards keep role="tooltip" (oconeco-ui#334).
        assertTrue(HoverCardHtml.hasInteractiveContent(safe))
        assertEquals("group", HoverCardHtml.roleFor(safe))
        assertFalse(HoverCardHtml.hasInteractiveContent(unsafe))
        assertEquals("tooltip", HoverCardHtml.roleFor(unsafe))
        assertEquals("tooltip", HoverCardHtml.roleFor(null))
        assertEquals("group", HoverCardHtml.roleFor("""<button type="button">Copy</button>"""))
    }

    @Test
    fun `Cell badge with hoverHtml or plain title renders a hover card popover and never a title attribute (issues 305, 291)`() {
        val richBadge = Cell.badge(
            "Key-linked",
            BadgeVariant.ACCENT,
            extraClass = "ml-1",
            hoverHtml = HoverCardHtml.of(heading = "Key-linked", body = "Owned by an API client key linked to your account."),
        ).html!!
        assertTrue(richBadge.contains("badge badge-accent ml-1"), richBadge)
        assertTrue(richBadge.contains("data-hover-card-trigger="), richBadge)
        assertTrue(richBadge.contains("popover=\"auto\" role=\"tooltip\""), richBadge)
        assertTrue(richBadge.contains("Owned by an API client key linked to your account."), richBadge)
        assertFalse(richBadge.contains("title="), richBadge)

        val linkedBadge = Cell.badge(
            "Key-linked",
            BadgeVariant.ACCENT,
            hoverHtml = HoverCardHtml.of(heading = "Key-linked", body = "Owned by an API client key.", linkText = "Manage keys", linkHref = "/settings/keys"),
        ).html!!
        assertTrue(linkedBadge.contains("popover=\"auto\" role=\"group\" aria-label=\"Key-linked\""), linkedBadge)
        assertFalse(linkedBadge.contains("role=\"tooltip\""), linkedBadge)

        val titledBadge = Cell.badge(
            "Queued",
            BadgeVariant.WARN,
            title = "Waiting on <worker> & queue",
        ).html!!
        assertFalse(titledBadge.contains("title="), titledBadge)
        assertTrue(titledBadge.contains("badge badge-warn"), titledBadge)
        assertTrue(titledBadge.contains("Waiting on &lt;worker&gt; &amp; queue</div>"), titledBadge)
        val richId = extractTriggerIds(richBadge).single()
        val titledId = extractTriggerIds(titledBadge).single()
        assertTrue(titledBadge.contains("id=\"$titledId\""), titledBadge)
        assertNotEquals(richId, titledId)

        val bareBadge = Cell.badge("OK", BadgeVariant.OK).html!!
        assertFalse(bareBadge.contains("title="), bareBadge)
        assertFalse(bareBadge.contains("data-hover-card-trigger="), bareBadge)
        assertFalse(bareBadge.contains("popover="), bareBadge)

        val blankTitleBadge = Cell.badge("OK", BadgeVariant.OK, title = "   ").html!!
        assertFalse(blankTitleBadge.contains("title="), blankTitleBadge)
        assertFalse(blankTitleBadge.contains("data-hover-card-trigger="), blankTitleBadge)
    }

    @Test
    fun `oconeco table renders all migrated Cell helpers with unique hover card popovers and zero title attributes (issue 291)`() {
        val engine = TemplateEngine().apply {
            setTemplateResolver(ClassLoaderTemplateResolver().apply {
                prefix = "templates/"
                suffix = ".html"
                templateMode = TemplateMode.HTML
            })
        }
        val at = java.time.Instant.parse("2026-10-03T19:15:00Z")
        val table = TableModelBuilder("items", "/items")
            .primaryColumn("Name")
            .column("status", "Status", widthRem = 6)
            .column("ago", "Updated", widthRem = 6)
            .column("date", "Created", widthRem = 6)
            .column("words", "Words", align = ColumnAlign.RIGHT, widthRem = 6)
            .column("notes", "", chooserLabel = "Notes", widthRem = 3)
            .numberToggle()
            .rows(
                listOf(
                    TableRow(
                        id = 1,
                        primaryHref = "/items/1",
                        primaryLabel = "First item",
                        cells = mapOf(
                            "status" to Cell.badge("Partial", BadgeVariant.WARN, title = "Some stages pending"),
                            "ago" to Cell.agoCompact(at, nowI, utc),
                            "date" to Cell.dateCompact(at, nowI, utc),
                            "words" to Cell.number(12_345L, lowerBound = true),
                            "notes" to Cell.textIcon(true),
                        ),
                    )
                )
            )
            .page(0, 20, 1, 1, 1)
            .build()

        val rendered = engine.process("oconeco/table", setOf("table(table)"), Context().apply { setVariable("table", table) })
        val noComments = rendered.replace(Regex("<!--.*?-->", RegexOption.DOT_MATCHES_ALL), "")
        assertFalse(noComments.contains("title="), noComments)

        val glyphIds = Regex("""data-hover-card-trigger="(glyph-card-\d+)"""").findAll(noComments)
            .map { it.groupValues[1] }
            .toList()
        // badge (1) + agoCompact (1) + dateCompact (1) + number lowerBound compact+full (2) + textIcon (1) = 6
        assertEquals(6, glyphIds.size, "expected 6 unique cell hover-card triggers, got: $glyphIds")
        assertEquals(6, glyphIds.toSet().size, "every cell hover-card trigger must have a unique popover id: $glyphIds")
        for (id in glyphIds) {
            assertTrue(noComments.contains("id=\"$id\""), "missing popover div for $id")
        }
    }

    @Test
    fun `Cell owner maps known keys, falls back cleanly, and returns empty when blank (issue 305)`() {
        assertEquals(OwnerKind.HUMAN, OwnerKind.fromKey("USER"))
        assertEquals(OwnerKind.BOT, OwnerKind.fromKey("api-client"))
        assertEquals(OwnerKind.BOT, OwnerKind.fromKey("system"))
        assertEquals(OwnerKind.SHARED, OwnerKind.fromKey("unowned"))
        assertNull(OwnerKind.fromKey("custom"))

        assertEquals(CellKind.EMPTY, Cell.owner(null as OwnerKind?).kind)
        assertEquals(CellKind.EMPTY, Cell.owner(null as String?).kind)
        assertEquals(CellKind.EMPTY, Cell.owner("   ", "   ").kind)

        val bot = Cell.owner(OwnerKind.BOT, "api-client-9")
        assertEquals(CellKind.FRAGMENT, bot.kind)
        assertTrue(bot.fragment!!.contains("oconeco/glyph :: rich('bot'"), bot.fragment)
        val botHover = requireNotNull(bot.hoverHtml)
        assertTrue(botHover.contains("api-client-9") && botHover.contains("Bot / API client"), botHover)

        val unknown = Cell.owner("partner", "Acme")
        assertEquals(CellKind.FRAGMENT, unknown.kind)
        val unknownFrag = requireNotNull(unknown.fragment)
        assertTrue(unknownFrag.contains("'unknown'") && unknownFrag.contains("'dot'"), unknownFrag)
        assertTrue(requireNotNull(unknown.hoverHtml).contains("Acme"), unknown.hoverHtml)
    }

    private fun ref(c: Cell) = requireNotNull(c.html)

    @Test
    fun `githubRef PR is the short default with slug`() {
        val h = ref(Cell.githubRef(72, slug = "pdocs"))
        assertTrue(h.contains(">pdocs#72<"), h)
        assertTrue(h.startsWith("<span role=\"img\" "), h)
        assertTrue("tabular-nums" in h && "gh-ref-pr" in h, h)
        assertEquals("Pull request 72 in pdocs", Regex("""aria-label="([^"]*)"""").find(h)!!.groupValues[1])
        assertFalse("title=" in h, h)
    }

    @Test
    fun `githubRef PR without slug is bare number`() {
        for (blank in listOf(null, "", "  ")) {
            val h = ref(Cell.githubRef(72, slug = blank))
            assertTrue(h.contains(">#72<"), h)
            assertTrue("aria-label=\"Pull request 72\"" in h, h)
        }
    }

    @Test
    fun `githubRef issue carries iss prefix with and without slug`() {
        val withSlug = ref(Cell.githubRef(72, GithubRefKind.ISSUE, "pdocs"))
        assertTrue(withSlug.contains(">pdocs#iss-72<"), withSlug)
        assertTrue("gh-ref-issue" in withSlug, withSlug)
        val bare = ref(Cell.githubRef(72, GithubRefKind.ISSUE))
        assertTrue(bare.contains(">iss-72<") && !bare.contains("#iss-72"), bare)
        assertTrue("aria-label=\"Issue 72\"" in bare, bare)
    }

    @Test
    fun `githubRef fullRef feeds aria-label, hover card and sr-only text`() {
        val full = "seanoc5/publicdocs-harvest-py#72"
        val pr = ref(Cell.githubRef(72, slug = "pdocs", fullRef = full))
        assertTrue("aria-label=\"Pull request 72 in seanoc5/publicdocs-harvest-py\"" in pr, pr)
        assertTrue("<span class=\"sr-only\"> $full</span>" in pr, pr)
        assertTrue("popover=\"auto\"" in pr && "role=\"tooltip\">$full</div>" in pr, pr)
        assertEquals(1, extractTriggerIds(pr).size)
        assertTrue("aria-label=\"Issue 72 in seanoc5/publicdocs-harvest-py\"" in ref(Cell.githubRef(72, GithubRefKind.ISSUE, "pdocs", full)))
        assertFalse(" title=" in pr, pr)
    }

    @Test
    fun `githubRef href renders a safe external anchor`() {
        val h = ref(Cell.githubRef(72, slug = "pdocs", href = "https://github.com/o/r/pull/72?a=1&b=2"))
        assertTrue(h.startsWith("<a "), h)
        assertTrue("href=\"https://github.com/o/r/pull/72?a=1&amp;b=2\"" in h, h)
        assertTrue("target=\"_blank\" rel=\"noopener noreferrer\"" in h, h)
        assertTrue(h.endsWith("</a>"), h)
        assertFalse("role=" in h, h)
        assertTrue(ref(Cell.githubRef(72, href = " ")).startsWith("<span "))
        assertTrue(ref(Cell.githubRef(72, href = "/pulls/72")).startsWith("<a "))
    }

    @Test
    fun `githubRef label drops a trailing number from fullRef but other text keeps it`() {
        val h = ref(Cell.githubRef(72, slug = "pdocs", fullRef = "owner/repo#72"))
        assertTrue("aria-label=\"Pull request 72 in owner/repo\"" in h, h)
        assertTrue("<span class=\"sr-only\"> owner/repo#72</span>" in h, h)
        assertTrue("role=\"tooltip\">owner/repo#72</div>" in h, h)
        // A fullRef without the trailing number is used as given.
        assertTrue("aria-label=\"Issue 5 in owner/repo\"" in ref(Cell.githubRef(5, GithubRefKind.ISSUE, fullRef = "owner/repo")))
    }

    @Test
    fun `githubRef only links http, https or a site-relative path`() {
        for (bad in listOf("javascript:alert(1)", " JavaScript:x", "data:text/html,x", "//evil.example/x", "/\\evil", "mailto:a@b", "x/y", "#frag")) {
            val h = ref(Cell.githubRef(72, slug = "p", href = bad))
            assertFalse("href=" in h || h.startsWith("<a "), "$bad -> $h")
            assertTrue(h.startsWith("<span role=\"img\" "), h)
        }
        for (ok in listOf("http://h/x", "HTTPS://h/x", "/pulls/72")) {
            assertTrue("href=\"$ok\"" in ref(Cell.githubRef(72, href = ok)), ok)
        }
    }

    @Test
    fun `githubRef escapes slug, fullRef and href`() {
        val h = ref(Cell.githubRef(7, slug = "<b>x</b>", fullRef = "a\"><script>", href = "https://h/x?\"<i>"))
        assertFalse("<script>" in h || "<b>" in h, h)
        assertTrue("&lt;b&gt;x&lt;/b&gt;#7" in h, h)
        assertTrue("href=\"https://h/x?&quot;&lt;i&gt;\"" in h, h)
        // An unsafe href produces no href at all.
        assertFalse("href=" in ref(Cell.githubRef(7, href = "javascript:\"x")))
    }

    @Test
    fun `githubRef with no usable number renders blank`() {
        assertEquals(CellKind.EMPTY, Cell.githubRef(null).kind)
        assertEquals(CellKind.EMPTY, Cell.githubRef(0).kind)
    }
}
