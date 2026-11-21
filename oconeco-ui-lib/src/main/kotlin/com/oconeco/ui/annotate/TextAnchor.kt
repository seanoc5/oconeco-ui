package com.oconeco.ui.annotate

/** Where an anchor stands against the current document text (text-annotations design §3, §4.2). */
enum class AnchorStatus { ANCHORED, MOVED, ORPHANED }

/**
 * A W3C-style text quote selector (design §4): the exact [quote], up to [CONTEXT_LENGTH] chars of
 * [prefix] and [suffix], an approximate offset pair, and the [textHash] of the text it was made against.
 * Offsets index into [AnnotatableText.text] and are only a hint; null when picked from a snippet.
 *
 * Pure Kotlin, no app types.
 */
data class TextAnchor(val quote: String, val prefix: String = "", val suffix: String = "", val startOffset: Int? = null, val endOffset: Int? = null, val textHash: String = "") {
    companion object {
        const val CONTEXT_LENGTH = 64
        const val MAX_QUOTE_LENGTH = 2000

        /** Builds the anchor for `text[start, end)`, taking prefix/suffix from [text]. */
        fun of(text: AnnotatableText, start: Int, end: Int): TextAnchor {
            require(start in 0 until end && end <= text.length) { "span [$start,$end) is outside text of length ${text.length}" }
            val t = text.text
            return TextAnchor(
                quote = t.substring(start, end),
                prefix = t.substring(maxOf(0, start - CONTEXT_LENGTH), start),
                suffix = t.substring(end, minOf(t.length, end + CONTEXT_LENGTH)),
                startOffset = start,
                endOffset = end,
                textHash = text.hash,
            )
        }
    }
}
