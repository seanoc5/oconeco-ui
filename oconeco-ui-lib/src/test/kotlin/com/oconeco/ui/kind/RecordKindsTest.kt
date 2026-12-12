package com.oconeco.ui.kind

import com.oconeco.ui.kind.RecordKinds.Family
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The shared record-kind map (issue #234, #257): 16 kinds in two families, aliases, neutral fallback. */
class RecordKindsTest {
    @Test
    fun `sixteen kinds, eight places then eight content`() {
        assertEquals(16, RecordKinds.MAP.size)
        assertEquals(
            listOf("forum", "corpus", "topic", "hierarchy", "desk", "collection", "vocabulary", "screen"),
            RecordKinds.MAP.values.filter { it.family == Family.PLACE }.map { it.key },
        )
        assertEquals(
            listOf("document", "question", "answer", "comment", "item", "concept", "term", "web"),
            RecordKinds.MAP.values.filter { it.family == Family.CONTENT }.map { it.key },
        )
        assertEquals(RecordKinds.MAP.keys.toList(), RecordKinds.MAP.values.map { it.key })
    }

    @Test
    fun `every kind has its own icon, so two kinds never share a glyph`() {
        assertEquals(16, RecordKinds.MAP.values.map { it.icon }.toSet().size)
    }

    @Test
    fun `web does not borrow the public-visibility globe`() {
        assertTrue(RecordKinds.MAP.getValue("web").icon != "globe")
    }

    @Test
    fun `keys match case-insensitively with spaces and dashes folded`() {
        assertEquals("concept", RecordKinds.forKey("Concept Node").key)
        assertEquals("hierarchy", RecordKinds.forKey("concept-hierarchy").key)
        assertEquals("desk", RecordKinds.forKey("SWARM_DESK").key)
        assertEquals("screen", RecordKinds.forKey("page").key)
        assertEquals("screen", RecordKinds.forKey("PAGE").key)
        assertEquals("forum", RecordKinds.forKey("  Forum ").key)
    }

    @Test
    fun `an app alias maps its own key to a kind and wins over the built-ins`() {
        assertEquals("item", RecordKinds.forKey("task", mapOf("task" to "item")).key)
        assertEquals("item", RecordKinds.forKey("Task", mapOf("TASK" to "Item")).key)
        assertEquals("term", RecordKinds.forKey("concept_node", mapOf("concept_node" to "term")).key)
    }

    @Test
    fun `an unknown key is a neutral chip with its raw name, never blank`() {
        val k = RecordKinds.forKey("Podcast")
        assertFalse(k.known)
        assertEquals(Family.NEUTRAL, k.family)
        assertEquals("Podcast", k.label)
        assertEquals("dot", k.icon)
        assertEquals("type-other", k.colorToken)
        assertEquals("Other", RecordKinds.forKey(null).label)
    }

    @Test
    fun `an alias to a kind that does not exist falls back to neutral`() {
        assertFalse(RecordKinds.forKey("task", mapOf("task" to "nonsense")).known)
    }

    @Test
    fun `tokens are the kind pair for every kind`() {
        assertTrue(RecordKinds.TOKENS.containsAll(listOf("kind-forum", "kind-forum-bg", "kind-web", "kind-web-bg")))
        assertEquals(32, RecordKinds.TOKENS.size)
    }
}
