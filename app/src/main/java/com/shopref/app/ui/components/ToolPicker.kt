package com.shopref.app.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.shopref.app.ui.scene.ToolPicture
import com.shopref.core.scene.SceneModel

/** One choice in the tool picker; [picture] is a key for its look and how to build it, if it has one. */
class ToolChoice<T>(val value: T, val name: String, val detail: String?, val group: String?, val picture: Pair<Any, () -> SceneModel>?)

/** Box with a "Change" button, used for the tool and the material. */
@Composable
fun ChooserBox(label: String, name: String, detail: String?, description: String, onClick: () -> Unit, tag: String, lead: @Composable RowScope.() -> Unit) {
    Panel(Modifier.clickable(onClick = onClick).semantics(mergeDescendants = true) { contentDescription = description }.testTag(tag)) {
        Row(Modifier.padding(10.dp).heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            lead()
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(name, style = MaterialTheme.typography.titleMedium)
                if (detail != null) SmallNote(detail)
            }
            Text(
                "Change", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.border(1.dp, MaterialTheme.colorScheme.primary, MaterialTheme.shapes.small).padding(horizontal = 12.dp, vertical = 8.dp),
            )
        }
    }
}

/** The tool in use, first on every calculator; tapping it opens every tool with its picture. */
@Composable
fun <T> ToolSelector(label: String, choices: List<ToolChoice<T>>, selected: T, onSelect: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val now = choices.first { it.value == selected }
    ChooserBox(label, now.name, now.detail, "Change tool", { open = true }, "changeTool") {
        now.picture?.let { (key, build) -> ToolPicture(key, Modifier.size(66.dp, 50.dp), build) }
    }
    if (open) PickerDialog("Select ${label.lowercase()}", { open = false }) {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((group, items) in choices.groupBy { it.group }) {
                if (group != null) Text(group, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
                val columns = if (items.any { it.picture != null }) 2 else 1
                for (line in items.chunked(columns)) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (choice in line) ToolTile(choice, choice.value == selected, Modifier.weight(1f)) {
                        open = false
                        onSelect(choice.value)
                    }
                    repeat(columns - line.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun <T> ToolTile(choice: ToolChoice<T>, isSelected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Surface(
        modifier
            .border(if (isSelected) 2.dp else 1.dp, if (isSelected) colors.primary else colors.outlineVariant, MaterialTheme.shapes.small)
            .clickable(onClick = onClick)
            .semantics(mergeDescendants = true) { selected = isSelected }
            .testTag("tool_${choice.value}"),
        shape = MaterialTheme.shapes.small,
        color = if (isSelected) colors.primaryContainer else colors.surface,
    ) {
        Column(Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            choice.picture?.let { (key, build) -> ToolPicture(key, Modifier.fillMaxWidth().height(100.dp), build) }
            Text(choice.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, minLines = if (choice.picture != null) 2 else 1)
        }
    }
}

/** Full-screen page with a title and a close button. */
@Composable
fun PickerDialog(title: String, onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize().padding(12.dp), shape = MaterialTheme.shapes.large) {
            Column(Modifier.padding(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                    IconButton(onClick = onDismiss) { Icon(Icons.Default.Close, contentDescription = "Close") }
                }
                content()
            }
        }
    }
}
