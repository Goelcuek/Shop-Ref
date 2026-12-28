package com.shopref.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.shopref.core.calc.Advice
import com.shopref.core.calc.ToolLife
import com.shopref.core.material.IsoGroup
import com.shopref.core.units.Quantity
import com.shopref.core.units.UnitSystem
import com.shopref.core.units.formatSignificant
import kotlin.math.roundToInt

/** Flat framed panel, the one container used across the app. */
@Composable
fun Panel(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val shape = MaterialTheme.shapes.small
    Surface(
        Modifier.fillMaxWidth().clip(shape).then(modifier), shape = shape, color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant), content = content,
    )
}

@Composable
fun SectionCard(title: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Panel(modifier) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            content()
        }
    }
}

/** A result card that starts closed: title and headline value, with the detail on demand. */
@Composable
fun FoldCard(title: String, headline: String, valueColor: Color? = null, content: @Composable ColumnScope.() -> Unit) {
    var open by rememberSaveable(title) { mutableStateOf(false) }
    Panel {
      Column {
        Row(
            Modifier.fillMaxWidth().clickable { open = !open }.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            Text(headline, style = MaterialTheme.typography.bodyMedium, color = valueColor ?: MaterialTheme.colorScheme.onSurfaceVariant)
            Icon(
                if (open) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,
                contentDescription = if (open) "Hide $title" else "Show $title",
                modifier = Modifier.padding(start = 8.dp),
            )
        }
        if (open) {
            Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
        }
      }
    }
}

/** Less-used inputs behind one line at the end of a form; [active] names overrides in effect while closed. */
@Composable
fun MoreOptions(active: String = "", content: @Composable ColumnScope.() -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    TextButton(onClick = { open = !open }) {
        Text(if (open) "Fewer options" else if (active.isEmpty()) "More options" else "More options ($active)")
    }
    if (open) Column(verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
}

/** "speed 120% · feed 90%" for overrides that differ from 100%, or empty. */
fun activeOverrides(speed: Double, feed: Double = 100.0): String = listOfNotNull(
    if (speed != 100.0) "speed ${speed.roundToInt()}%" else null,
    if (feed != 100.0) "feed ${feed.roundToInt()}%" else null,
).joinToString(" · ")

/** Two fields side by side. */
@Composable
fun FieldRow(content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), content = content)
}

@Composable
fun ResultRow(label: String, value: String, modifier: Modifier = Modifier, emphasize: Boolean = false, valueColor: Color? = null) {
    Row(modifier.fillMaxWidth().padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
        Text(
            value,
            style = if (emphasize) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyLarge,
            fontWeight = if (emphasize) FontWeight.SemiBold else FontWeight.Normal,
            color = valueColor ?: MaterialTheme.colorScheme.onSurface,
            textAlign = TextAlign.End,
        )
    }
}

@Composable
fun QuantityRow(label: String, base: Double, quantity: Quantity, units: UnitSystem, emphasize: Boolean = false, decimals: Int? = null, valueColor: Color? = null) {
    ResultRow(label, quantity.formatWithUnit(base, units, decimals ?: quantity.decimals(units)), emphasize = emphasize, valueColor = valueColor)
}

@Composable
fun ThinDivider() = HorizontalDivider(Modifier.padding(vertical = 4.dp))

/** A rough estimate shown to two significant figures. */
@Composable
fun EstimateRow(label: String, base: Double, quantity: Quantity, units: UnitSystem) {
    val unit = quantity.label(units)
    ResultRow(label, formatSignificant(quantity.toDisplay(base, units)) + if (unit.isEmpty()) "" else " $unit")
}

/** Tool-life estimate: minutes of cutting, what they buy ([content]) and how that compares. */
@Composable
fun ToolLifeCard(life: ToolLife.Estimate, content: @Composable ColumnScope.() -> Unit = {}) {
    FoldCard("Tool life (estimate)", "≈ ${formatSignificant(life.minutes)} min") {
        content()
        ResultRow("Compared with the recommended cut", "${(life.factor * 100).roundToInt()}%")
        SmallNote("A rough guide: expect ±50% with coolant, runout and work-holding.")
    }
}

/** Warnings stay visible; informational tips fold away. */
@Composable
fun Warnings(advice: List<Advice>) = AdviceList(advice.filter { it.level != Advice.Level.INFO })

@Composable
fun Tips(advice: List<Advice>) {
    val tips = advice.filter { it.level == Advice.Level.INFO }
    if (tips.isNotEmpty()) FoldCard("Tips", tips.size.toString()) { AdviceList(tips) }
}

