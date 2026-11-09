package com.oconeco.ui.theme

import kotlin.math.pow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Parses the shipped `themes.css` and checks, for EVERY theme in it (supported and experimental),
 * that all tokens exist and every text/background pair reaches 4.5:1 (policy section 3, issue #7).
 * The reader handles only what themes.css uses: comma selector lists and `--name: #rrggbb;`.
 */
class ThemesCssContrastTest {
    private val css: String = checkNotNull(javaClass.getResource("/static/oconeco/css/themes.css")) {
        "themes.css missing from the lib's resources"
    }.readText()

    /** theme id -> token name (without --) -> hex, merging every block that selects the theme. */
    private val themes: Map<String, Map<String, String>> = parse(css)

    private fun parse(source: String): Map<String, Map<String, String>> {
        val noComments = source.replace(Regex("/\\*.*?\\*/", RegexOption.DOT_MATCHES_ALL), "")
        val out = linkedMapOf<String, MutableMap<String, String>>()
        // Skip at-rule blocks (@theme inline { ... }) by only matching [data-theme] selector lists.
        val block = Regex("((?:\\[data-theme=\"[a-z0-9-]+\"\\]\\s*,?\\s*)+)\\{([^}]*)\\}")
        for (m in block.findAll(noComments)) {
            val ids = Regex("data-theme=\"([a-z0-9-]+)\"").findAll(m.groupValues[1]).map { it.groupValues[1] }.toList()
            val decls = Regex("--([a-z0-9-]+)\\s*:\\s*([^;]+);").findAll(m.groupValues[2])
                .associate { it.groupValues[1] to it.groupValues[2].trim() }
            for (id in ids) {
                val tokens = out.getOrPut(id) { linkedMapOf() }
                for ((k, v) in decls) {
                    assertTrue(Regex("#[0-9A-Fa-f]{6}").matches(v), "theme $id --$k must be a #rrggbb hex, was '$v'")
                    tokens[k] = v.uppercase()
                }
            }
        }
        return out
    }

    private fun channel(c: Int): Double {
        val s = c / 255.0
        return if (s <= 0.03928) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
    }

    private fun luminance(hex: String): Double {
        val r = hex.substring(1, 3).toInt(16)
        val g = hex.substring(3, 5).toInt(16)
        val b = hex.substring(5, 7).toInt(16)
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }

    private fun ratio(a: String, b: String): Double {
        val (hi, lo) = listOf(luminance(a), luminance(b)).sortedDescending()
        return (hi + 0.05) / (lo + 0.05)
    }

    /** Every token each theme must define. */
    private val requiredTokens = listOf(
        "page", "surface", "surface-2", "band", "line", "line-strong",
        "ink", "ink-muted", "label", "link",
        "accent", "accent-ink", "accent-soft",
        "ok", "warn", "bad", "ok-soft", "warn-soft", "bad-soft",
        "sidebar-bg", "sidebar-hover", "sidebar-ink", "sidebar-muted", "sidebar-active-bg", "sidebar-active-ink",
        "header-bg", "header-ink", "header-muted",
        "stripe-1", "stripe-2", "stripe-3",
    )

    /** Text token to the backgrounds it is drawn on. */
    private val pairs: List<Pair<String, String>> = listOf(
        "ink" to "page", "ink" to "surface", "ink" to "surface-2", "ink" to "band", "ink" to "accent-soft",
        "ink-muted" to "page", "ink-muted" to "surface", "ink-muted" to "surface-2", "ink-muted" to "band",
        "label" to "page", "label" to "surface", "label" to "band",
        "link" to "page", "link" to "surface", "link" to "surface-2",
        "accent" to "page", "accent" to "surface", "accent" to "surface-2", "accent" to "band", "accent" to "accent-soft",
        "link" to "band", "link" to "accent-soft", "ink-muted" to "accent-soft",
        "accent-ink" to "accent",
        "ok" to "page", "ok" to "surface", "ok" to "ok-soft",
        "warn" to "page", "warn" to "surface", "warn" to "warn-soft",
        "bad" to "page", "bad" to "surface", "bad" to "bad-soft",
        "sidebar-ink" to "sidebar-bg", "sidebar-ink" to "sidebar-hover", "sidebar-muted" to "sidebar-bg",
        "sidebar-active-ink" to "sidebar-active-bg",
        "header-ink" to "header-bg", "header-muted" to "header-bg",
    ).map { it.first to it.second }

    @Test
    fun `themes css defines exactly the themes in the Kotlin list`() {
        assertEquals(OconEcoThemes.ALL.map { it.id }.sorted(), themes.keys.sorted())
    }

    @Test
    fun `every theme defines every token`() {
        for ((id, tokens) in themes) {
            val missing = requiredTokens.filter { it !in tokens }
            assertTrue(missing.isEmpty(), "theme $id lacks tokens: $missing")
        }
    }

    @Test
    fun `every text and background pair in every theme reaches 4_5 to 1`() {
        val failures = mutableListOf<String>()
        for ((id, tokens) in themes) {
            for ((fg, bg) in pairs) {
                val f = tokens[fg] ?: continue
                val b = tokens[bg] ?: continue
                val r = ratio(f, b)
                if (r < 4.5) failures += "%s: --%s %s on --%s %s = %.2f:1".format(id, fg, f, bg, b, r)
            }
        }
        assertTrue(failures.isEmpty(), "contrast below 4.5:1:\n" + failures.joinToString("\n"))
    }

    @Test
    fun `the dark flag matches the page lightness`() {
        for (t in OconEcoThemes.ALL) {
            val pageDark = luminance(themes.getValue(t.id).getValue("page")) < 0.2
            assertEquals(t.dark, pageDark, "theme ${t.id}: dark=${t.dark} but page is ${if (pageDark) "dark" else "light"}")
        }
    }

    @Test
    fun `the at-theme mapping covers every token`() {
        for (token in requiredTokens) {
            assertTrue("--color-$token: var(--$token);" in css, "@theme inline lacks a mapping for --$token")
        }
    }
}
