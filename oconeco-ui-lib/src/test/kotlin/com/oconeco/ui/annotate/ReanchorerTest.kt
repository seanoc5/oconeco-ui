package com.oconeco.ui.annotate

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.Arguments
import org.junit.jupiter.params.provider.MethodSource
import java.util.stream.Stream

class ReanchorerTest {

    data class Case(
        val name: String,
        val before: String,
        val quote: String,
        val after: String,
        val status: AnchorStatus,
        val method: ReanchorMethod,
        /** Expected text at the new span, or null when ORPHANED. */
        val found: String?,
        /** Expected new start, when it is worth pinning. */
        val start: Int? = null,
    )

    companion object {
        private const val FILLER = "The agency requires secure hosting, continuous monitoring and a staffed help desk. "

        private val cases = listOf(
            Case(
                "exact: text unchanged",
                "Army seeks cloud migration support today.",
                "cloud migration",
                "Army seeks cloud migration support today.",
                AnchorStatus.ANCHORED,
                ReanchorMethod.CONTEXT,
                "cloud migration",
                11,
            ),
            Case(
                "moved: text inserted before, context intact",
                "Army seeks cloud migration support today.",
                "cloud migration",
                "NEW HEADER. Army seeks cloud migration support today.",
                AnchorStatus.ANCHORED,
                ReanchorMethod.CONTEXT,
                "cloud migration",
                23,
            ),
            Case(
                "unique quote: surrounding words changed",
                "Army seeks cloud migration support today.",
                "cloud migration",
                "Navy wants a cloud migration effort.",
                AnchorStatus.ANCHORED,
                ReanchorMethod.UNIQUE_QUOTE,
                "cloud migration",
                13,
            ),
            Case(
                "duplicate quote: nearest the old offset wins",
                "Alpha data lake. ${FILLER}Beta data lake. ",
                "data lake",
                "Intro. Alpha data lake changed. ${FILLER}Beta data lake changed. ",
                AnchorStatus.MOVED,
                ReanchorMethod.NEAREST_QUOTE,
                "data lake",
            ),
            Case(
                "fuzzy: quote reworded slightly",
                "We need continuous monitoring of all systems.",
                "continuous monitoring of all systems",
                "We need continuous monitoring of the systems.",
                AnchorStatus.MOVED,
                ReanchorMethod.FUZZY,
                "continuous monitoring of the systems",
            ),
            Case(
                "fuzzy: typo fixed",
                "Contractor shall provide cybersecurity support.",
                "cybersecurity support",
                "Contractor shall provide cyber security support.",
                AnchorStatus.MOVED,
                ReanchorMethod.FUZZY,
                "cyber security support",
            ),
            Case(
                "orphan: text gone",
                "Army seeks cloud migration support.",
                "cloud migration",
                "Award notice cancelled.",
                AnchorStatus.ORPHANED,
                ReanchorMethod.NONE,
                null,
            ),
            Case(
                "orphan: too different for fuzzy",
                "Army seeks cloud migration support.",
                "cloud migration",
                "Army seeks quantum networking support.",
                AnchorStatus.ORPHANED,
                ReanchorMethod.NONE,
                null,
            ),
            Case(
                "orphan: empty new text",
                "Army seeks cloud migration support.",
                "cloud migration",
                "",
                AnchorStatus.ORPHANED,
                ReanchorMethod.NONE,
                null,
            ),
        )

        @JvmStatic
        fun table(): Stream<Arguments> = cases.stream().map { Arguments.of(it.name, it) }
    }

