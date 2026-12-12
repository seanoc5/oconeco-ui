package com.oconeco.ui.kind

/**
 * The shared record-kind map (issue #234): one colour pair (`--kind-<key>` text and `--kind-<key>-bg`
 * fill, defined in every theme of `themes.css`) and one icon (an `oconeco/entity-icons` name) per kind
 * of record an app lists, so a forum, a question or a term looks the same in the command palette, a badge,
 * a table cell and a link. The mirror for client code is `static/oconeco/js/type-chip.js`; a node test
 * keeps the two maps in step.
 *
 * Two families read apart without a header: PLACE (containers you go to; cool blue/teal hues, square-ish
 * chips) and CONTENT (what you read or work on; warm hues, pill chips). Colour is never the only signal:
 * every chip also has an icon and the label (visible, or in a hover card / sr-only text).
 *
 * These are record kinds, not content types: `ContentTypeGlyphs` (`--type-*`) colours what a document is
 * (a PDF, an email); this colours what a record is (a forum, a term).
 *
 * The kind list is the lib's; the *names* are the app's. An app maps its own `type` keys to a kind with
 * [forKey]'s `aliases`; an unmapped key gets a neutral chip labelled with its raw name, never blank.
 */
object RecordKinds {
    enum class Family(val key: String) { PLACE("place"), CONTENT("content"), NEUTRAL("neutral") }

    data class Kind(
        val key: String,
        val label: String,
        val family: Family,
        /** `oconeco/entity-icons` name. */
        val icon: String,
        /** False for the neutral fallback of an unmapped key. */
        val known: Boolean = true,
    ) {
        /** Theme token (without `--`) for the text/icon colour; the neutral fallback reuses `type-other`. */
        val colorToken: String get() = if (known) "kind-$key" else "type-other"
        val fillToken: String get() = if (known) "kind-$key-bg" else "band"
    }

    private fun k(key: String, label: String, family: Family, icon: String) = key to Kind(key, label, family, icon)

    /** Places (containers) first, then Content; the order is the order the ui-kit shows them. */
    val MAP: Map<String, Kind> = linkedMapOf(
        k("forum", "Forum", Family.PLACE, "forum"),
        k("corpus", "Corpus", Family.PLACE, "corpus"),
        k("topic", "Topic", Family.PLACE, "topic"),
        k("hierarchy", "Concept hierarchy", Family.PLACE, "hierarchy"),
        k("desk", "Swarm desk", Family.PLACE, "desk"),
        k("collection", "Collection", Family.PLACE, "collection"),
        k("vocabulary", "Vocabulary", Family.PLACE, "vocabulary"),
        k("screen", "Screen", Family.PLACE, "screen"),
        k("document", "Document", Family.CONTENT, "document"),
        k("question", "Question", Family.CONTENT, "question"),
        k("answer", "Answer", Family.CONTENT, "answer"),
        k("comment", "Comment", Family.CONTENT, "comment"),
        k("item", "Item", Family.CONTENT, "item"),
        k("concept", "Concept node", Family.CONTENT, "concept"),
        k("term", "Term", Family.CONTENT, "term"),
        k("web", "Web", Family.CONTENT, "web"),
    )

    /** Spellings corpusminder and other apps already send, so most callers need no aliases of their own. */
    private val BUILT_IN_ALIASES: Map<String, String> = mapOf(
        "concept_node" to "concept",
        "concept_hierarchy" to "hierarchy",
        "swarm_desk" to "desk",
        "web_result" to "web",
        "documents" to "document",
        "page" to "screen",
    )

    /** Every `--kind-*` token the map uses (text and fill); each theme must define all of them. */
    val TOKENS: Set<String> = MAP.values.flatMap { listOf(it.colorToken, it.fillToken) }.toSet()

    /** Lower-case, runs of anything but letters and digits folded to `_` (`Concept node` is `concept_node`). */
    fun normalize(key: String?): String = key.orEmpty().trim().lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_')

    /**
     * The kind for an app's [key]. [aliases] maps an app's own key (normalized the same way) to a lib kind key,
     * e.g. `mapOf("task" to "item", "swarm_thread" to "topic")`; it wins over the built-in spellings. An unknown
     * key yields a neutral kind labelled with the raw name.
     */
    @JvmOverloads
    fun forKey(key: String?, aliases: Map<String, String> = emptyMap()): Kind {
        val raw = key.orEmpty().trim()
        val n = normalize(raw)
        val folded = aliases.mapKeys { normalize(it.key) }
        val target = folded[n] ?: BUILT_IN_ALIASES[n] ?: n
        return MAP[normalize(target)] ?: Kind(n.ifEmpty { "other" }, raw.ifEmpty { "Other" }, Family.NEUTRAL, "dot", known = false)
    }
}
