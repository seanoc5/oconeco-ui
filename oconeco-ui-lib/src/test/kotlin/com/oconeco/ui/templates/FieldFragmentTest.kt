package com.oconeco.ui.templates

import com.oconeco.ui.field.SelectOption
import com.oconeco.ui.field.UiTone
import org.springframework.beans.MutablePropertyValues
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockServletContext
import org.springframework.validation.BeanPropertyBindingResult
import org.springframework.validation.BindingResult
import org.springframework.validation.DataBinder
import org.springframework.web.context.support.StaticWebApplicationContext
import org.springframework.web.servlet.DispatcherServlet
import org.springframework.web.servlet.support.RequestContext
import org.thymeleaf.context.WebContext
import org.thymeleaf.spring6.SpringTemplateEngine
import org.thymeleaf.spring6.context.webmvc.SpringWebMvcThymeleafRequestContext
import org.thymeleaf.spring6.expression.ThymeleafEvaluationContext
import org.thymeleaf.spring6.naming.SpringContextVariableNames
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import org.thymeleaf.web.servlet.JakartaServletWebApplication
import java.time.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Renders templates/oconeco/field.html through the Spring dialect (oconeco-ui#136). */
class FieldFragmentTest {
    class Form {
        var name: String? = "Acme"
        var notes: String? = null
        var kind: String? = "B"
        var enabled: Boolean = true
        var `when`: LocalDateTime? = LocalDateTime.of(2026, 1, 2, 3, 4)
        var tags: MutableList<String> = mutableListOf("B")
    }

    /** Option shapes the checkbox-group fragments read by property name (contract atop field.html). */
    class GroupOption(val value: String, val badgeClass: String?, val description: String)
    class PlainOption(
        val value: String,
        val label: String,
        val badgeClass: String?,
        val checked: Boolean,
        val disabled: Boolean,
        val count: Int?,
    )

    private val engine = SpringTemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    @Suppress("UNCHECKED_CAST")
    private fun render(
        fragment: String,
        vars: Map<String, Any?> = emptyMap(),
        form: Form? = null,
        errorOn: String? = null,
        rejected: Pair<String, String>? = null,
    ): String {
        val servletContext = MockServletContext()
        val request = MockHttpServletRequest(servletContext)
        val response = MockHttpServletResponse()
        val wac = StaticWebApplicationContext().apply { setServletContext(servletContext); refresh() }
        request.setAttribute(DispatcherServlet.WEB_APPLICATION_CONTEXT_ATTRIBUTE, wac)
        val model = HashMap<String, Any?>(vars)
        if (form != null) {
            val result = if (rejected != null) {
                // A real binding failure: the string cannot convert and the bean keeps its old value.
                DataBinder(form, "form").apply { bind(MutablePropertyValues(mapOf(rejected))) }.bindingResult
            } else BeanPropertyBindingResult(form, "form")
            if (errorOn != null) result.rejectValue(errorOn, "bad", "must be filled in")
            model["form"] = form
            model[BindingResult.MODEL_KEY_PREFIX + "form"] = result
        }
        val app = JakartaServletWebApplication.buildApplication(servletContext)
        val ctx = WebContext(app.buildExchange(request, response), request.locale, model)
        val requestContext = RequestContext(request, response, servletContext, model.filterValues { it != null } as Map<String, Any>)
        ctx.setVariable(SpringContextVariableNames.SPRING_REQUEST_CONTEXT, requestContext)
        ctx.setVariable(SpringContextVariableNames.THYMELEAF_REQUEST_CONTEXT, SpringWebMvcThymeleafRequestContext(requestContext, request))
        ctx.setVariable(
            ThymeleafEvaluationContext.THYMELEAF_EVALUATION_CONTEXT_CONTEXT_VARIABLE_NAME,
            ThymeleafEvaluationContext(wac, null),
        )
        return engine.process("test/field-callers", setOf(fragment), ctx).replace(Regex("\\s+"), " ")
    }

    private val options = listOf(SelectOption("A", "Alpha", "first"), SelectOption("B", "Beta"))

    @Test
    fun `bound input has label, required marker, value and no error block`() {
        val html = render("text", form = Form())
        assertContains(html, """<label for="name" class="ui-label">""")
        assertContains(html, """class="ui-required" aria-hidden="true"> *</span>""")
        assertContains(html, """value="Acme"""")
        assertContains(html, """placeholder="e.g. Acme"""")
        assertFalse(html.contains("aria-invalid"), html)
        assertFalse(html.contains("ui-error"), html)
        assertFalse(html.contains("th:"), html)
    }

    @Test
    fun `bound input with a binding error is marked invalid and shows the message`() {
        val html = render("text", form = Form(), errorOn = "name")
        assertContains(html, """aria-invalid="true"""")
        assertContains(html, """<div class="ui-error">must be filled in</div>""")
    }

    @Test
    fun `locked text input is readonly not disabled and can take autofocus`() {
        val html = render("text-locked", form = Form())
        assertContains(html, "readonly")
        assertContains(html, "autofocus")
        assertFalse(html.contains("disabled"), html)
        assertFalse(html.contains("ui-required"), html)
        assertFalse(html.contains("placeholder"), html)
    }

    @Test
    fun `textarea takes rows and null placeholder`() {
        val html = render("textarea", form = Form())
        assertContains(html, """rows="4"""")
        assertFalse(html.contains("placeholder"), html)
    }

    @Test
    fun `select marks the current listed value selected and adds no extra option`() {
        val html = render("select", mapOf("options" to options), Form())
        assertContains(html, """<option value="B" selected="selected">Beta</option>""")
        assertContains(html, """data-description="first"""")
        assertEquals(3, Regex("<option").findAll(html).count(), html)
    }

    @Test
    fun `select keeps a current value that is not in the option list`() {
        val html = render("select", mapOf("options" to options), Form().apply { kind = "LEGACY" })
        assertContains(html, """<option value="LEGACY" selected="selected">LEGACY</option>""")
        assertEquals(4, Regex("<option").findAll(html).count(), html)
    }

    @Test
    fun `checkbox is bound and the locked text still carries the value`() {
        val html = render("checkbox", form = Form())
        assertContains(html, """class="ui-check ui-switch"""")
        assertContains(html, "checked")
        assertContains(html, """readonly""")
        assertContains(html, """value="Acme"""")
    }

    @Test
    fun `date input shows only the date part`() {
        assertContains(render("date", form = Form()), """value="2026-01-02"""")
    }

    @Test
    fun `date input shows the rejected text again after a binding error`() {
        val html = render("date", form = Form(), rejected = "when" to "2026-13-45")
        assertContains(html, """value="2026-13-45"""")
        assertContains(html, """aria-invalid="true"""")
        assertContains(html, """class="ui-error"""")
        assertFalse(html.contains("2026-01-02"), html)
    }

    @Test
    fun `date input keeps the formatted date when a validator, not binding, rejected it`() {
        val html = render("date", form = Form(), errorOn = "when")
        assertContains(html, """value="2026-01-02"""")
        assertContains(html, """aria-invalid="true"""")
        assertContains(html, """<div class="ui-error">must be filled in</div>""")
    }

    private val groupOptions = listOf(
        GroupOption("A", "ok", "first one"),
        GroupOption("B", "badge bg-danger", ""),
    )

    @Test
    fun `bound checkbox group checks only collection values and renders badge and description`() {
        val html = render("checkgroup", mapOf("groupOptions" to groupOptions), Form())
        fun input(id: String) = Regex("""<input[^>]*id="$id"[^>]*>""").find(html)?.value ?: error("no $id in $html")
        assertContains(input("tags_B"), "checked")
        assertFalse(input("tags_A").contains("checked"), html)
        assertContains(input("tags_A"), """name="tags"""")
        assertContains(html, """<span class="ui-badge ui-badge-ok">A</span>""")
        assertContains(html, """<span class="ui-badge ui-badge-bad">B</span>""")
        assertContains(html, """<span class="ui-muted ui-ml">first one</span>""")
        // B's empty description adds no muted span.
        assertEquals(1, Regex("ui-muted").findAll(html).count(), html)
    }

    @Test
    fun `bound checkbox group shows the binding error`() {
        val html = render("checkgroup", mapOf("groupOptions" to groupOptions), Form(), errorOn = "tags")
        assertContains(html, """<div class="ui-error">must be filled in</div>""")
    }

    @Test
    fun `plain checkbox group honours checked, disabled, badge class and count`() {
        val opts = listOf(
            PlainOption("lo", "Low", "ok", checked = true, disabled = false, count = 7),
            PlainOption("hi", "High", "warn", checked = false, disabled = true, count = 0),
            PlainOption("mid", "Mid", null, checked = false, disabled = false, count = null),
        )
        val html = render("checkgroup-plain", mapOf("plainOptions" to opts))
        fun input(id: String) = Regex("""<input[^>]*id="$id"[^>]*>""").find(html)?.value ?: error("no $id in $html")
        assertContains(input("levels_lo"), "checked")
        assertFalse(input("levels_lo").contains("disabled"), html)
        assertContains(input("levels_lo"), """name="levels"""")
        assertContains(input("levels_lo"), """value="lo"""")
        assertFalse(input("levels_hi").contains("checked"), html)
        assertContains(input("levels_hi"), "disabled")
        assertFalse(input("levels_mid").contains("checked") || input("levels_mid").contains("disabled"), html)
        assertContains(html, """<span class="ui-badge ui-badge-ok">Low</span>""")
        assertContains(html, """<span class="ui-badge ui-badge-warn">High</span>""")
        assertContains(html, """<span class="ui-badge ui-badge-neutral">Mid</span>""")
        assertContains(html, """<small class="ui-muted">7</small>""")
        assertContains(html, """<small class="ui-muted">0</small>""")
        // A null count renders no <small> at all.
        assertEquals(2, Regex("<small").findAll(html).count(), html)
    }

    @Test
    fun `unbound fields use plain name and value`() {
        val html = render("plain", mapOf("q" to "solar", "rows" to 10, "options" to options, "picked" to "B"))
        assertContains(html, """name="q"""")
        assertContains(html, """value="solar"""")
        assertContains(html, """min="1"""")
        assertContains(html, """max="100"""")
        assertContains(html, """<option value="B" selected="selected">Beta</option>""")
    }

    @Test
    fun `read mode shows a muted dash for null and a real 0 and false`() {
        val empty = render("read", mapOf("text" to null, "count" to null, "flag" to null, "status" to null, "href" to null, "seen" to null))
        assertEquals(6, Regex("—").findAll(empty).count(), empty)
        assertContains(empty, """class="ui-read-value ui-muted"""")

        val filled = render("read", mapOf("text" to "  ", "count" to 0, "flag" to false, "status" to "Failed", "href" to "/x", "seen" to "2026-01-01"))
        assertContains(filled, """<dd class="ui-read-value">0</dd>""")
        assertContains(filled, """<span class="ui-badge ui-badge-neutral">No</span>""")
        assertContains(filled, """<span class="ui-badge ui-badge-bad">Failed</span>""")
        assertContains(filled, """<a href="/x" class="ui-link">""")
        assertContains(filled, "2026-01-01")
    }

    @Test
    fun `read mode escapes values`() {
        val html = render("read", mapOf("text" to "<b>x</b>", "count" to 1, "flag" to true, "status" to "s", "href" to null, "seen" to null))
        assertContains(html, "&lt;b&gt;x&lt;/b&gt;")
        assertFalse(html.contains("<b>x"), html)
    }

    @Test
    fun `tone words map to badge classes`() {
        assertEquals("ui-badge ui-badge-bad", UiTone.badge("badge bg-danger"))
        assertEquals("ui-badge ui-badge-ok", UiTone.badge("ok"))
        assertEquals("ui-badge ui-badge-neutral", UiTone.badge(null))
        assertEquals("ui-badge ui-badge-ok", UiTone.badge("badge bg-success"))
        assertEquals("ui-badge ui-badge-warn", UiTone.badge("badge bg-warning"))
        assertEquals("ui-badge ui-badge-info", UiTone.badge("badge text-bg-primary"))
        assertEquals("ui-badge ui-badge-neutral", UiTone.badge("badge bg-secondary"))
        assertEquals("ui-badge ui-badge-neutral", UiTone.badge("token"))
        assertTrue(UiTone.badge("warn").endsWith("warn"))
    }
}