    private fun anchorFor(before: String, quote: String, occurrence: Int = 0): TextAnchor {
        val text = AnnotatableText.of(before)
        var idx = -1
        repeat(occurrence + 1) { idx = text.text.indexOf(quote, idx + 1) }
        require(idx >= 0) { "quote not in before-text" }
        return TextAnchor.of(text, idx, idx + quote.length)
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("table")
    @Suppress("UNUSED_PARAMETER")
    fun reanchors(name: String, c: Case) {
        // The duplicate-quote case annotates the SECOND occurrence, so "nearest" must pick the second in the new text.
        val occurrence = if (c.name.startsWith("duplicate")) 1 else 0
        val anchor = anchorFor(c.before, c.quote, occurrence)
        val newText = AnnotatableText.of(c.after)

        val r = Reanchorer.reanchor(anchor, newText)

        assertEquals(c.status, r.status, c.name)
        assertEquals(c.method, r.method, c.name)
        if (c.found == null) {
            assertEquals(anchor, r.anchor, "orphan keeps the original anchor untouched")
            assertNull(r.matchedText)
        } else {
            assertEquals(c.found, r.matchedText)
            val s = r.anchor.startOffset!!
            val e = r.anchor.endOffset!!
            assertEquals(c.found, newText.text.substring(s, e))
            assertEquals(newText.hash, r.anchor.textHash, "hash refreshed")
            c.start?.let { assertEquals(it, s) }
            if (c.method != ReanchorMethod.FUZZY) assertEquals(c.quote, r.anchor.quote)
        }
    }

    @Test
    fun duplicateQuoteNearestPicksTheSecondOccurrenceWhenThatWasAnnotated() {
        val before = "Alpha data lake. ${FILLER}Beta data lake. "
        val after = "Intro. Alpha data lake changed. ${FILLER}Beta data lake changed. "
        val r = Reanchorer.reanchor(anchorFor(before, "data lake", 1), AnnotatableText.of(after))
        assertEquals(after.indexOf("Beta data lake") + 5, r.anchor.startOffset)
        val first = Reanchorer.reanchor(anchorFor(before, "data lake", 0), AnnotatableText.of(after))
        assertEquals(after.indexOf("Alpha data lake") + 6, first.anchor.startOffset)
    }

    @Test
    fun duplicateQuoteWithDisambiguatingContextStaysAnchored() {
        val before = "Alpha data lake ends. Beta data lake ends."
        val after = "Preface. Alpha data lake ends. Beta data lake ends."
        val r = Reanchorer.reanchor(anchorFor(before, "data lake", 1), AnnotatableText.of(after))
        assertEquals(AnchorStatus.ANCHORED, r.status)
        assertEquals(ReanchorMethod.CONTEXT, r.method)
        assertEquals(after.indexOf("Beta data lake") + 5, r.anchor.startOffset)
    }

    @Test
    fun snippetAnchorWithoutOffsetTakesFirstOccurrenceAsMoved() {
        // §4.1: a quote picked from a Solr snippet has no offset; ambiguous quotes resolve to the first hit, flagged MOVED.
        val doc = AnnotatableText.of("Data lake one. Filler text here. Data lake two.")
        val snippet = TextAnchor(quote = "Data lake")
        val r = Reanchorer.reanchor(snippet, doc)
        assertEquals(AnchorStatus.MOVED, r.status)
        assertEquals(0, r.anchor.startOffset)
    }

    @Test
    fun snippetAnchorWithUniqueQuoteIsAnchored() {
        val r = Reanchorer.reanchor(TextAnchor(quote = "cloud"), AnnotatableText.of("Move to the cloud now."))
        assertEquals(AnchorStatus.ANCHORED, r.status)
        assertEquals(12, r.anchor.startOffset)
    }

    @Test
    fun fuzzyKeepsTheStoredQuoteAndReportsTheMatch() {
        val anchor = anchorFor("We need continuous monitoring of all systems.", "continuous monitoring of all systems")
        val r = Reanchorer.reanchor(anchor, AnnotatableText.of("We need continuous monitoring of the systems."))
        assertEquals("continuous monitoring of all systems", r.anchor.quote)
        assertEquals("continuous monitoring of the systems", r.matchedText)
    }

    @Test
    fun fuzzyCanBeSwitchedOffAndThenOrphans() {
        val anchor = anchorFor("Contractor shall provide cybersecurity support.", "cybersecurity support")
        val r = Reanchorer.reanchor(anchor, AnnotatableText.of("Contractor shall provide cyber security support."), fuzzy = false)
        assertEquals(AnchorStatus.ORPHANED, r.status)
    }

    @Test
    fun fuzzyIsSkippedForQuotesOverFiveHundredChars() {
        val long = "alpha bravo charlie delta echo ".repeat(20).trim() // > 500
        assertTrue(long.length > Reanchorer.MAX_FUZZY_QUOTE)
        val anchor = TextAnchor.of(AnnotatableText.of(long), 0, long.length)
        val r = Reanchorer.reanchor(anchor, AnnotatableText.of(long.replace("echo", "ecko")))
        assertEquals(AnchorStatus.ORPHANED, r.status)
    }

    @Test
    fun blankQuoteOrphans() {
        val r = Reanchorer.reanchor(TextAnchor(quote = "  "), AnnotatableText.of("anything"))
        assertEquals(AnchorStatus.ORPHANED, r.status)
    }

    @Test
    fun needsReanchorComparesHashes() {
        val text = AnnotatableText.of("Army seeks cloud migration support.")
        val anchor = TextAnchor.of(text, 11, 25)
        assertFalse(Reanchorer.needsReanchor(anchor, text))
        assertTrue(Reanchorer.needsReanchor(anchor, AnnotatableText.of("Different text entirely.")))
    }

    @Test
    fun anchorOfCapturesSixtyFourCharsOfContextAtMost() {
        val text = AnnotatableText.of("x".repeat(100) + "TARGET" + "y".repeat(100))
        val a = TextAnchor.of(text, 100, 106)
        assertEquals("x".repeat(64), a.prefix)
        assertEquals("y".repeat(64), a.suffix)
        assertEquals("TARGET", a.quote)
        val edge = TextAnchor.of(AnnotatableText.of("TARGET tail"), 0, 6)
        assertEquals("", edge.prefix)
    }

    @Test
    fun htmlSourceTextAnchorsAgainstNormalizedText() {
        // Offsets are over AnnotatableText, so markup in the raw description never shifts them.
        val raw = "<p>Army seeks <b>cloud</b> migration support.</p>"
        val text = AnnotatableText.of(raw)
        val a = TextAnchor.of(text, text.text.indexOf("cloud migration"), text.text.indexOf("cloud migration") + 15)
        val repaired = AnnotatableText.of("<div>Repaired: Army seeks cloud migration support.</div>")
        val r = Reanchorer.reanchor(a, repaired)
        assertEquals("cloud migration", repaired.text.substring(r.anchor.startOffset!!, r.anchor.endOffset!!))
    }

    @Test
    fun fuzzyFallsBackToWholeTextWhenTheSpanMovedFarOutsideTheWindow() {
        val preamble = "Long preamble about unrelated matters. ".repeat(40)
        val before = preamble + "Contractor shall provide cybersecurity support."
        val anchor = anchorFor(before, "cybersecurity support")
        val r = Reanchorer.reanchor(anchor, AnnotatableText.of("Contractor shall provide cyber security support."))
        assertEquals(AnchorStatus.MOVED, r.status)
        assertEquals(ReanchorMethod.FUZZY, r.method)
        assertEquals("cyber security support", r.matchedText)
    }

    private fun filler(chars: Int): String {
        val sb = StringBuilder(chars + 20)
        var i = 0
        while (sb.length < chars) sb.append("lorem").append(i++).append(' ')
        return sb.toString()
    }

    @Test
    fun wholeTextFuzzyFallbackIsCappedOnLongText() {
        val quote = "The contractor shall provide continuous monitoring of all enterprise systems and report weekly."
        val reworded = "The contractor shall provide continuous monitoring of all enterprise systems and report daily."
        val before = AnnotatableText.of(quote + " " + filler(200_000))
        val anchor = TextAnchor.of(before, 0, quote.length)
        // The reworded sentence now sits ~150k chars from the old offset: outside the hinted window.
        val after = AnnotatableText.of(filler(150_000) + reworded + " " + filler(50_000))
        assertTrue(quote.length.toLong() * after.text.length > Reanchorer.MAX_WHOLE_TEXT_FUZZY_CELLS)
        val started = System.nanoTime()
        val r = Reanchorer.reanchor(anchor, after)
        val ms = (System.nanoTime() - started) / 1_000_000
        assertEquals(AnchorStatus.ORPHANED, r.status)
        assertEquals(ReanchorMethod.NONE, r.method)
        assertTrue(ms < 2_000, "capped fallback took ${ms}ms")
    }

    @Test
    fun wholeTextFuzzyFallbackStillRunsWithinTheBudget() {
        val quote = "The contractor shall provide continuous monitoring of all enterprise systems and report weekly."
        val reworded = "The contractor shall provide continuous monitoring of all enterprise systems and report daily."
        val before = AnnotatableText.of(quote + " " + filler(5_000))
        val anchor = TextAnchor.of(before, 0, quote.length)
        val after = AnnotatableText.of(filler(4_000) + reworded + " " + filler(1_000))
        assertTrue(quote.length.toLong() * after.text.length <= Reanchorer.MAX_WHOLE_TEXT_FUZZY_CELLS)
        val r = Reanchorer.reanchor(anchor, after)
        assertEquals(AnchorStatus.MOVED, r.status)
        assertEquals(ReanchorMethod.FUZZY, r.method)
    }
}
