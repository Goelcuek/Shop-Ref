package com.shopref.app

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.shopref.app.ui.reference.ReferencePage
import com.shopref.app.ui.scene.SceneRenderer
import com.shopref.core.calc.DrillType
import com.shopref.core.calc.InsertGrade
import com.shopref.core.calc.MillToolType
import com.shopref.core.calc.MillingCalculator
import com.shopref.core.calc.MillingInput
import com.shopref.core.calc.TapType
import com.shopref.core.material.MaterialLibrary
import com.shopref.core.scene.Camera
import com.shopref.core.scene.SceneBuilder
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Launches the app and walks every screen so a crash anywhere fails CI. */
@RunWith(AndroidJUnit4::class)
class SmokeTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    @Test
    fun allCalculatorTabsRender() {
        rule.onNodeWithText("Milling").assertIsDisplayed()
        for (tab in listOf("DRILL", "TAP", "TURN", "REFERENCE", "MILL")) {
            rule.onNodeWithTag("tab_$tab").performClick()
            rule.waitForIdle()
        }
    }

    private fun pickTool(id: String) {
        rule.onNodeWithTag("changeTool").performScrollTo().performClick()
        rule.onNodeWithTag("tool_$id").performScrollTo().performClick()
        rule.waitForIdle()
    }

    @Test
    fun everyToolCanBePicked() {
        val tools = mapOf(
            "MILL" to MillToolType.entries.map { it.name to it.label }, "DRILL" to DrillType.entries.map { it.name to it.label },
            "TAP" to TapType.entries.map { it.name to it.label }, "TURN" to InsertGrade.entries.map { it.name to it.label },
        )
        for ((tab, choices) in tools) {
            rule.onNodeWithTag("tab_$tab").performClick()
            for ((id, label) in choices.drop(1) + choices.first()) {
                pickTool(id)
                rule.onNodeWithText(label).assertExists()
            }
        }
    }

    @Test
    fun dimensionOnTheDrawingOpensItsInput() {
        waitForDrawing()
        rule.onNodeWithTag("dim_ap").performClick()
        rule.waitForIdle()
        rule.onNode(hasSetTextAction() and hasText("Depth of cut (axial)")).assertIsFocused()
    }

    private fun waitForDrawing() = rule.waitUntil(30_000) { rule.onAllNodesWithTag("sceneImage").fetchSemanticsNodes().isNotEmpty() }

    /** Pictures of the real screens, kept with the test report. */
    @Test
    fun screenshots() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val folder = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir")?.let(::File)
        fun shot(name: String) {
            rule.waitForIdle()
            Thread.sleep(1500)
            val picture = instrumentation.uiAutomation.takeScreenshot()
            if (folder != null && picture != null) {
                folder.mkdirs()
                File(folder, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
        waitForDrawing()
        shot("mill")
        rule.onNodeWithTag("changeTool").performScrollTo().performClick()
        shot("picker")
        rule.onNodeWithTag("tool_FACE_MILL_45").performScrollTo().performClick()
        shot("face-mill")
        rule.onNodeWithText("Tool settings").performScrollTo()
        shot("inputs")
        for (tab in listOf("DRILL", "TAP", "TURN", "REFERENCE")) {
            rule.onNodeWithTag("tab_$tab").performClick()
            if (tab != "REFERENCE") waitForDrawing()
            shot(tab.lowercase())
        }
        rule.onNodeWithTag("tab_MILL").performClick()
        fun night(mode: String) = instrumentation.uiAutomation.executeShellCommand("cmd uimode night $mode").close()
        try {
            night("yes")
            Thread.sleep(5000)
            shot("dark")
        } finally {
            night("no")
        }
    }

    @Test
    fun drawingShowsTheToolInTheCut() {
        val input = MillingInput(MaterialLibrary.default)
        val scene = SceneBuilder.milling(input, MillingCalculator.calculate(input))
        val image = runBlocking { SceneRenderer.render(scene, Camera.framing(scene, 390.0, 250.0, 14.0, 78.0), 390, 250, 0xB4BABF, 0x53585C) }
        assertNotNull("OpenGL drawing failed", image)
        val pixels = image!!.asAndroidBitmap()
        val colours = (0 until 250 step 5).flatMap { y -> (0 until 390 step 5).map { x -> pixels.getPixel(x, y) } }
        assertTrue("background stays clear", colours.any { it == 0 })
        assertTrue("tool and workpiece are shaded", colours.toSet().size > 100)
    }

    @Test
    fun unitToggleAndMaterialPicker() {
        rule.onNodeWithTag("unitsToggle").performClick()
        rule.waitForIdle()
        rule.onNodeWithTag("changeMaterial").performScrollTo().performClick()
        rule.onNodeWithTag("materialSearch").performTextInput("Inconel 718")
        rule.onNodeWithText("Nickel alloy, aged").performClick()
        rule.waitForIdle()
        for (tab in listOf("DRILL", "TAP", "TURN", "MILL")) {
            rule.onNodeWithTag("tab_$tab").performClick()
            rule.waitForIdle()
        }
        rule.onNodeWithTag("unitsToggle").performClick()
    }

    @Test
    fun everyReferencePageOpens() {
        rule.onNodeWithTag("tab_REFERENCE").performClick()
        for (page in ReferencePage.entries) {
            rule.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(page.title))
            rule.onNodeWithText(page.title).performClick()
            rule.waitForIdle()
            rule.onNodeWithContentDescription("Back").performClick()
            rule.waitForIdle()
        }
    }

    @Test
    fun settingsOpen() {
        rule.onNodeWithContentDescription("Settings").performClick()
        rule.onNodeWithText("Milling machine").performScrollTo().assertIsDisplayed()
        rule.onNodeWithContentDescription("Back").performClick()
        rule.onNodeWithText("Milling").assertIsDisplayed()
    }

    @Test
    fun detailsOpenOnTap() {
        rule.onNodeWithText("Mean side force").assertDoesNotExist()
        rule.onNodeWithText("Forces & torque").performScrollTo().performClick()
        rule.onNodeWithText("Mean side force").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("More options").performScrollTo().performClick()
        rule.onNodeWithText("Climb milling").performScrollTo().assertIsDisplayed()
    }
}
