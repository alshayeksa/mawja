package ai.alshaye.mawja.ui

import ai.alshaye.mawja.AppModel
import ai.alshaye.mawja.tr
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

/** اختيار من يظهر في الودجت: شخص واحد للصغير، وحتى أربعة للمتوسط */
@Composable
fun WidgetChooser(limit: Int, initial: List<String>, onDone: (List<String>) -> Unit, onCancel: () -> Unit) {
    var picked by remember { mutableStateOf(initial.filter { id -> AppModel.contacts.any { it.id == id } }) }
    BackHandler(onBack = onCancel)
    Box(Modifier.fillMaxSize()) {
        AppBackground()
        Column(Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(if (limit == 1) tr("اتصال سريع", "Quick Call") else tr("جهات الاتصال", "Contacts"), style = tajawal(22, FontWeight.Bold), modifier = Modifier.weight(1f))
                Text(tr("إلغاء", "Cancel"), style = tajawal(17, FontWeight.Medium, Brand.glow), modifier = Modifier.clickable(onClick = onCancel).padding(8.dp))
            }
            Text(
                if (limit == 1) tr("اختر من يظهر في الودجت، والاتصال به بضغطة.", "Choose who appears in the widget, to call them in one tap.")
                else tr("اختر حتى أربعة أشخاص يظهرون في الودجت.", "Choose up to four people to show in the widget."),
                style = tajawal(14, color = Brand.secondaryText), modifier = Modifier.padding(bottom = 12.dp),
            )
            if (AppModel.contacts.isEmpty()) {
                Text(tr("أضف جهة اتصال أولًا من التطبيق.", "Add a contact in the app first."), style = tajawal(17, FontWeight.Medium, Brand.secondaryText),
                     textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 40.dp))
                Spacer(Modifier.weight(1f))
            } else {
                // المفضّلون أولًا
                val list = AppModel.contacts.sortedByDescending { it.favorite }
                LazyColumn(Modifier.weight(1f)) {
                    items(list, key = { it.id }) { contact ->
                        val selected = contact.id in picked
                        Row(
                            Modifier.fillMaxWidth().padding(bottom = 8.dp).glass(RoundedCornerShape(20.dp))
                                .clickable(role = if (limit == 1) Role.RadioButton else Role.Checkbox) {
                                    picked = when {
                                        limit == 1 -> listOf(contact.id)
                                        selected -> picked - contact.id
                                        picked.size < limit -> picked + contact.id
                                        else -> picked
                                    }
                                }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            AvatarView(contact.name, contact.id, size = 40.dp)
                            Spacer(Modifier.width(12.dp))
                            Text(contact.name, style = tajawal(17, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                            Box(
                                Modifier.size(26.dp)
                                    .then(if (selected) Modifier.background(Brand.glow, CircleShape) else Modifier.border(1.5.dp, Brand.secondaryText, CircleShape)),
                                contentAlignment = Alignment.Center,
                            ) { if (selected) Icon(Icons.Filled.Check, null, tint = Brand.ink, modifier = Modifier.size(16.dp)) }
                        }
                    }
                }
            }
            Box(Modifier.padding(vertical = 14.dp).alpha(if (picked.isEmpty()) 0.45f else 1f)) {
                PrimaryButton(tr("تم", "Done"), enabled = picked.isNotEmpty()) { onDone(picked) }
            }
        }
    }
}
