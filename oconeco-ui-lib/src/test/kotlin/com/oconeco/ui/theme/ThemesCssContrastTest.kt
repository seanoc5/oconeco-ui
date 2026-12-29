package com.oconeco.ui.theme

import com.oconeco.ui.kind.RecordKinds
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

    /** theme id -> declared `color-scheme` value (`light` or `dark`), merging across blocks. */
    private val colorSchemes: Map<String, String> = parseColorSchemes(css)

    private fun parseColorSchemes(source: String): Map<String, String> {
        val noComments = source.replace(Regex("/\\*.*?\\*/", RegexOption.DOT_MATCHES_ALL), "")
        val out = linkedMapOf<String, String>()
        val block = Regex("((?:\\[data-theme=\"[a-z0-9-]+\"\\]\\s*,?\\s*)+)\\{([^}]*)\\}")
        val schemeRe = Regex("(?:^|[;\\s])color-scheme\\s*:\\s*([^;]+);")
        for (m in block.findAll(noComments)) {
            val ids = Regex("data-theme=\"([a-z0-9-]+)\"").findAll(m.groupValues[1]).map { it.groupValues[1] }.toList()
            val scheme = schemeRe.find(m.groupValues[2])?.groupValues?.get(1)?.trim()?.lowercase() ?: continue
            for (id in ids) out[id] = scheme
        }
        return out
    }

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
        "page", "surface", "surface-2", "band", "line", "line-strong", "hairline",
        "ink", "ink-muted", "label", "link",
        "accent", "accent-ink", "accent-soft", "accent-text",
        "row-hover", "row-selected",
        "ok", "warn", "bad", "ok-soft", "warn-soft", "bad-soft", "vis-private",
        "owner-human", "owner-bot", "owner-shared",
        "type-webpage", "type-article", "type-pdf", "type-video", "type-email", "type-github", "type-note", "type-other",
        "type-document", "type-blog", "type-forum", "type-social", "type-image", "type-data", "type-code",
        "sidebar-bg", "sidebar-hover", "sidebar-ink", "sidebar-muted", "sidebar-active-bg", "sidebar-active-ink",
        "header-bg", "header-ink", "header-muted",
        "stripe-1", "stripe-2", "stripe-3",
    ) + RecordKinds.TOKENS.filter { it.startsWith("kind-") }.sorted() // record-kind text + fill pairs (issue #234)

    /**
     * The pairs are DERIVED, not hand-listed, so a new token or background cannot slip past.
     * Every text colour is checked on every surface a page can put text on; status colours also on
     * their own soft fill (and only their own: "ok on warn-soft" never occurs); the menu and
     * header have their own text/background groups.
     */
    private val contentText = listOf("ink", "ink-muted", "label", "link", "accent", "accent-text", "ok", "warn", "bad", "vis-private",
        "owner-human", "owner-bot", "owner-shared",
        "type-webpage", "type-article", "type-pdf", "type-video", "type-email", "type-github", "type-note", "type-other",
        "type-document", "type-blog", "type-forum", "type-social", "type-image", "type-data", "type-code") +
        RecordKinds.MAP.keys.map { "kind-$it" }
    private val contentBackgrounds = listOf("page", "surface", "surface-2", "band", "accent-soft", "row-hover", "row-selected")
    private val statusFills = mapOf("ok" to "ok-soft", "warn" to "warn-soft", "bad" to "bad-soft")

    private val pairs: List<Pair<String, String>> = buildList {
        for (fg in contentText) for (bg in contentBackgrounds) add(fg to bg)
        for ((fg, bg) in statusFills) add(fg to bg)
        add("ink" to "ok-soft"); add("ink" to "warn-soft"); add("ink" to "bad-soft")
        add("accent-ink" to "accent")
        // A record-kind chip draws its text on its own fill (issue #234); the text also reaches 4.5:1 on every page surface above.
        for (k in RecordKinds.MAP.keys) add("kind-$k" to "kind-$k-bg")
        for (fg in listOf("sidebar-ink", "sidebar-muted")) for (bg in listOf("sidebar-bg", "sidebar-hover")) add(fg to bg)
        add("sidebar-active-ink" to "sidebar-active-bg")
        for (fg in listOf("header-ink", "header-muted")) add(fg to "header-bg")
    }

    @Test
    fun `every colour token is either in a checked pair or a documented decoration`() {
        // Borders are gated by tests/colour/theme-borders.test.mjs (issue #207), not by text pairs.
        val decoration = setOf("line", "line-strong", "hairline", "stripe-1", "stripe-2", "stripe-3")
        val covered = pairs.flatMap { listOf(it.first, it.second) }.toSet()
        val loose = requiredTokens.filter { it !in covered && it !in decoration }
        assertTrue(loose.isEmpty(), "tokens in no contrast pair (add a pair or list as decoration): $loose")
    }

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
    fun `every theme declares color-scheme matching its dark flag (issue 332)`() {
        for (t in OconEcoThemes.ALL) {
            val expected = if (t.dark) "dark" else "light"
            assertEquals(
                expected,
                colorSchemes[t.id],
                "theme ${t.id} must declare `color-scheme: $expected;` in themes.css",
            )
        }
    }

    private data class OriginRule(val index: Int, val selectors: List<String>, val hues: Map<String, String>)

    private fun parseDisplayTaxonomyOriginRules(): List<OriginRule> {
        val taxCss = checkNotNull(javaClass.getResource("/static/oconeco/css/display-taxonomy.css")) {
            "display-taxonomy.css missing from the lib's resources"
        }.readText().replace(Regex("/\\*.*?\\*/", RegexOption.DOT_MATCHES_ALL), "")

        val ruleRe = Regex("([^{}@]+)\\{([^}]*)\\}")
        val declRe = Regex("--(oc-origin-(?:source|calculated))\\s*:\\s*(#[0-9A-Fa-f]{6})\\s*;")
        return ruleRe.findAll(taxCss).mapIndexedNotNull { idx, m ->
            val hues = declRe.findAll(m.groupValues[2])
                .associate { it.groupValues[1] to it.groupValues[2].uppercase() }
            if (hues.isEmpty()) null
            else OriginRule(idx, m.groupValues[1].split(",").map { it.trim() }, hues)
        }.toList()
    }

    private fun originHuesFor(rules: List<OriginRule>, selector: String): Map<String, String> = buildMap {
        for (rule in rules) if (selector in rule.selectors) putAll(rule.hues)
    }

    @Test
    fun `display-taxonomy origin hues meet 4_5 to 1 under night and light themes (issue 332)`() {
        val rules = parseDisplayTaxonomyOriginRules()
        val lightHues = originHuesFor(rules, ":root")
        val nightHues = originHuesFor(rules, ":root[data-theme=\"night\"]")
        val originTokens = listOf("oc-origin-source", "oc-origin-calculated")
        for (tok in originTokens) {
            assertTrue(tok in lightHues, "display-taxonomy.css :root must define --$tok")
            assertTrue(tok in nightHues, "display-taxonomy.css must define --$tok for :root[data-theme=\"night\"]")
        }

        fun mixSrgb(fgHex: String, weight: Double, bgHex: String): String {
            fun ch(hex: String, i: Int) = hex.substring(i, i + 2).toInt(16)
            val r = (ch(fgHex, 1) * weight + ch(bgHex, 1) * (1.0 - weight)).toInt().coerceIn(0, 255)
            val g = (ch(fgHex, 3) * weight + ch(bgHex, 3) * (1.0 - weight)).toInt().coerceIn(0, 255)
            val b = (ch(fgHex, 5) * weight + ch(bgHex, 5) * (1.0 - weight)).toInt().coerceIn(0, 255)
            return "#%02X%02X%02X".format(r, g, b)
        }

        val failures = mutableListOf<String>()
        for (t in OconEcoThemes.ALL) {
            val tokens = themes.getValue(t.id)
            val hues = if (t.dark) nightHues else lightHues
            for (tok in originTokens) {
                val hue = hues.getValue(tok)
                for (bgName in listOf("page", "surface", "surface-2", "band")) {
                    val bg = tokens.getValue(bgName)
                    val r = ratio(hue, bg)
                    if (r < 4.5) failures += "%s: --%s %s on --%s %s = %.2f:1 (< 4.5:1)".format(t.id, tok, hue, bgName, bg, r)
                }
                val chipBg = mixSrgb(hue, 0.16, tokens.getValue("surface"))
                val inkRatio = ratio(tokens.getValue("ink"), chipBg)
                if (inkRatio < 4.5) failures += "%s: --ink on 16%% --%s chip tint %s = %.2f:1 (< 4.5:1)".format(t.id, tok, chipBg, inkRatio)
            }
        }
        assertTrue(failures.isEmpty(), "display-taxonomy contrast failures:\n" + failures.joinToString("\n"))
    }

    @Test
    fun `display-taxonomy resets origin hues on every non-dark theme without overriding data-oc-scheme dark (issue 355)`() {
        val rules = parseDisplayTaxonomyOriginRules()
        val originTokens = listOf("oc-origin-source", "oc-origin-calculated")
        val lightHues = originHuesFor(rules, ":root")
        val nightHues = originHuesFor(rules, ":root[data-theme=\"night\"]")

        val darkSchemeRules = rules.filter { "[data-oc-scheme=\"dark\"]" in it.selectors }
        assertTrue(darkSchemeRules.isNotEmpty(), "display-taxonomy.css must define origin hues on [data-oc-scheme=\"dark\"]")
        val darkSchemeHues = originHuesFor(rules, "[data-oc-scheme=\"dark\"]")
        val darkSchemeIndex = darkSchemeRules.maxOf { it.index }
        for (tok in originTokens) {
            assertEquals(
                nightHues.getValue(tok),
                darkSchemeHues[tok],
                "display-taxonomy.css [data-oc-scheme=\"dark\"] must set --$tok to the dark hue",
            )
        }

        for (t in OconEcoThemes.ALL.filter { !it.dark }) {
            val selector = "[data-theme=\"${t.id}\"]"
            val rootSelector = ":root$selector"
            val matchingRules = rules.filter { selector in it.selectors }
            assertTrue(
                matchingRules.isNotEmpty(),
                "display-taxonomy.css must reset origin hues on $selector for nested containers inside a dark page",
            )
            assertTrue(
                rules.none { rootSelector in it.selectors },
                "display-taxonomy.css must not use $rootSelector for light origin hues (higher specificity would override [data-oc-scheme=\"dark\"] on <html>)",
            )
            val themeHues = originHuesFor(rules, selector)
            for (tok in originTokens) {
                assertEquals(
                    lightHues.getValue(tok),
                    themeHues[tok],
                    "display-taxonomy.css $selector must reset --$tok to the light hue",
                )
            }
            val lastResetIndex = matchingRules.maxOf { it.index }
            assertTrue(
                lastResetIndex < darkSchemeIndex,
                "display-taxonomy.css $selector reset must appear before [data-oc-scheme=\"dark\"] so <html data-theme=\"${t.id}\" data-oc-scheme=\"dark\"> keeps dark hues",
            )
        }
    }

    @Test
    fun `the at-theme mapping covers every token`() {
        for (token in requiredTokens) {
            assertTrue("--color-$token: var(--$token);" in css, "@theme inline lacks a mapping for --$token")
        }
    }

    @Test
    fun `every theme defines every token the record-kind map uses (issue 234)`() {
        for ((id, tokens) in themes) {
            val missing = RecordKinds.TOKENS.filter { it.startsWith("kind-") && it !in tokens }
            assertTrue(missing.isEmpty(), "theme $id lacks record-kind tokens: $missing")
        }
    }

    @Test
    fun `every theme defines every token the content-type glyph map uses (issue 179)`() {
        for ((id, tokens) in themes) {
            val missing = com.oconeco.ui.table.ContentTypeGlyphs.TOKENS.filter { it !in tokens }
            assertTrue(missing.isEmpty(), "theme $id lacks content-type tokens: $missing")
        }
    }

    @Test
    fun `every theme defines every token the owner glyph enum uses (issue 305)`() {
        for ((id, tokens) in themes) {
            val missing = com.oconeco.ui.table.OwnerKind.TOKENS.filter { it !in tokens }
            assertTrue(missing.isEmpty(), "theme $id lacks owner tokens: $missing")
        }
    }

    @Test
    fun `active tab fill and text contrast meet UI-GEN-13 across all 9 themes (issue 314)`() {
        assertTrue(themes.size >= 9, "expected at least 9 shared themes, found ${themes.keys}")
        val failures = mutableListOf<String>()
        for ((id, tokens) in themes) {
            val accent = tokens.getValue("accent")
            val accentInk = tokens.getValue("accent-ink")
            val ink = tokens.getValue("ink")
            for (stripBg in listOf("band", "surface-2", "surface")) {
                val bg = tokens.getValue(stripBg)
                val fillRatio = ratio(accent, bg)
                if (fillRatio < 3.0) {
                    failures += "%s: active tab fill --accent %s vs --%s %s = %.2f:1 (< 3.0:1)".format(id, accent, stripBg, bg, fillRatio)
                }
                val inactiveRatio = ratio(ink, bg)
                if (inactiveRatio < 7.0) {
                    failures += "%s: inactive tab text --ink %s on --%s %s = %.2f:1 (< 7.0:1)".format(id, ink, stripBg, bg, inactiveRatio)
                }
            }
            val activeTextRatio = ratio(accentInk, accent)
            if (activeTextRatio < 4.5) {
                failures += "%s: active tab text --accent-ink %s on --accent %s = %.2f:1 (< 4.5:1)".format(id, accentInk, accent, activeTextRatio)
            }
        }
        assertTrue(failures.isEmpty(), "UI-GEN-13 active-tab contrast failures:\n" + failures.joinToString("\n"))
    }
}
