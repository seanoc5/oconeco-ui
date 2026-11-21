package com.oconeco.ui.annotate

import java.security.MessageDigest

/**
 * The one definition of "the text" an annotation anchors to (text-annotations design §4.1, seanoc5/SAMlytics#831).
 *
 * The browser selects in rendered text and the server re-anchors on the same text, so both sides must
 * agree on it: HTML tags stripped (block tags become a space, script/style/comment content dropped),
 * entities decoded once, every run of whitespace (including no-break and zero-width spaces) collapsed
 * to one space, ends trimmed. One rule for descriptions and attachment chunks alike.
 *
 * Pure Kotlin: no Spring, no app types.
 */
class AnnotatableText private constructor(val text: String) {

    /** 16 hex chars of SHA-256 over [text]; stored as `text_hash` to detect that a document changed. */
    val hash: String by lazy(LazyThreadSafetyMode.PUBLICATION) { hashOf(text) }

    val length: Int get() = text.length

    override fun equals(other: Any?) = other is AnnotatableText && other.text == text
    override fun hashCode() = text.hashCode()
    override fun toString() = "AnnotatableText(length=${text.length}, hash=$hash)"

    companion object {
        private val DROPPED_BLOCKS = Regex("<(script|style)\\b[^>]*>.*?</\\1\\s*>", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
        private val COMMENTS = Regex("<!--.*?-->", RegexOption.DOT_MATCHES_ALL)
        private val BLOCK_TAGS = Regex(
            "</?(p|br|div|li|ul|ol|tr|td|th|table|h[1-6]|blockquote|section|article|header|footer|pre|hr)\\b[^>]*>",
            RegexOption.IGNORE_CASE,
        )

        /** Only things that look like tags, so plain text such as "a < b" survives. */
        private val ANY_TAG = Regex("</?[A-Za-z][^>]*>|<![A-Za-z][^>]*>")
        private val ENTITY = Regex("&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,9});")
        private val WHITESPACE = Regex("[\\s\\u00A0\\u200B\\u200C\\u200D\\u2060\\uFEFF]+")

        private val NAMED = mapOf(
            "amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ",
            "ndash" to "–", "mdash" to "—", "lsquo" to "‘", "rsquo" to "’",
            "ldquo" to "“", "rdquo" to "”", "hellip" to "…", "bull" to "•",
            "copy" to "©", "reg" to "®", "trade" to "™", "middot" to "·",
        )

        /** Normalizes [document] (HTML or plain, null counts as empty). */
        fun of(document: String?): AnnotatableText {
            if (document.isNullOrEmpty()) return AnnotatableText("")
            var s = document
            if (s.indexOf('<') >= 0) {
                s = DROPPED_BLOCKS.replace(s, " ")
                s = COMMENTS.replace(s, " ")
                s = BLOCK_TAGS.replace(s, " ")
                s = ANY_TAG.replace(s, "")
            }
            if (s.indexOf('&') >= 0) s = ENTITY.replace(s) { decode(it) }
            return AnnotatableText(WHITESPACE.replace(s, " ").trim())
        }

        private fun decode(m: MatchResult): String {
            val body = m.groupValues[1]
            if (body[0] != '#') return NAMED[body] ?: NAMED[body.lowercase()] ?: m.value
            val cp = if (body[1] == 'x' || body[1] == 'X') body.substring(2).toIntOrNull(16) else body.substring(1).toIntOrNull()
            return if (cp == null || cp == 0 || cp > 0x10FFFF || cp in 0xD800..0xDFFF) m.value else String(Character.toChars(cp))
        }

        fun hashOf(text: String): String {
            val digest = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
            return digest.take(8).joinToString("") { "%02x".format(it) }
        }
    }
}
