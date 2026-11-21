package com.oconeco.ui.annotate

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.Arguments
import org.junit.jupiter.params.provider.MethodSource
import java.util.stream.Stream

class AnnotatableTextTest {

    companion object {

        @JvmStatic
        fun sourceSamples(): Stream<Arguments> = Stream.of(
            // CSV import: plain text with hard wraps
            Arguments.of("csv plain", "The Army seeks cloud\nmigration support for R&D systems."),
            // public-detail endpoint: HTML with entities
            Arguments.of("public detail html", "<p>The Army seeks cloud migration support for R&amp;D&nbsp;systems.</p>"),
            // official API: HTML with line breaks and inline markup
            Arguments.of("official api html", "<div>The Army seeks <strong>cloud</strong><br>migration support for R&#38;D systems.</div>"),
        )

        @JvmStatic
        fun cases(): Stream<Arguments> = Stream.of(
            Arguments.of("plain text", "Cloud  migration\n services", "Cloud migration services"),
            Arguments.of("null", null, ""),
            Arguments.of("blank", "  \n\t ", ""),
            Arguments.of("html paragraphs", "<p>Scope of work</p><p>Phase&nbsp;one</p>", "Scope of work Phase one"),
            Arguments.of("br and li split words", "a<br/>b<ul><li>c</li><li>d</li></ul>", "a b c d"),
            Arguments.of("inline tags join", "cloud <b>mi</b>gration", "cloud migration"),
            Arguments.of("script and style dropped", "x<style>p{color:red}</style><script>var a=1<2;</script>y", "x y"),
            Arguments.of("comment dropped", "a<!-- hidden -->b", "a b"),
            Arguments.of("entities decoded", "R&amp;D &quot;AI&quot; &#169; &#x2014; &ndash;", "R&D \"AI\" © — –"),
            Arguments.of("decoded once only", "&amp;lt;b&amp;gt;", "&lt;b&gt;"),
            Arguments.of("escaped tag is text", "use &lt;b&gt; tags", "use <b> tags"),
            Arguments.of("bare less-than survives", "if a < b and c > d", "if a < b and c > d"),
            Arguments.of("unknown entity kept", "AT&T &bogus; ok", "AT&T &bogus; ok"),
            Arguments.of("zero width and nbsp", "a ​b", "a b"),
            Arguments.of("bad numeric entity kept", "&#0; &#1114112;", "&#0; &#1114112;"),
        )
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("cases")
    fun normalizes(@Suppress("UNUSED_PARAMETER") name: String, input: String?, expected: String) {
        assertEquals(expected, AnnotatableText.of(input).text)
    }

    @ParameterizedTest(name = "idempotent: {0}")
    @MethodSource("cases")
    fun normalizingTwiceChangesNothing(@Suppress("UNUSED_PARAMETER") name: String, input: String?, @Suppress("UNUSED_PARAMETER") expected: String) {
        val once = AnnotatableText.of(input)
        // Decoded "&lt;" would be re-read as markup, so idempotence is only claimed for markup-free output.
        if (!once.text.contains(Regex("</?[A-Za-z]")) && !once.text.contains(Regex("&[#A-Za-z0-9]+;"))) {
            assertEquals(once, AnnotatableText.of(once.text))
        }
    }

    @ParameterizedTest(name = "same rule for sources: {0}")
    @MethodSource("sourceSamples")
    fun csvPublicDetailAndOfficialApiShapesAgree(@Suppress("UNUSED_PARAMETER") name: String, raw: String) {
        assertEquals("The Army seeks cloud migration support for R&D systems.", AnnotatableText.of(raw).text)
    }

    @org.junit.jupiter.api.Test
    fun hashIsSixteenHexAndTracksText() {
        val a = AnnotatableText.of("one two")
        assertEquals(16, a.hash.length)
        assertEquals(a.hash, AnnotatableText.of("<p>one   two</p>").hash)
        assertNotEquals(a.hash, AnnotatableText.of("one three").hash)
    }
}
