package com.shopref.core

import com.shopref.core.calc.DrillType
import com.shopref.core.calc.DrillingInput
import com.shopref.core.calc.InsertGrade
import com.shopref.core.calc.MillToolType
import com.shopref.core.calc.MillingCalculator
import com.shopref.core.calc.MillingInput
import com.shopref.core.calc.TapType
import com.shopref.core.calc.TappingCalculator
import com.shopref.core.calc.TappingInput
import com.shopref.core.calc.TurningCalculator
import com.shopref.core.calc.TurningInput
import com.shopref.core.calc.withToolType
import com.shopref.core.material.MaterialLibrary
import com.shopref.core.reference.Threads
import com.shopref.core.scene.Camera
import com.shopref.core.scene.SceneBuilder
import com.shopref.core.scene.SceneModel
import com.shopref.core.units.UnitSystem
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class SceneTest {
    private val steel = MaterialLibrary.default

    private fun mill(input: MillingInput) = SceneBuilder.milling(input, MillingCalculator.calculate(input))
    private fun tap(input: TappingInput) = SceneBuilder.tapping(input, TappingCalculator.calculate(input))
    private fun turn(input: TurningInput) = SceneBuilder.turning(input, TurningCalculator.calculate(input))

    fun scenes(): Map<String, SceneModel> = buildMap {
        for (t in MillToolType.entries) put("mill ${t.name}", mill(MillingInput(steel).withToolType(t, UnitSystem.METRIC)))
        put("mill SLOT", mill(MillingInput(steel, ae = 12.0)))
        put("mill CONVENTIONAL", mill(MillingInput(steel, climb = false)))
        for (t in DrillType.entries) put("drill ${t.name}", SceneBuilder.drilling(DrillingInput(steel, drillType = t)))
        val m8 = Threads.metricCoarse.first { it.designation == "M8×1.25" }
        for (t in TapType.entries) put("tap ${t.name}", tap(TappingInput(steel, m8, tapType = t)))
        put("tap THROUGH", tap(TappingInput(steel, m8, blindHole = false)))
        for (g in InsertGrade.entries) put("turn ${g.name}", turn(TurningInput(steel, grade = g)))
    }

    @Test
    fun everySetupBuildsAValidModel() {
        for ((name, scene) in scenes()) {
            assertTrue(scene.parts.any { it.tool } && scene.parts.any { !it.tool }, "$name has a tool and a workpiece")
            for (part in scene.parts) {
                assertTrue(part.vertices.isNotEmpty() && part.vertices.size % 18 == 0, "$name: whole triangles")
                assertTrue(part.vertices.all { it.isFinite() }, "$name: finite vertices")
                for (k in part.vertices.indices step 6) {
                    val n = part.vertices[k + 3] * part.vertices[k + 3] + part.vertices[k + 4] * part.vertices[k + 4] + part.vertices[k + 5] * part.vertices[k + 5]
                    assertTrue(abs(n - 1f) < 1e-3f, "$name: unit normals")
                }
            }
        }
    }

    @Test
    fun extremeInputsStillBuild() {
        for (input in listOf(
            MillingInput(steel, diameter = 0.1, flutes = 1), MillingInput(steel, diameter = 300.0, flutes = 40), MillingInput(steel, stickout = 0.1),
            MillingInput(steel, stickout = 900.0, ap = 500.0, ae = 0.001), MillingInput(steel, fluteLength = 0.1, helixDeg = 89.0),
        )) for (t in MillToolType.entries) assertTrue(mill(input.copy(toolType = t)).parts.all { p -> p.vertices.all { it.isFinite() } })
        for (d in listOf(0.0, 0.01, 5000.0)) {
            assertTrue(SceneBuilder.drilling(DrillingInput(steel, depth = d)).parts.all { p -> p.vertices.all { it.isFinite() } })
            assertTrue(turn(TurningInput(steel, lengthOfCut = d, ap = d.coerceAtLeast(0.01))).parts.all { p -> p.vertices.all { it.isFinite() } })
            for (t in listOf(Threads.metricCoarse.first(), Threads.metricCoarse.last())) assertTrue(tap(TappingInput(steel, t, threadDepth = d)).parts.all { p -> p.vertices.all { it.isFinite() } })
        }
    }

    @Test
    fun drawnDimensionsFollowTheInputs() {
        val scene = mill(MillingInput(steel, diameter = 10.0, ap = 5.0, ae = 2.0, stickout = 30.0))
        fun size(key: String) = scene.dims.getValue(key).let { (a, b) -> kotlin.math.sqrt((0..2).sumOf { (a[it] - b[it]) * (a[it] - b[it]) }) * 5.0 }
        assertEquals(10.0, size("diameter"), 1e-9)
        assertEquals(5.0, size("ap"), 1e-9)
        assertEquals(2.0, size("ae"), 1e-9)
        assertEquals(30.0, size("stickout"), 1e-9)
    }

    @Test
    fun dimensionsLandInsideThePicture() {
        for ((name, scene) in scenes()) {
            val camera = Camera.framing(scene, 390.0, 250.0, 14.0, if (scene.wide != null) 56.0 else 78.0)
            for ((key, points) in scene.dims) for (p in points) {
                val (x, y) = camera.project(p)
                assertTrue(x in 0f..390f && y in 0f..250f, "$name $key at $x, $y")
            }
        }
    }
}
