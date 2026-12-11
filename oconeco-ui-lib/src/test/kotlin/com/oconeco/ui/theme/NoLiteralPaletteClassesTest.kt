package com.oconeco.ui.theme

import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * Guard for oconeco-ui#245: lib templates and scripts must use theme-token utilities (`bg-surface`,
 * `text-ink`, `bg-ok-soft`), never Tailwind's literal palette (`bg-gray-50`, `text-red-700`, `bg-white`).
 * civicstrata drops the default palette (`--color-*: initial`), so a literal class generates nothing there,
 * and in the other apps it stays a light-theme colour whatever theme is chosen.
 * Comments are ignored. Only black opacity scrims (`bg-black/40`) are allowed: no token means "always dark".
 */
class NoLiteralPaletteClassesTest {
    private val scales = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose"
    private val prefixes = "bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|divide|outline|fill|stroke|from|via|to|placeholder|accent|caret|decoration|shadow"
    private val literal = Regex(
        "(?<![\\w-])(?:[a-z-]+:)*(?:$prefixes)-(?:(?:$scales)-\\d{2,3}|(?:white(?![\\w-])|black(?![\\w/-])))(?![\\w-])"
    )

    /** table.html is fixed by PR #244; delete this set (and its use below) once that merges. */
    private val pendingElsewhere = setOf("templates/oconeco/table.html")

    private val root: File = listOf("src/main/resources", "oconeco-ui-lib/src/main/resources")
        .map(::File).first { it.isDirectory }

    internal fun stripComments(name: String, text: String): String = when {
        name.endsWith(".js") -> text
            .replace(Regex("/\\*.*?\\*/", RegexOption.DOT_MATCHES_ALL)) { m -> "\n".repeat(m.value.count { it == '\n' }) }
            .lines().joinToString("\n") { it.replace(Regex("(?<![:'\"\\w])//.*$"), "") }
        name.endsWith(".html") -> text
            .replace(Regex("<!--.*?-->", RegexOption.DOT_MATCHES_ALL)) { m -> "\n".repeat(m.value.count { it == '\n' }) }
        else -> text
    }

    private fun offenders(): List<String> = buildList {
        for (dir in listOf("templates", "static/oconeco/js")) {
            File(root, dir).walkTopDown().filter { it.isFile && (it.extension == "html" || it.extension == "js") && it.relativeTo(root).path !in pendingElsewhere }.forEach { f ->
                stripComments(f.name, f.readText()).lines().forEachIndexed { i, line ->
                    literal.findAll(line).forEach { add("${f.relativeTo(root)}:${i + 1}: ${it.value}") }
                }
            }
        }
    }

    @Test
    fun `lib templates and scripts use theme tokens, not literal palette classes`() {
        val found = offenders()
        assertTrue(found.isEmpty(), "literal palette classes (use theme tokens; see oconeco-ui-policy colour rules):\n" + found.joinToString("\n"))
    }

    @Test
    fun `the pattern catches what it should and spares what it should`() {
        for (bad in listOf("bg-green-600", "hover:bg-gray-50", "text-white", "bg-white", "border-red-700", "dark:bg-slate-900", "bg-white/20", "border-t-gray-200", "ring-offset-white"))
            assertTrue(literal.containsMatchIn("class=\"x $bad y\""), "should flag $bad")
        for (ok in listOf("bg-surface", "text-ink-muted", "bg-black/40", "border-line", "bg-ok-soft", "text-accent-ink", "hover:bg-ink/10"))
            assertTrue(!literal.containsMatchIn("class=\"x $ok y\""), "should allow $ok")
    }
}
