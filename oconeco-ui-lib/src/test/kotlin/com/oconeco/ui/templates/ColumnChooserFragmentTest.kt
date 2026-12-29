package com.oconeco.ui.templates

import com.oconeco.ui.table.TableModelBuilder
import com.oconeco.ui.table.TableRow
import org.thymeleaf.TemplateEngine
import org.thymeleaf.context.Context
import org.thymeleaf.templatemode.TemplateMode
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse

class ColumnChooserFragmentTest {
    private val engine = TemplateEngine().apply {
        setTemplateResolver(ClassLoaderTemplateResolver().apply {
            prefix = "templates/"
            suffix = ".html"
            templateMode = TemplateMode.HTML
        })
    }

    @Test
    fun `column chooser renders disclosure region with aria-controls instead of invalid role menu (issue 334)`() {
        val table = TableModelBuilder("corpora", "/corpora")
            .primaryColumn("Label")
            .column("owner", "Owner")
            .column("status", "Status", hiddenByDefault = true)
            .rows(listOf(TableRow(id = 1, primaryLabel = "Alpha", primaryHref = "/corpora/1")))
            .page(0, 20, 1, 1, 1)
            .build()

        val html = engine.process("oconeco/column-chooser", setOf("chooser(table)"), Context().apply {
            setVariable("table", table)
        }).replace(Regex("\\s+"), " ")
        val noComments = html.replace(Regex("<!--.*?-->"), "")

        assertFalse(noComments.contains("th:"), noComments)
        assertFalse(noComments.contains("""role="menu""""), "column chooser must not use invalid role=menu: $noComments")
        assertFalse(noComments.contains("""aria-haspopup="true""""), "disclosure toggle must not advertise menu popup: $noComments")
        assertContains(noComments, """data-column-chooser-toggle aria-expanded="false" aria-controls="corpora-column-chooser-panel"""")
        assertContains(noComments, """id="corpora-column-chooser-panel"""")
        assertContains(noComments, """role="region" aria-label="Choose columns" data-column-chooser-panel""")
        assertContains(noComments, """aria-label="Move Owner up"""")
        assertContains(noComments, """data-column-chooser-reset""")
    }
}
