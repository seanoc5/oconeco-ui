package com.oconeco.ui.table

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Plain view-model for the shared primary-field hover card (issue #1094, UI policy section 5):
 * a table has no id column, so id (with a copy button), uuid and created/updated (who and when)
 * live here instead. A controller builds one per row and feeds it to
 * `oconeco/hover-card :: card(meta)`; a field that doesn't apply to that entity is left
 * null and the fragment omits it. No entity goes into the template -- this is the plain value.
 */
data class HoverCardMeta(
    val id: Long,
    val uuid: String? = null,
    val createdAt: Instant? = null,
    val createdBy: String? = null,
    val updatedAt: Instant? = null,
    val updatedBy: String? = null
) {
    companion object {
        private val DISPLAY_FORMAT: DateTimeFormatter =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneOffset.UTC)

        @JvmStatic
        fun formatInstant(instant: Instant?): String? = instant?.let { DISPLAY_FORMAT.format(it) + " UTC" }
    }
}