fun toolLifeSummary(label: String, life: ToolLife.Estimate) = SummaryItem(label, formatSignificant(life.minutes), "min")

@Composable
fun AdviceList(advice: List<Advice>, modifier: Modifier = Modifier) {
    if (advice.isEmpty()) return
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        advice.sortedByDescending { it.level.ordinal }.forEach { AdviceItem(it) }
    }
}

@Composable
fun AdviceItem(advice: Advice) {
    val (bg, fg) = when (advice.level) {
        Advice.Level.DANGER -> MaterialTheme.colorScheme.errorContainer to MaterialTheme.colorScheme.onErrorContainer
        Advice.Level.CAUTION -> MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer
        Advice.Level.INFO -> MaterialTheme.colorScheme.surfaceVariant to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Row(
        Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.small)
            .background(bg)
            .padding(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(
            if (advice.level == Advice.Level.INFO) Icons.Default.Info else Icons.Default.Warning,
            contentDescription = advice.level.name,
            tint = fg,
            modifier = Modifier.size(18.dp),
        )
        Spacer(Modifier.width(8.dp))
        Text(advice.text, style = MaterialTheme.typography.bodyMedium, color = fg)
    }
}

@Composable
fun IsoBadge(group: IsoGroup, modifier: Modifier = Modifier) {
    val color = Color(group.color)
    Box(
        modifier
            .size(28.dp)
            .clip(MaterialTheme.shapes.small)
            .background(color),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            group.label,
            color = if (group == IsoGroup.M) Color.Black else Color.White,
            fontWeight = FontWeight.Bold,
            style = MaterialTheme.typography.labelLarge,
        )
    }
}

@Composable
fun SmallNote(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = modifier)
}

@Composable
fun VSpace(h: Int = 12) = Spacer(Modifier.height(h.dp))

/** Colour for a utilisation ratio (0–1+): neutral, caution, danger. */
@Composable
fun utilisationColor(ratio: Double): Color = when {
    ratio > 1.0 -> MaterialTheme.colorScheme.error
    ratio > 0.85 -> MaterialTheme.colorScheme.secondary
    else -> MaterialTheme.colorScheme.onSurface
}

/** One value in the pinned results bar. [color] overrides the text colour (e.g. power over the limit). */
data class SummaryItem(val label: String, val value: String, val unit: String, val color: Color? = null)

fun summaryOf(label: String, base: Double, quantity: Quantity, units: UnitSystem, color: Color? = null, decimals: Int? = null) =
    SummaryItem(label, quantity.format(base, units, decimals ?: quantity.decimals(units)), quantity.label(units), color)

/** Text colour for a utilisation ratio in the summary bar, or null when within limits. */
@Composable
fun summaryWarnColor(ratio: Double): Color? = when {
    ratio > 1.0 -> MaterialTheme.colorScheme.error
    ratio > 0.85 -> MaterialTheme.colorScheme.secondary
    else -> null
}

/**
 * Results bar pinned above the scrolling inputs, so the key numbers stay visible while parameters
 * are edited: the first two (spindle speed and feed) large, the rest in one row below.
 */
@Composable
fun SummaryBar(items: List<SummaryItem>, modifier: Modifier = Modifier) {
    Surface(modifier.fillMaxWidth().testTag("readout"), color = MaterialTheme.colorScheme.surface) {
        Column {
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
                items.take(2).forEach { MainReadout(it, Modifier.weight(1f)) }
            }
            HorizontalDivider()
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 5.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items.drop(2).forEach { SmallReadout(it, Modifier.weight(1f)) }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outline)
        }
    }
}

@Composable
private fun MainReadout(item: SummaryItem, modifier: Modifier) {
    Column(modifier) {
        Text(item.label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        Row {
            Text(item.value, style = MaterialTheme.typography.headlineLarge, color = item.color ?: MaterialTheme.colorScheme.onSurface, maxLines = 1, modifier = Modifier.alignByBaseline())
            Spacer(Modifier.width(4.dp))
            Text(item.unit, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, modifier = Modifier.alignByBaseline())
        }
    }
}

@Composable
private fun SmallReadout(item: SummaryItem, modifier: Modifier) {
    Column(modifier) {
        Text(item.label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        Text(item.value, style = MaterialTheme.typography.titleMedium, color = item.color ?: MaterialTheme.colorScheme.onSurface, maxLines = 1)
        Text(item.unit, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
    }
}
