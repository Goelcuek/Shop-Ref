package com.shopref.app.ui.screens

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.shopref.app.state.AppSettings
import com.shopref.app.state.MillingState
import com.shopref.app.state.Session
import com.shopref.app.ui.components.CalculatorLayout
import com.shopref.app.ui.components.Dropdown
import com.shopref.app.ui.components.EstimateRow
import com.shopref.app.ui.components.FieldRow
import com.shopref.app.ui.components.FoldCard
import com.shopref.app.ui.components.ForceChart
import com.shopref.app.ui.components.IntField
import com.shopref.app.ui.components.MoreOptions
import com.shopref.app.ui.components.NumberField
import com.shopref.app.ui.components.PercentSlider
import com.shopref.app.ui.components.QuantityRow
import com.shopref.app.ui.components.ResultRow
import com.shopref.app.ui.components.SectionCard
import com.shopref.app.ui.components.SmallNote
import com.shopref.app.ui.components.SwitchRow
import com.shopref.app.ui.components.Tips
import com.shopref.app.ui.components.ToolChoice
import com.shopref.app.ui.components.ToolLifeCard
import com.shopref.app.ui.components.ToolSelector
import com.shopref.app.ui.components.activeOverrides
import com.shopref.app.ui.components.summaryOf
import com.shopref.app.ui.components.summaryWarnColor
import com.shopref.app.ui.components.toolLifeSummary
import com.shopref.app.ui.components.utilisationColor
import com.shopref.app.ui.scene.DimTag
import com.shopref.app.ui.scene.SceneSpec
import com.shopref.app.ui.scene.dimension
import com.shopref.core.calc.MillStrategy
import com.shopref.core.calc.MillToolType
import com.shopref.core.calc.MillingCalculator
import com.shopref.core.calc.withToolType
import com.shopref.core.scene.SceneBuilder
import com.shopref.core.tooling.ChipLoadLevel
import com.shopref.core.tooling.Coating
import com.shopref.core.tooling.ToolCondition
import com.shopref.core.tooling.ToolMaterial
import com.shopref.core.units.Quantity
import com.shopref.core.units.formatNumber

