package com.oconeco.ui.annotate

import kotlin.math.abs

/** Which §4.2 step settled the anchor. */
enum class ReanchorMethod { CONTEXT, UNIQUE_QUOTE, NEAREST_QUOTE, FUZZY, NONE }

/**
 * Outcome of [Reanchorer.reanchor]. [anchor] is refreshed (offsets, context, hash) unless [status] is
 * ORPHANED, where the original anchor is returned untouched. [matchedText] is the text actually found
 * (differs from `anchor.quote` only for FUZZY).
 */
data class ReanchorResult(val status: AnchorStatus, val anchor: TextAnchor, val method: ReanchorMethod, val matchedText: String? = null)

/**
 * Re-finds an annotation's span after the document text changed (text-annotations design §4.2, seanoc5/SAMlytics#831).
 * Steps, stopping at the first that succeeds:
 *  1. exact prefix+quote+suffix: ANCHORED (nearest the old offset if repeated);
 *  2. exact quote found once: ANCHORED;
 *  3. exact quote found several times: nearest the old offset (first when there is none), MOVED;
 *  4. fuzzy match (similarity >= [MIN_SIMILARITY], quotes up to [MAX_FUZZY_QUOTE] chars), MOVED;
 *  5. nothing: ORPHANED.
 *
 * Callers compare [TextAnchor.textHash] with [AnnotatableText.hash] first and skip this when equal.
 * Pure Kotlin, no app types.
 */
object Reanchorer {
    const val MIN_SIMILARITY = 0.85
    const val MAX_FUZZY_QUOTE = 500

    /**
     * Cost bound for the whole-text fuzzy fallback (seanoc5/SAMlytics#841): it runs only when
     * quote length * text length <= this many DP cells (about 50 ms), e.g. a 500-char quote in a
     * 10k-char text or a 100-char quote in 50k. Beyond it the anchor is ORPHANED. The hinted
     * window search is already bounded by its window size and is not affected.
     */
    const val MAX_WHOLE_TEXT_FUZZY_CELLS = 5_000_000L

    /** Extra characters searched either side of the old span for fuzzy matching. */
    private const val FUZZY_SLACK = 400

    fun needsReanchor(anchor: TextAnchor, text: AnnotatableText) = anchor.textHash != text.hash

    fun reanchor(anchor: TextAnchor, text: AnnotatableText, fuzzy: Boolean = true): ReanchorResult {
        val t = text.text
        val quote = anchor.quote
        val orphan = ReanchorResult(AnchorStatus.ORPHANED, anchor, ReanchorMethod.NONE)
        if (quote.isBlank() || t.isEmpty()) return orphan
        val hint = anchor.startOffset

        // 1. full context
        val hasContext = anchor.prefix.isNotEmpty() || anchor.suffix.isNotEmpty()
        val withContext = if (hasContext) occurrences(t, anchor.prefix + quote + anchor.suffix) else emptyList()
        if (withContext.isNotEmpty()) {
            val start = nearest(withContext, hint?.plus(-anchor.prefix.length)) + anchor.prefix.length
            return found(text, start, start + quote.length, AnchorStatus.ANCHORED, ReanchorMethod.CONTEXT)
        }

        // 2 + 3. quote alone
        val hits = occurrences(t, quote)
        if (hits.size == 1) return found(text, hits[0], hits[0] + quote.length, AnchorStatus.ANCHORED, ReanchorMethod.UNIQUE_QUOTE)
        if (hits.size > 1) {
            val start = nearest(hits, hint)
            return found(text, start, start + quote.length, AnchorStatus.MOVED, ReanchorMethod.NEAREST_QUOTE)
        }

        // 4. fuzzy
        if (fuzzy && quote.length <= MAX_FUZZY_QUOTE) {
            // The whole-text fallback costs quote.length * text.length DP cells; past the budget, orphan instead.
            val wholeTextAffordable = quote.length.toLong() * t.length <= MAX_WHOLE_TEXT_FUZZY_CELLS
            (fuzzyFind(t, quote, hint, anchor.endOffset) ?: hint?.takeIf { wholeTextAffordable }?.let { fuzzyFind(t, quote, null, null) })?.let { (s, e) ->
                return found(text, s, e, AnchorStatus.MOVED, ReanchorMethod.FUZZY, keepQuote = quote)
            }
        }
        return orphan
    }

