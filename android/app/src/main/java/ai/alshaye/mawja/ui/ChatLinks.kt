package ai.alshaye.mawja.ui

import ai.alshaye.mawja.tr
import android.text.SpannableString
import android.text.style.URLSpan
import android.text.util.Linkify
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration

/** رابط داخل نص رسالة: موضعه في النص وعنوانه */
data class ChatLink(val start: Int, val end: Int, val url: String)

/**
 * الروابط داخل نص الرسالة: مواقع وعناوين بريد. الكشف على الجهاز فقط، ولا تُجلب أي معاينة من الموقع.
 */
fun chatLinks(text: String): List<ChatLink> {
    if ('.' !in text) return emptyList()
    val spannable = SpannableString(text)
    if (!Linkify.addLinks(spannable, Linkify.WEB_URLS or Linkify.EMAIL_ADDRESSES)) return emptyList()
    return spannable.getSpans(0, text.length, URLSpan::class.java).mapNotNull { span ->
        val start = spannable.getSpanStart(span)
        var end = spannable.getSpanEnd(span)
        while (end < text.length && text[end] in ENDING) end++ // كاشف النظام يُسقط هذه الرموز من آخر الرابط
        while (end > start && text[end - 1] in TRAILING) end-- // علامات تلي الرابط في الجملة وليست منه
        val shown = text.substring(start, end)
        val lower = shown.lowercase()
        when {
            shown.isEmpty() -> null
            span.url.startsWith("mailto:") -> ChatLink(start, end, "mailto:$shown")
            // متصفحات أندرويد لا تستقبل HTTPS:// بحروف كبيرة
            lower.startsWith("https://") -> ChatLink(start, end, "https://" + shown.substring(8))
            lower.startsWith("http://") -> ChatLink(start, end, "http://" + shown.substring(7))
            "://" in lower -> null // لا تُفتح إلا روابط الويب والبريد
            else -> ChatLink(start, end, "https://$shown")
        }
    }.sortedBy { it.start }
}

private const val ENDING = "/=-_&#%+~"
private const val TRAILING = ".,;:!?،؛؟…»«\"'"

/** نص الرسالة، وروابطه تحتها خط: ضغطة تفتح الرابط، والضغط المطوّل يبقى لقائمة الرسالة */
@Composable
fun LinkedText(text: String, style: TextStyle, linkColor: Color, modifier: Modifier, onLongPress: () -> Unit) {
    val links = remember(text) { chatLinks(text) }
    if (links.isEmpty()) { Text(text, style = style, modifier = modifier); return }
    val open = rememberUpdatedState(rememberUrlOpener())
    val longPress = rememberUpdatedState(onLongPress)
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val styled = remember(text) {
        buildAnnotatedString {
            append(text)
            links.forEach { addStyle(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline), it.start, it.end) }
        }
    }
    Text(
        styled, style = style, onTextLayout = { layout = it },
        modifier = modifier
            .semantics {
                customActions = links.map { link ->
                    CustomAccessibilityAction(tr("فتح الرابط", "Open link") + " " + text.substring(link.start, link.end)) { open.value(link.url); true }
                }
            }
            .pointerInput(text) {
                detectTapGestures(onLongPress = { longPress.value() }) { at ->
                    val result = layout ?: return@detectTapGestures
                    // الضغط على الفراغ بعد نهاية السطر ليس ضغطًا على الرابط
                    links.firstOrNull { link ->
                        (link.start until link.end).any { result.getBoundingBox(it).inflate(4f).contains(at) }
                    }?.let { open.value(it.url) }
                }
            },
    )
}
