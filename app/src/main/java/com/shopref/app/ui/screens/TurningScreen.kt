package com.shopref.app.ui.screens

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.shopref.app.state.AppSettings
import com.shopref.app.state.Session
import com.shopref.app.state.TurningState
import com.shopref.app.ui.components.CalculatorLayout
import com.shopref.app.ui.components.Dropdown
import com.shopref.app.ui.components.FieldRow
import com.shopref.app.ui.components.FoldCard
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
import com.shopref.core.calc.InsertGrade
import com.shopref.core.calc.TurnOperation
import com.shopref.core.calc.TurningCalculator
import com.shopref.core.scene.SceneBuilder
import com.shopref.core.tooling.ToolCondition
import com.shopref.core.units.Quantity
import com.shopref.core.units.formatNumber
import com.shopref.core.units.formatSignificant

private val noseRadii = listOf(0.2, 0.4, 0.8, 1.2, 1.6, 2.4)

@Composable
fun TurningScreen(settings: AppSettings, session: Session, state: TurningState, modifier: Modifier = Modifier) {
    val units = settings.units
    val input = state.input.copy(material = session.material, machine = settings.lathe, units = units)
    val result = remember(input) { TurningCalculator.calculate(input) }

    CalculatorLayout(
        readout = listOf(
            summaryOf("Spindle speed", result.rpm, Quantity.SPINDLE_SPEED, units),
            summaryOf("Feed rate", result.feedRate, Quantity.FEED_RATE, units),
            summaryOf("Cutting speed", result.vc, Quantity.CUTTING_SPEED, units),
            summaryOf("Feed per rev", result.feed, Quantity.FEED_PER_REV, units),
            summaryOf("Power", result.powerKw, Quantity.POWER, units, summaryWarnColor(result.powerKw / result.availablePowerKw)),
            toolLifeSummary("Tool life", result.toolLife),
        ),
        advice = result.advice,
        scene = SceneSpec(
            input,
            listOf(
                DimTag("diameter", "Diameter", Quantity.LENGTH.formatWithUnit(input.diameter, units), left = true),
                DimTag("lengthOfCut", "Length of cut", Quantity.LENGTH.formatWithUnit(input.lengthOfCut, units), left = false),
                DimTag("ap", "Depth of cut", Quantity.LENGTH.formatWithUnit(result.ap, units), left = false),
            ),
        ) { SceneBuilder.turning(input, result) },
        session = session,
        modifier = modifier,
        tool = {
            val choices = InsertGrade.entries.map { ToolChoice(it, it.label, null, null, null) }
            ToolSelector("Insert grade", choices, input.grade, { g -> state.update { it.copy(grade = g) } })
        },
    ) {
        SectionCard("Operation") {
            FieldRow {
                Dropdown("Operation", TurnOperation.entries, input.operation, { o -> state.update { it.copy(operation = o, ap = null, feed = null) } }, Modifier.weight(1f), optionLabel = { it.label })
                Dropdown("Nose radius rε", noseRadii, input.noseRadius, { r -> state.update { it.copy(noseRadius = r) } }, Modifier.weight(1f),
                    optionLabel = { Quantity.LENGTH.formatWithUnit(it, units, if (units == com.shopref.core.units.UnitSystem.METRIC) 1 else 4) },
                )
            }
        }

        SectionCard("Cut") {
            FieldRow {
                NumberField("Work diameter", input.diameter, { v -> v?.let { d -> state.update { it.copy(diameter = d) } } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("diameter"), min = 0.5)
                NumberField("Length of cut", input.lengthOfCut, { v -> v?.let { l -> state.update { it.copy(lengthOfCut = l) } } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("lengthOfCut"))
            }
            FieldRow {
                NumberField("Depth of cut ap", input.ap, { v -> state.update { it.copy(ap = v) } }, Quantity.LENGTH, units, Modifier.weight(1f).dimension("ap"), autoValue = TurningCalculator.defaultDepth(input))
                NumberField("Feed f", input.feed, { v -> state.update { it.copy(feed = v) } }, Quantity.FEED_PER_REV, units, Modifier.weight(1f), autoValue = TurningCalculator.defaultFeed(input))
            }
            NumberField("Cutting speed", input.cuttingSpeed, { v -> state.update { it.copy(cuttingSpeed = v) } }, Quantity.CUTTING_SPEED, units, Modifier.fillMaxWidth(),
                autoValue = result.vcRecommended * input.speedPercent / 100.0, min = 1.0)
            MoreOptions(activeOverrides(if (input.cuttingSpeed == null) input.speedPercent else 100.0)) {
                PercentSlider("Speed override", input.speedPercent, { p -> state.update { it.copy(speedPercent = p) } })
                if (input.cuttingSpeed != null) SmallNote("Speed override applies only while the cutting speed is blank.")
                NumberField("Entering angle κr", input.enteringAngle, { v -> v?.let { a -> state.update { it.copy(enteringAngle = a) } } }, Quantity.ANGLE, units, Modifier.fillMaxWidth())
                FieldRow {
                    NumberField("Rake angle", input.rakeDeg, { v -> v?.let { a -> state.update { it.copy(rakeDeg = a) } } }, Quantity.ANGLE, units, Modifier.weight(1f))
                    Dropdown("Edge condition", ToolCondition.entries, input.condition, { c -> state.update { it.copy(condition = c) } }, Modifier.weight(1f), optionLabel = { it.label })
                }
            }
        }

        FoldCard("Cut details", Quantity.LENGTH.formatWithUnit(result.ap, units) + " deep") {
            QuantityRow("Depth of cut", result.ap, Quantity.LENGTH, units)
            QuantityRow("Material removal rate", result.mrr, Quantity.MRR, units)
            ResultRow("Cycle time", formatNumber(result.timeMin, 2) + " min")
        }

        FoldCard("Forces & torque", Quantity.FORCE.formatWithUnit(result.fc, units) + " cutting") {
            QuantityRow("Cutting force Fc", result.fc, Quantity.FORCE, units, emphasize = true)
            QuantityRow("Feed force Ff", result.ff, Quantity.FORCE, units)
            QuantityRow("Passive (radial) force Fp", result.fp, Quantity.FORCE, units)
            QuantityRow("Specific cutting force kc", result.kc, Quantity.STRESS, units)
            QuantityRow("Spindle torque", result.torqueNm, Quantity.TORQUE, units)
        }

        FoldCard("Surface finish", "Ra " + Quantity.ROUGHNESS.formatWithUnit(result.raMicron, units)) {
            QuantityRow("Theoretical Ra", result.raMicron, Quantity.ROUGHNESS, units, emphasize = true)
            QuantityRow("Theoretical Rt (peak-to-valley)", result.rtMicron, Quantity.ROUGHNESS, units)
            SmallNote("Real finish is usually 1.5–3× worse than theory.")
        }

        ToolLifeCard(result.toolLife) {
            result.passesPerEdge?.let {
                ResultRow("Passes per edge (${Quantity.LENGTH.formatWithUnit(input.lengthOfCut, units)} each)", formatSignificant(it))
            }
        }

        RaFeedCard(settings)
        Tips(result.advice)
        TextButton(onClick = state::reset, modifier = Modifier.fillMaxWidth()) { Text("Reset turning inputs") }
    }
}

@Composable
private fun RaFeedCard(settings: AppSettings) {
    val units = settings.units
    var ra by remember { mutableDoubleStateOf(1.6) }
    var r by remember { mutableDoubleStateOf(0.8) }
    FoldCard("Feed for a target finish", Quantity.FEED_PER_REV.formatWithUnit(TurningCalculator.feedForRa(ra, r), units)) {
        FieldRow {
            NumberField("Target Ra", ra, { v -> v?.let { ra = it } }, Quantity.ROUGHNESS, units, Modifier.weight(1f), min = 0.01)
            NumberField("Nose radius", r, { v -> v?.let { r = it } }, Quantity.LENGTH, units, Modifier.weight(1f), min = 0.01)
        }
        QuantityRow("Max feed", TurningCalculator.feedForRa(ra, r), Quantity.FEED_PER_REV, units, emphasize = true)
    }
}
