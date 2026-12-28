package com.shopref.app.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.shopref.app.state.Session
import com.shopref.app.ui.scene.DimensionFocus
import com.shopref.app.ui.scene.LocalDimensionFocus
import com.shopref.app.ui.scene.SceneSpec
import com.shopref.app.ui.scene.SceneView
import com.shopref.core.calc.Advice

/**
 * The same order on every calculator: results pinned on top, then warnings, the 3D view, tool,
 * material, and finally the inputs and details in [content].
 */
@Composable
fun CalculatorLayout(
    readout: List<SummaryItem>,
    advice: List<Advice>,
    scene: SceneSpec,
    session: Session,
    modifier: Modifier = Modifier,
    tool: @Composable () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    CompositionLocalProvider(LocalDimensionFocus provides remember { DimensionFocus() }) {
        Column(modifier) {
            SummaryBar(readout)
            Column(
                Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Warnings(advice)
                SceneView(scene)
                tool()
                MaterialSelector(session.material, onSelect = session::selectMaterial)
                content()
            }
        }
    }
}
