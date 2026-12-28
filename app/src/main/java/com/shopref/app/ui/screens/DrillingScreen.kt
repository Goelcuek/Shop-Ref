package com.shopref.app.ui.screens

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.shopref.app.state.AppSettings
import com.shopref.app.state.DrillingState
import com.shopref.app.state.Session
import com.shopref.app.ui.components.CalculatorLayout
import com.shopref.app.ui.components.Dropdown
import com.shopref.app.ui.components.EstimateRow
import com.shopref.app.ui.components.FieldRow
import com.shopref.app.ui.components.FoldCard
import com.shopref.app.ui.components.IntField
import com.shopref.app.ui.components.MoreOptions
import com.shopref.app.ui.components.NumberField
import com.shopref.app.ui.components.PercentSlider
import com.shopref.app.ui.components.QuantityRow
import com.shopref.app.ui.components.ResultRow
import com.shopref.app.ui.components.SectionCard
import com.shopref.app.ui.components.SmallNote
import com.shopref.app.ui.components.Tips
import com.shopref.app.ui.components.ToolChoice
import com.shopref.app.ui.components.ToolLifeCard
import com.shopref.app.ui.components.ToolSelector
import com.shopref.app.ui.components.activeOverrides
import com.shopref.app.ui.components.summaryOf
import com.shopref.app.ui.components.summaryWarnColor
import com.shopref.app.ui.components.toolLifeSummary
import com.shopref.app.ui.scene.DimTag
import com.shopref.app.ui.scene.SceneSpec
import com.shopref.app.ui.scene.dimension
import com.shopref.core.calc.DrillType
import com.shopref.core.calc.DrillingCalculator
import com.shopref.core.reference.DrillSizes
import com.shopref.core.scene.SceneBuilder
import com.shopref.core.tooling.Coating
import com.shopref.core.tooling.ToolCondition
import com.shopref.core.units.Quantity
import com.shopref.core.units.formatNumber
import com.shopref.core.units.formatSignificant

