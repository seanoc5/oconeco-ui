package com.oconeco.ui.templates

import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** oconeco/ask-page :: askPage (oconeco-ui#203): the Ask conversation as a full page. */
class AskPageFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    private fun render(
        running: Boolean = false,
        contextPath: String? = "/topics/7",
        contextLabel: String? = "Topic 7",
        turns: List<Map<String, String?>> = listOf(mapOf("question" to "What is a corpus?", "answer" to "A body of texts.")),
        askScopeLabel: String? = null,
        askScopeKind: String? = null,
    ): String =
        engine.process("test/ask-page-callers", setOf("page"), Context().apply {
            setVariable("sessionId", "abc-123")
            setVariable("turns", turns)
            setVariable("running", running)
            setVariable("contextPath", contextPath)
            setVariable("contextLabel", contextLabel)
            if (askScopeLabel != null) setVariable("askScopeLabel", askScopeLabel)
            if (askScopeKind != null) setVariable("askScopeKind", askScopeKind)
        }).replace(Regex("\\s+"), " ")

    @Test
    fun `renders the question, the answer, the follow-up box and the session id`() {
        val html = render()
        assertContains(html, """data-ask-session="abc-123"""")
        assertContains(html, """data-ask-running="false"""")
        assertContains(html, "What is a corpus?")
        assertContains(html, "A body of texts.")
        assertContains(html, """aria-label="Follow-up question"""")
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `waiting is shown with the shared working indicator, above the conversation`() {
        val html = render()
        assertContains(html, "id=\"ask-page-working\"")
        assertContains(html, "data-working-step")
        assertContains(html, "data-working-stop")
        assertFalse(html.contains("data-ask-status"), html)
        assertTrue(html.indexOf("ask-page-working") < html.indexOf("data-ask-log"), html)
    }

    @Test
    fun `the context chip links back to the page Ask was opened from`() {
        val html = render()
        assertContains(html, """href="/topics/7"""")
        assertContains(html, "Asked from")
        assertContains(html, "Topic 7")
    }

    @Test
    fun `an off-site or missing context path gets no chip`() {
        for (bad in listOf("//evil.example/x", "/\\evil.example/x", "https://evil.example/x", null)) {
            assertFalse(render(contextPath = bad).contains("data-ask-context"), bad ?: "null")
        }
    }

    @Test
    fun `a running answer marks its node live so the script re-attaches to the stream`() {
        val html = render(running = true, turns = listOf(mapOf("question" to "Why?", "answer" to null)))
        assertContains(html, """data-ask-running="true"""")
        assertContains(html, """data-ask-live="true"""")
    }

    @Test
    fun `a finished conversation has no live node`() {
        assertFalse(render(running = false).contains("data-ask-live"))
    }

    @Test
    fun `renders optional scope badge for general LLM and forum expert modes`() {
        assertFalse(render().contains("data-ask-page-scope"))
        val general = render(askScopeLabel = "General LLM · no documents", askScopeKind = "general")
        assertContains(general, "data-ask-page-scope")
        assertContains(general, """data-ask-scope-kind="general"""")
        assertContains(general, "General LLM · no documents")
        val rag = render(askScopeLabel = "Forum expert · Zoning", askScopeKind = "rag")
        assertContains(rag, "data-ask-page-scope")
        assertContains(rag, """data-ask-scope-kind="rag"""")
        assertContains(rag, "Forum expert · Zoning")
    }
}