@Composable
fun MillingScreen(settings: AppSettings, session: Session, state: MillingState, modifier: Modifier = Modifier) {
    val units = settings.units
    val input = state.input.copy(material = session.material, machine = settings.mill, units = units, chipLoadLevel = settings.chipLoadLevel)
    val result = remember(input) { MillingCalculator.calculate(input) }
    val (apAuto, aeAuto) = remember(input) { MillingCalculator.defaultEngagement(input) }

    CalculatorLayout(
        readout = listOf(
            summaryOf("Spindle speed", result.rpm, Quantity.SPINDLE_SPEED, units),
            summaryOf("Feed rate", result.feed, Quantity.FEED_RATE, units),
            summaryOf("Cutting speed", result.vc, Quantity.CUTTING_SPEED, units),
            summaryOf("Chip load", result.fz, Quantity.CHIP_LOAD, units),
            summaryOf("Power", result.powerKw, Quantity.POWER, units, summaryWarnColor(result.powerKw / result.availablePowerKw)),
            toolLifeSummary("Tool life", result.toolLife),
        ),
        advice = result.advice,
        scene = SceneSpec(
            input,
            listOfNotNull(
                DimTag("diameter", "Diameter", Quantity.LENGTH.formatWithUnit(input.diameter, units), left = !input.climb),
                if (input.toolType.isArborMounted(input.diameter)) null else DimTag(
                    "stickout", "Stick-out", Quantity.LENGTH.formatWithUnit(input.stickout ?: MillingCalculator.stickoutOf(input), units), left = !input.climb,
                ),
                DimTag("ae", "Width of cut", Quantity.LENGTH.formatWithUnit(result.ae, units), left = input.climb),
                DimTag("ap", "Depth of cut", Quantity.LENGTH.formatWithUnit(result.ap, units), left = input.climb),
            ),
        ) { SceneBuilder.milling(input, result) },
        session = session,
        modifier = modifier,
        tool = {
            val choices = MillToolType.entries.map { t ->
                val look = input.withToolType(t, units)
                ToolChoice(t, t.label, t.description, if (t.indexable) "Insert cutters" else "Solid tools", listOf(t, look.coating, look.toolMaterial) to {
                    SceneBuilder.milling(look, MillingCalculator.calculate(look))
                })
            }
            ToolSelector("Tool", choices, input.toolType, { t -> state.update { it.withToolType(t, units) } })
        },
    ) {
        SectionCard("Tool settings") {
            val type = input.toolType
            val arbor = type.isArborMounted(input.diameter)
            FieldRow {
                // Insert cutters take carbide, ceramic or PCD inserts; only a disc (T-slot / keyseat) cutter may be HSS.
                val substrates = if (type.indexable && type != MillToolType.DISC) ToolMaterial.entries.filter { !it.isHss } else ToolMaterial.entries
                Dropdown(if (type.indexable) "Insert grade" else "Tool material", substrates, input.toolMaterial, { t -> state.update { it.copy(toolMaterial = t) } }, Modifier.weight(1f),
                    optionLabel = { (if (type.indexable && it == ToolMaterial.CARBIDE) "Carbide insert" else it.label) },
                )
                if (!type.indexable) {
                    Dropdown("Coating", Coating.entries, input.coating, { c -> state.update { it.copy(coating = c) } }, Modifier.weight(1f),
                        optionLabel = { it.label }, optionDetail = { it.description },
                    )
                }
            }
            FieldRow {
                NumberField("Diameter", input.diameter, { v -> v?.let { d -> state.update { it.copy(diameter = d) } } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("diameter"), min = 0.1)
                IntField(if (type.indexable) "Inserts" else "Flutes", input.flutes, { n -> state.update { it.copy(flutes = n) } }, Modifier.weight(1f), 1..40)
            }
            if (type.insertSizeLabel != null || type.hasLeadInput) {
                FieldRow {
                    type.insertSizeLabel?.let { label ->
                        NumberField(label, input.insertSize, { v -> state.update { it.copy(insertSize = v) } }, Quantity.LENGTH, units, Modifier.weight(1f), autoValue = type.defaultInsertSize)
                    }
                    if (type.hasLeadInput) {
                        NumberField("Lead angle κr", input.leadAngleDeg, { v -> state.update { it.copy(leadAngleDeg = v) } }, Quantity.ANGLE, units, Modifier.weight(1f), autoValue = type.defaultLead)
                    }
                }
            }
            when (type) {
                MillToolType.CORNER_RADIUS -> NumberField("Corner radius", input.cornerRadius, { v -> v?.let { r -> state.update { it.copy(cornerRadius = r) } } }, Quantity.LENGTH, units, Modifier.fillMaxWidth())
                MillToolType.CHAMFER -> FieldRow {
                    NumberField("Included angle", input.chamferAngle, { v -> v?.let { a -> state.update { it.copy(chamferAngle = a) } } }, Quantity.ANGLE, units, Modifier.weight(1f))
                    NumberField("Tip diameter", input.chamferTipDiameter, { v -> v?.let { a -> state.update { it.copy(chamferTipDiameter = a) } } }, Quantity.LENGTH, units, Modifier.weight(1f))
                }
                else -> Unit
            }
            if (!arbor) {
                NumberField("Stick-out", input.stickout, { v -> state.update { it.copy(stickout = v) } }, Quantity.LENGTH, units, Modifier.fillMaxWidth().dimension("stickout"), autoValue = MillingCalculator.stickoutOf(input.copy(stickout = null)))
            }
        }

        SectionCard("Cut") {
            Dropdown("Strategy", MillStrategy.entries, input.strategy, { s -> state.update { it.copy(strategy = s, ap = null, ae = null) } },
                Modifier.fillMaxWidth(), optionLabel = { it.label }, optionDetail = { it.description },
            )
            FieldRow {
                NumberField("Depth of cut (axial)", input.ap, { v -> state.update { it.copy(ap = v) } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("ap"), autoValue = apAuto)
                NumberField("Width of cut (radial)", input.ae, { v -> state.update { it.copy(ae = v) } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("ae"), autoValue = aeAuto)
            }
            Dropdown("Cutting level", ChipLoadLevel.entries, settings.chipLoadLevel, settings::updateChipLoadLevel, Modifier.fillMaxWidth(),
                optionLabel = { it.label }, optionDetail = { it.description },
            )
            NumberField("Cutting speed", input.cuttingSpeed, { v -> state.update { it.copy(cuttingSpeed = v) } }, Quantity.CUTTING_SPEED, units, Modifier.fillMaxWidth(),
                autoValue = result.vcRecommended * input.speedPercent / 100.0, min = 1.0)
            MoreOptions(activeOverrides(if (input.cuttingSpeed == null) input.speedPercent else 100.0, input.feedPercent)) {
                PercentSlider("Speed override", input.speedPercent, { p -> state.update { it.copy(speedPercent = p) } })
                if (input.cuttingSpeed != null) SmallNote("Speed override applies only while the cutting speed is blank.")
                PercentSlider("Chip-load override", input.feedPercent, { p -> state.update { it.copy(feedPercent = p) } })
                SwitchRow("Climb milling", input.climb, { c -> state.update { it.copy(climb = c) } }, detail = if (input.climb) "Down-milling (recommended on CNC)" else "Conventional (up-milling)")
                if (!input.toolType.indexable) {
                    NumberField("Flute length", input.fluteLength, { v -> state.update { it.copy(fluteLength = v) } }, Quantity.LENGTH, units, Modifier.fillMaxWidth(), autoValue = MillingCalculator.fluteLengthOf(input.copy(fluteLength = null)))
                }
                FieldRow {
                    if (!input.toolType.indexable) {
                        NumberField("Helix", input.helixDeg, { v -> v?.let { h -> state.update { it.copy(helixDeg = h) } } }, Quantity.ANGLE, units, Modifier.weight(1f))
                    }
                    NumberField("Radial rake", input.rakeDeg, { v -> state.update { it.copy(rakeDeg = v) } }, Quantity.ANGLE, units, Modifier.weight(1f), autoValue = if (input.toolType.indexable) 10.0 else MillingCalculator.defaultRake(input.material))
                }
                FieldRow {
                    if (!input.toolType.isArborMounted(input.diameter)) {
                        NumberField("Shank Ø", input.shankDiameter, { v -> state.update { it.copy(shankDiameter = v) } }, Quantity.LENGTH, units, Modifier.weight(1f), autoValue = input.diameter)
                    }
                    Dropdown("Edge condition", ToolCondition.entries, input.condition, { c -> state.update { it.copy(condition = c) } }, Modifier.weight(1f), optionLabel = { it.label })
                }
            }
        }

        FoldCard("Cut details", "${Quantity.LENGTH.format(result.ap, units)} × ${Quantity.LENGTH.formatWithUnit(result.ae, units)}") {
            QuantityRow("Material removal rate", result.mrr, Quantity.MRR, units)
            QuantityRow("Max chip thickness", result.hmax, Quantity.CHIP_LOAD, units)
            ResultRow("Chip-thinning factor", formatNumber(result.chipThinningFactor, 2) + "×")
            QuantityRow("Effective diameter", result.effectiveDiameter, Quantity.LENGTH, units)
            ResultRow("Engagement angle", formatNumber(result.engagementAngleDeg, 0) + "°")
            QuantityRow("Depth of cut (axial, ap)", result.ap, Quantity.LENGTH, units)
            QuantityRow("Width of cut (radial, ae)", result.ae, Quantity.LENGTH, units)
            if (input.toolType.indexable) ResultRow("Lead angle κr", formatNumber(result.leadAngleDeg, 1) + "°")
            result.apMaxInsert?.let { QuantityRow("Max depth for these inserts", it, Quantity.LENGTH, units) }
        }

        FoldCard("Forces & torque", Quantity.FORCE.formatWithUnit(result.forces.peakFxy, units) + " peak") {
            QuantityRow("Spindle torque (mean)", result.torqueNm, Quantity.TORQUE, units)
            QuantityRow("Spindle torque (peak)", result.forces.peakTorque, Quantity.TORQUE, units)
            QuantityRow("Peak side force", result.forces.peakFxy, Quantity.FORCE, units, emphasize = true)
            QuantityRow("Mean side force", result.forces.meanFxy, Quantity.FORCE, units)
            QuantityRow("Mean feed force Fx", result.forces.meanFx, Quantity.FORCE, units)
            QuantityRow("Mean normal force Fy", result.forces.meanFy, Quantity.FORCE, units)
            QuantityRow("Mean axial force Fz (pull-up)", result.forces.meanFz, Quantity.FORCE, units)
            QuantityRow("Mean specific cutting force kc", result.forces.meanKc, Quantity.STRESS, units)
            ResultRow("Teeth in cut (avg)", formatNumber(result.forces.teethInCut, 2))
            Text("Force over one revolution", style = MaterialTheme.typography.labelLarge)
            ForceChart(result.forces.samples, units)
        }

        if (result.hasDeflection) {
            val over = result.deflection / result.deflectionLimit
            FoldCard(
                "Tool deflection", Quantity.DEFLECTION.formatWithUnit(result.deflection * 1000.0, units),
                valueColor = if (over > 4) MaterialTheme.colorScheme.error else if (over > 1) MaterialTheme.colorScheme.secondary else null,
            ) {
                QuantityRow("Tool deflection", result.deflection * 1000.0, Quantity.DEFLECTION, units, emphasize = true)
                QuantityRow("Guideline for this strategy", result.deflectionLimit * 1000.0, Quantity.DEFLECTION, units)
                QuantityRow("Bending stress", result.bendingStress, Quantity.STRESS, units, valueColor = utilisationColor(result.bendingStress / result.allowableBendingStress))
                QuantityRow("Torsional stress", result.torsionStress, Quantity.STRESS, units)
            }
        }

        ToolLifeCard(result.toolLife) {
            EstimateRow("Feed path within the tool life", result.toolLifePath, Quantity.DISTANCE, units)
            EstimateRow("Metal removed", result.toolLifeVolume, Quantity.VOLUME, units)
        }

        if (input.toolType != MillToolType.DISC) FoldCard("Ramping & plunging", formatNumber(result.rampAngleDeg, 1) + "° ramp") {
            ResultRow("Max ramp angle", formatNumber(result.rampAngleDeg, 1) + "°")
            QuantityRow("Ramp / helix feed", result.rampFeed, Quantity.FEED_RATE, units)
            if (!input.toolType.isArborMounted(input.diameter)) {
                QuantityRow("Plunge feed (centre-cutting)", result.plungeFeed, Quantity.FEED_RATE, units)
                ResultRow("Helical bore Ø",
                    Quantity.LENGTH.format(input.diameter * 1.2, units) + " – " + Quantity.LENGTH.formatWithUnit(input.diameter * 1.8, units),
                )
            }
            result.cuspHeight?.let {
                QuantityRow(if (input.toolType == MillToolType.BALL_END) "Scallop height" else "Theoretical cusp height", it * 1000.0, Quantity.DEFLECTION, units)
            }
        }

        Tips(result.advice)
        TextButton(onClick = state::reset, modifier = Modifier.fillMaxWidth()) { Text("Reset milling inputs") }
    }
}