@Composable
fun DrillingScreen(settings: AppSettings, session: Session, state: DrillingState, modifier: Modifier = Modifier) {
    val units = settings.units
    val input = state.input.copy(material = session.material, machine = settings.mill, units = units)
    val result = remember(input) { DrillingCalculator.calculate(input) }
    val isReamer = input.drillType == DrillType.REAMER

    CalculatorLayout(
        readout = listOf(
            summaryOf("Spindle speed", result.rpm, Quantity.SPINDLE_SPEED, units),
            summaryOf("Feed rate", result.feed, Quantity.FEED_RATE, units),
            summaryOf("Cutting speed", result.vc, Quantity.CUTTING_SPEED, units),
            summaryOf("Feed per rev", result.fn, Quantity.FEED_PER_REV, units),
            summaryOf("Power", result.powerKw, Quantity.POWER, units, summaryWarnColor(result.powerKw / result.availablePowerKw)),
            toolLifeSummary("Tool life", result.toolLife),
        ),
        advice = result.advice,
        scene = SceneSpec(
            input,
            listOf(
                DimTag("diameter", "Diameter", Quantity.LENGTH.formatWithUnit(input.diameter, units), left = true),
                DimTag("depth", "Hole depth", Quantity.LENGTH.formatWithUnit(input.depth, units), left = false),
            ),
        ) { SceneBuilder.drilling(input) },
        session = session,
        modifier = modifier,
        tool = {
            val choices = DrillType.entries.map { t ->
                val look = input.copy(drillType = t)
                ToolChoice(t, t.label, null, null, listOf(t, look.coating) to { SceneBuilder.drilling(look) })
            }
            ToolSelector("Tool", choices, input.drillType, { t -> state.update { it.copy(drillType = t) } })
        },
    ) {
        SectionCard("Hole and cut") {
            FieldRow {
                NumberField("Diameter", input.diameter, { v -> v?.let { d -> state.update { it.copy(diameter = d) } } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("diameter"), min = 0.1)
                NumberField("Hole depth", input.depth, { v -> v?.let { d -> state.update { it.copy(depth = d) } } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("depth"), min = 0.0)
            }
            val nearest = DrillSizes.nearest(input.diameter)
            SmallNote(
                "Nearest standard drill: ${nearest.label} (${formatNumber(nearest.mm, 3)} mm / ${formatNumber(nearest.inch, 4)} in) · depth ${formatNumber(input.depth / input.diameter, 1)}×D",
            )
            NumberField("Cutting speed", input.cuttingSpeed, { v -> state.update { it.copy(cuttingSpeed = v) } }, Quantity.CUTTING_SPEED, units, Modifier.fillMaxWidth(),
                autoValue = result.vcRecommended * input.speedPercent / 100.0, min = 1.0)
            if (isReamer) {
                FieldRow {
                    NumberField("Pre-drilled Ø", input.preHoleDiameter.takeIf { it > 0 }, { v -> state.update { it.copy(preHoleDiameter = v ?: 0.0) } },
                        Quantity.LENGTH, units, Modifier.weight(1f), autoValue = input.diameter - DrillingCalculator.reamAllowance(input.diameter),
                    )
                    IntField("Flutes", input.flutes, { n -> state.update { it.copy(flutes = n) } }, Modifier.weight(1f), 2..16)
                }
            }
            MoreOptions(activeOverrides(if (input.cuttingSpeed == null) input.speedPercent else 100.0, input.feedPercent)) {
                FieldRow {
                    if (input.drillType != DrillType.INDEXABLE) {
                        Dropdown("Coating", Coating.entries, input.coating, { c -> state.update { it.copy(coating = c) } }, Modifier.weight(1f), optionLabel = { it.label })
                    }
                    Dropdown("Edge condition", ToolCondition.entries, input.condition, { c -> state.update { it.copy(condition = c) } }, Modifier.weight(1f), optionLabel = { it.label })
                }
                if (!isReamer) {
                    NumberField("Pre-drilled / core Ø (0 = solid)", input.preHoleDiameter, { v -> state.update { it.copy(preHoleDiameter = v ?: 0.0) } },
                        Quantity.LENGTH, units, Modifier.fillMaxWidth(), min = 0.0,
                    )
                }
                PercentSlider("Speed override", input.speedPercent, { p -> state.update { it.copy(speedPercent = p) } })
                if (input.cuttingSpeed != null) SmallNote("Speed override applies only while the cutting speed is blank.")
                PercentSlider("Feed override", input.feedPercent, { p -> state.update { it.copy(feedPercent = p) } })
            }
        }

        SectionCard("Pecking") {
            Text(result.peckAdvice, style = MaterialTheme.typography.bodyMedium)
        }

        FoldCard("Forces & torque", Quantity.FORCE.formatWithUnit(result.thrust, units) + " thrust") {
            QuantityRow("Torque", result.torqueNm, Quantity.TORQUE, units, emphasize = true)
            QuantityRow("Thrust force", result.thrust, Quantity.FORCE, units, emphasize = true)
            QuantityRow("Specific cutting force kc", result.kc, Quantity.STRESS, units)
        }

        FoldCard("Hole details", formatNumber(result.timeMin * 60.0, 1) + " s per hole") {
            ResultRow("Cycle time (one hole)", formatNumber(result.timeMin * 60.0, 1) + " s")
            QuantityRow("Point length", result.pointLength, Quantity.LENGTH, units)
            QuantityRow("Chip thickness per lip", result.chipThickness, Quantity.CHIP_LOAD, units)
            QuantityRow("Material removal rate", result.mrr, Quantity.MRR, units)
        }

        ToolLifeCard(result.toolLife) {
            result.holesPerTool?.let { ResultRow("Holes per drill", formatSignificant(it)) }
            result.toolLifeLength?.let { EstimateRow("Length drilled", it, Quantity.DISTANCE, units) }
        }

        Tips(result.advice)
        SpotDrillCard(settings)
        TextButton(onClick = state::reset, modifier = Modifier.fillMaxWidth()) { Text("Reset drilling inputs") }
    }
}

@Composable
private fun SpotDrillCard(settings: AppSettings) {
    val units = settings.units
    var chamfer by remember { mutableDoubleStateOf(6.0) }
    var angle by remember { mutableDoubleStateOf(90.0) }
    var tip by remember { mutableDoubleStateOf(0.0) }
    FoldCard("Spot / countersink depth", Quantity.LENGTH.formatWithUnit(DrillingCalculator.spotDepth(chamfer, angle, tip), units)) {
        FieldRow {
            NumberField("Chamfer Ø", chamfer, { v -> v?.let { chamfer = it } }, Quantity.LENGTH, units, Modifier.weight(1f))
            NumberField("Included angle", angle, { v -> v?.let { angle = it.coerceIn(20.0, 179.0) } }, Quantity.ANGLE, units, Modifier.weight(1f))
        }
        NumberField("Tip / pilot Ø (0 = sharp)", tip, { v -> tip = v ?: 0.0 }, Quantity.LENGTH, units, Modifier.fillMaxWidth())
        QuantityRow("Plunge depth (Z)", DrillingCalculator.spotDepth(chamfer, angle, tip), Quantity.LENGTH, units, emphasize = true)
        SmallNote("Spot ≈0.1–0.2 mm larger than the drill so the drill lips, not the chisel edge, start the hole. Use spot angle ≥ drill point angle.")
    }
}
