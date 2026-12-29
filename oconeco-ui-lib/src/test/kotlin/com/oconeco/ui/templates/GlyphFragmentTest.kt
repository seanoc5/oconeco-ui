package com.oconeco.ui.templates

import com.oconeco.ui.table.Cell
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

/** oconeco/glyph :: cell (issue #179): coloured icon, label in a hover card, never title=. */
class GlyphFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"; suffix = ".html"; templateMode = TemplateMode.HTML
        })
    }

    private fun render(cell: Cell): String =
        engine.process("test/glyph-callers", setOf("one"), Context().apply { setVariable("expr", cell.fragment) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `content type glyph has the token colour, a hover card with the label and no title attribute`() {
        val html = render(Cell.contentType("pdf"))
        assertContains(html, "color:var(--type-pdf)")
        assertContains(html, """aria-label="PDF"""")
        assertContains(html, """<span class="sr-only">PDF</span>""")
        assertContains(html, """role="tooltip"""")
        assertContains(html, """data-glyph="pdf"""")
        assertContains(html, "<svg")
        assertFalse(html.contains("title="), html)
        assertFalse(html.contains("th:"), html)
        val id = Regex("""data-hover-card-trigger="([^"]+)"""").find(html)!!.groupValues[1]
        assertContains(html, """id="$id"""")
    }

    private fun renderCell(cell: Cell): String =
        engine.process("test/glyph-callers", setOf("cellOne"), Context().apply { setVariable("cell", cell) })
            .replace(Regex("\\s+"), " ")

    @Test
    fun `unknown type renders a neutral dot with its raw name as the label`() {
        val html = render(Cell.contentType("Podcast"))
        assertContains(html, "color:var(--type-other)")
        assertContains(html, """aria-label="Podcast"""")
        assertContains(html, """<circle cx="12" cy="12" r="4"""")
    }

    @Test
    fun `rich glyph renders formatted hoverHtml without leaking into fragment expression (issue 305)`() {
        val hover = com.oconeco.ui.table.HoverCardHtml.of(
            heading = "EMBED",
            body = "Extracts text and writes pgvector embeddings for semantic search.",
            items = listOf("Stages" to "Extract, chunk, embed"),
        )
        val html = renderCell(Cell.glyph("EMBED", "Embedded", "ok", "check", hoverHtml = hover))
        assertContains(html, "color:var(--ok)")
        assertContains(html, """data-glyph="EMBED"""")
        assertContains(html, """role="tooltip"""")
        assertContains(html, """<span class="font-semibold text-ink">EMBED</span>""")
        assertContains(html, "Extracts text and writes pgvector embeddings for semantic search.")
        assertContains(html, """<dt class="font-medium text-ink">Stages</dt>""")
        assertFalse(html.contains("title="), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `rich glyph with interactive link uses role group instead of role tooltip (issue 334)`() {
        val hover = com.oconeco.ui.table.HoverCardHtml.of(
            heading = "EMBED",
            body = "Extracts text and writes embeddings.",
            linkText = "Pipeline docs",
            linkHref = "/docs/pipeline",
        )
        val html = renderCell(Cell.glyph("EMBED", "Embedded", "ok", "check", hoverHtml = hover))
        assertContains(html, """popover="auto" role="group" aria-label="Embedded"""")
        assertFalse(html.contains("""role="tooltip""""), html)
        assertContains(html, """href="/docs/pipeline"""")
    }

    @Test
    fun `owner glyphs distinguish human, bot, and shared with formatted hover cards (issue 305)`() {
        val human = renderCell(Cell.owner(com.oconeco.ui.table.OwnerKind.HUMAN, "Sean O'Connor"))
        assertContains(human, "color:var(--owner-human)")
        assertContains(human, """data-glyph="human"""")
        assertContains(human, "Sean O&#39;Connor")
        assertContains(human, "Human")
        assertFalse(human.contains("title="), human)

        val bot = renderCell(Cell.owner("api-client", "api-client-9", "Owned by crawler key"))
        assertContains(bot, "color:var(--owner-bot)")
        assertContains(bot, """data-glyph="bot"""")
        assertContains(bot, "api-client-9")
        assertContains(bot, "Owned by crawler key")
        assertContains(bot, "Bot / API client")
        assertContains(bot, """rect width="16" height="12"""") // bot icon from entity-icons

        val shared = renderCell(Cell.owner("shared"))
        assertContains(shared, "color:var(--owner-shared)")
        assertContains(shared, """data-glyph="shared"""")
        assertContains(shared, "Shared or unowned across users.")
    }
}