    private fun found(text: AnnotatableText, start: Int, end: Int, status: AnchorStatus, method: ReanchorMethod, keepQuote: String? = null): ReanchorResult {
        val span = TextAnchor.of(text, start, end)
        // Fuzzy: keep the stored quote (term_norm derives from it); the match is reported separately.
        val anchor = if (keepQuote != null) span.copy(quote = keepQuote) else span
        return ReanchorResult(status, anchor, method, matchedText = span.quote)
    }

    private fun occurrences(text: String, needle: String): List<Int> {
        if (needle.isEmpty()) return emptyList()
        val out = ArrayList<Int>()
        var i = text.indexOf(needle)
        while (i >= 0) {
            out += i
            i = text.indexOf(needle, i + 1)
        }
        return out
    }

    /** The candidate nearest [hint]; the first one when there is no hint. Ties go to the earlier. */
    private fun nearest(candidates: List<Int>, hint: Int?): Int = if (hint == null) candidates.first() else candidates.minBy { abs(it - hint) }

    /**
     * Approximate substring search (Sellers' edit-distance DP with the match start carried along).
     * Searches a window around the old span, or the whole text when there is no hint. Returns the
     * `[start, end)` of the best match with similarity >= [MIN_SIMILARITY], ties to the nearest the hint.
     */
    private fun fuzzyFind(t: String, quote: String, hintStart: Int?, hintEnd: Int?): Pair<Int, Int>? {
        val n = quote.length
        val winStart: Int
        val winEnd: Int
        if (hintStart == null) {
            winStart = 0
            winEnd = t.length
        } else {
            winStart = maxOf(0, hintStart - FUZZY_SLACK)
            winEnd = minOf(t.length, (hintEnd ?: (hintStart + n)) + FUZZY_SLACK + n / 2)
        }
        if (winEnd - winStart < n / 2) return null
        val w = winEnd - winStart

        var prevD = IntArray(w + 1)
        var prevS = IntArray(w + 1) { it }
        var curD = IntArray(w + 1)
        var curS = IntArray(w + 1)
        for (i in 1..n) {
            curD[0] = i
            curS[0] = 0
            val qc = quote[i - 1]
            for (j in 1..w) {
                val sub = prevD[j - 1] + if (t[winStart + j - 1] == qc) 0 else 1
                val del = prevD[j] + 1
                val ins = curD[j - 1] + 1
                var best = sub
                var from = prevS[j - 1]
                if (del < best) {
                    best = del
                    from = prevS[j]
                }
                if (ins < best) {
                    best = ins
                    from = curS[j - 1]
                }
                curD[j] = best
                curS[j] = from
            }
            val td = prevD
            prevD = curD
            curD = td
            val ts = prevS
            prevS = curS
            curS = ts
        }
        // prevD/prevS now hold row n.
        var bestEnd = -1
        var bestScore = Double.NEGATIVE_INFINITY
        var bestDist = Int.MAX_VALUE
        for (j in 1..w) {
            val s = prevS[j]
            val len = j - s
            if (len <= 0) continue
            val sim = 1.0 - prevD[j].toDouble() / maxOf(n, len)
            if (sim < MIN_SIMILARITY) continue
            val closeness = if (hintStart == null) 0 else -abs(winStart + s - hintStart)
            // prefer fewer edits, then nearer the old offset
            val score = -prevD[j] * 1_000_000.0 + closeness
            if (score > bestScore) {
                bestScore = score
                bestEnd = j
                bestDist = prevD[j]
            }
        }
        if (bestEnd < 0 || bestDist == Int.MAX_VALUE) return null
        return (winStart + prevS[bestEnd]) to (winStart + bestEnd)
    }
}
