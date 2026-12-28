package com.shopref.core.scene

import com.shopref.core.calc.DrillType
import com.shopref.core.calc.DrillingInput
import com.shopref.core.calc.InsertGrade
import com.shopref.core.calc.MillToolType
import com.shopref.core.calc.MillingCalculator
import com.shopref.core.calc.MillingInput
import com.shopref.core.calc.MillingResult
import com.shopref.core.calc.TapChamfer
import com.shopref.core.calc.TapType
import com.shopref.core.calc.TappingInput
import com.shopref.core.calc.TappingResult
import com.shopref.core.calc.TurningInput
import com.shopref.core.calc.TurningResult
import com.shopref.core.material.Material
import com.shopref.core.tooling.Coating
import com.shopref.core.tooling.ToolMaterial
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/** Surface colour (0xRRGGBB), roughness and how metallic it is (0–1). */
data class Look(val rgb: Int, val roughness: Double, val metal: Double)

/** One mesh of the scene. [finish] selects the machined surface pattern drawn by the shader. */
class ScenePart(val vertices: FloatArray, val look: Look, val finish: Int = 0, val tool: Boolean = false, val holder: Boolean = false)

/**
 * The tool and workpiece in units of the tool (or bar) radius. [dims] names the dimensions to draw,
 * each as one or two points in the scene.
 */
class SceneModel(
    val parts: List<ScenePart>,
    val centre: DoubleArray,
    /** Half-height to keep in view, and half-width where the scene is wider than tall. */
    val size: Double,
    val wide: Double? = null,
    val yaw: Double = -0.5,
    val pitch: Double = 0.42,
    /** Feed direction and row width of the tool marks on the floor. */
    val marks: DoubleArray = doubleArrayOf(1.0, 1.0, 0.0),
    /** Tool shadow on the stock: on/off, unused, tool length. */
    val shadow: DoubleArray = doubleArrayOf(0.0, 0.0, 0.0),
    val dims: Map<String, List<DoubleArray>>,
)

/** Builds the 3D view of each operation from its inputs and results. The website draws the same shapes. */
object SceneBuilder {
    private val HOLDER = Look(0x2B2F33, 0.3, 0.9)
    private val STEEL = Look(0xD2D6DA, 0.18, 1.0)
    private val INSERT = Look(0xD9A441, 0.24, 1.0)
    private val CERAMIC = Look(0xECE9E0, 0.5, 0.1)
    private val BODY = Look(0x6D7378, 0.34, 1.0)

    /** Coatings and workpieces wear their real colours. */
    private fun coat(c: Coating): Look = when (c) {
        Coating.UNCOATED -> Look(0xC9CCD0, 0.2, 1.0)
        Coating.TIN -> Look(0xE2B04A, 0.22, 1.0)
        Coating.TICN -> Look(0x7D7F92, 0.24, 1.0)
        Coating.TIALN -> Look(0x5B4A63, 0.26, 1.0)
        Coating.ALTIN -> Look(0x4A4653, 0.26, 1.0)
        Coating.ALCRN -> Look(0x787D84, 0.3, 1.0)
        Coating.ALTISIN -> Look(0xB06A3C, 0.24, 1.0)
        Coating.ZRN -> Look(0xDDC888, 0.22, 1.0)
        Coating.TIB2 -> Look(0xB4BAC0, 0.18, 1.0)
        Coating.DLC -> Look(0x33363B, 0.12, 1.0)
        Coating.DIAMOND -> Look(0x55595E, 0.45, 1.0)
    }

    private fun stock(m: Material): Look {
        val t = (m.family.label + " " + m.name).lowercase()
        fun has(vararg w: String) = w.any { it in t }
        return when {
            has("brass") -> Look(0xDCB35C, 0.26, 1.0)
            has("bronze") -> Look(0xC08A52, 0.28, 1.0)
            has("copper") -> Look(0xD98A62, 0.24, 1.0)
            has("graphite") -> Look(0x3A3C3F, 0.6, 0.35)
            has("plastic", "acetal", "nylon", "peek", "polymer", "thermoplastic") -> Look(0xE9E7DD, 0.7, 0.0)
            has("composite", "cfrp", "fibre", "fiber", "carbon-fib") -> Look(0x2C2F31, 0.5, 0.2)
            has("alumin", "magnes") -> Look(0xE6E9EC, 0.24, 1.0)
            has("titan") -> Look(0xA8A39C, 0.32, 1.0)
            has("cast iron", "iron") -> Look(0x83868A, 0.5, 0.85)
            has("nickel", "cobalt", "superalloy") -> Look(0xB9B3A4, 0.3, 1.0)
            has("stainless") -> Look(0xCDD0D2, 0.2, 1.0)
            has("harden", "tool steel") -> Look(0x969BA3, 0.24, 1.0)
            else -> Look(0xB3B9BF, 0.3, 1.0)
        }
    }

    private fun part(look: Look, finish: Int = 0, tool: Boolean = false, holder: Boolean = false, build: Mesh.() -> Unit) =
        ScenePart(Mesh().apply(build).toArray(), look, finish, tool, holder)

    private fun roundInt(x: Double) = floor(x + 0.5).toInt()

    fun milling(i: MillingInput, r: MillingResult): SceneModel {
        val rad = i.diameter / 2
        val type = i.toolType
        val arbor = type.isArborMounted(i.diameter)
        val parts = mutableListOf<ScenePart>()
        val n = i.flutes.coerceIn(1, 24)
        val stickout = i.stickout?.takeIf { it > 0 } ?: MillingCalculator.stickoutOf(i.copy(stickout = null))
        val len = ((if (arbor) rad * 1.25 else stickout) / rad).coerceIn(0.9, 24.0)
        val ap = (r.ap / rad).coerceIn(0.02, len)
        val ae = (r.ae / rad).coerceIn(0.02, 2.0)
        val tip = if (type == MillToolType.CHAMFER) (i.chamferTipDiameter / 2 / rad).coerceIn(0.04, 0.9) else 0.0
        val slope = tan((if (i.chamferAngle > 0) i.chamferAngle else 90.0).coerceIn(20.0, 170.0) * PI / 360)
        val cr = when (type) {
            MillToolType.BALL_END -> 1.0
            MillToolType.CORNER_RADIUS -> (i.cornerRadius / rad).coerceIn(0.01, 1.0)
            else -> 0.015
        }
        // Radius of the cutter at height z.
        fun rho(z: Double) = when {
            type == MillToolType.CHAMFER -> min(1.0, tip + z * slope)
            z < cr -> 1 - cr + sqrt(max(0.0, cr * cr - (cr - z) * (cr - z)))
            else -> 1.0
        }
        if (!type.indexable) {
            val fluteLength = i.fluteLength?.takeIf { it > 0 } ?: MillingCalculator.fluteLengthOf(i.copy(fluteLength = null))
            val fl = max(0.3, min(len - 0.1, fluteLength / rad))
            val env = mutableListOf(row(0.001, 0.0, 1.0))
            if (type == MillToolType.CHAMFER) {
                env += row(tip, 0.0, 1.0)
                env += row(1.0, (1 - tip) / slope, 1.0)
            } else {
                for (k in 0..10) {
                    val a = k / 10.0 * PI / 2
                    env += row(1 - cr + cr * sin(a), cr * (1 - cos(a)), 1.0)
                }
            }
            val zf = max(env.last()[1] + 0.05, fl)
            env += row(1.0, zf, 1.0)
            env += row(1.0, min(zf + 0.7, len), 0.0)
            env += row(1.0, len + 0.4, 0.0)
            val rough = type == MillToolType.ROUGHING_END
            val helix = tan(i.helixDeg.coerceIn(0.0, 60.0) * PI / 180)
            val look = if (i.toolMaterial.isHss && i.coating == Coating.UNCOATED) Look(0xBDB8AE, 0.24, 1.0) else coat(i.coating)
            parts += part(look, tool = true) {
                fluted(
                    dense(env, if (rough) 0.05 else 0.13), n, helix, if (n <= 3) 0.5 else if (n <= 5) 0.6 else 0.72, if (n <= 3) 0.2 else 0.26,
                    if (rough) { z -> 1 - if (z < zf) 0.035 * (0.5 + 0.5 * cos(z * 34)) else 0.0 } else null,
                )
            }
        } else {
            val disc = type == MillToolType.DISC
            val bh = if (disc) ap else min(len, if (arbor) 1.25 else 1.15)
            val insert = ((i.insertSize?.takeIf { it > 0 } ?: type.defaultInsertSize.takeIf { it > 0 } ?: (rad * 0.4)) / rad).coerceIn(0.12, 0.7)
            val w = if (disc) min(0.32, 2.0 / n) else min(insert, 3.4 / n)
            val body = 0.95
            val neck = if (arbor) body * 0.86 else body
            val env = if (disc) {
                listOf(row(0.001, 0.02, 0.0), row(0.4, 0.02, 0.0), row(body, 0.02, 1.0), row(body, bh - 0.02, 1.0), row(0.42, bh - 0.02, 0.0), row(0.42, len + 0.3, 0.0))
            } else {
                listOf(
                    row(0.001, 0.05, 0.0), row(0.45, 0.05, 0.0), row(body - 0.04, 0.05, 1.0), row(body, 0.09, 1.0), row(body, min(bh * 0.8, w * 1.7), 1.0),
                    row(body, min(bh, w * 1.7 + 0.12), 0.0), row(neck, bh, 0.0), row(neck, len + 0.3, 0.0),
                )
            }
            parts += part(BODY, tool = true) { fluted(dense(env, 0.12), n, 0.1, if (disc) 0.8 else 0.66, 0.5) }
            val lead = (r.leadAngleDeg.takeIf { it > 0 } ?: 90.0) * PI / 180
            val h = if (disc) ap else w
            val outline = when {
                type == MillToolType.ROUND_INSERT -> List(22) { q -> row(1 - w / 2 + cos(q / 22.0 * TAU) * w / 2, w / 2 + sin(q / 22.0 * TAU) * w / 2) }
                disc -> listOf(row(1 - w * 0.8, 0.0), row(1.0, 0.0), row(1.0, h), row(1 - w * 0.8, h))
                else -> {
                    val c = cos(min(lead, PI / 2))
                    val s = sin(min(lead, PI / 2))
                    val x0 = 1 - c * w
                    listOf(row(x0, 0.0), row(1.0, s * w), row(1 - s * w, s * w + c * w), row(x0 - s * w, c * w))
                }
            }
            val insertLook = if (i.toolMaterial.isHss) STEEL else if (i.toolMaterial == ToolMaterial.CERAMIC) CERAMIC else INSERT
            parts += part(insertLook, tool = true) {
                val th = (w * 0.3).coerceIn(0.05, 0.16)
                for (k in 0 until n) {
                    val a = k.toDouble() / n * TAU + 0.02
                    val c = cos(a)
                    val s = sin(a)
                    prism(outline, th, 0.012) { (x, z, t) ->
                        val y = -t * 0.85 + th * 0.15
                        v(c * x - s * y, s * x + c * y, z)
                    }
                }
            }
        }
        val hr = if (arbor) 0.92 else 1.55
        parts += part(HOLDER, tool = true, holder = true) {
            lathe(
                listOf(
                    row(if (arbor) 0.8 else 1.02, len), row(hr - 0.12, len), row(hr, len + 0.14), row(hr, len + 1.1), row(hr - 0.06, len + 1.16),
                    row(hr - 0.06, len + 1.3), row(hr + 0.1, len + 1.4), row(hr + 0.25, len + 16),
                ),
            )
        }

        // Stock, in a frame where the feed runs toward +x; climb milling mirrors it so the cutter turns clockwise.
        val sx = if (i.climb) -1.0 else 1.0
        val rt = max(0.05, rho(ap))
        val slot = ae > 1.95
        val yE = rt - min(ae, 2 * rt * 0.9999)
        val bx = 3.1
        val by = max(2.5, yE + 1.5)
        val base = if (arbor) -0.6 else -0.9
        val yF = if (slot) -1.35 else -2.1
        fun m(x: Double, y: Double, z: Double) = v(sx * x, y, z)
        fun start(q: Double) = asin((yE / q).coerceIn(-1.0, 1.0))
        fun wall(u: Double, z: Double): Vec {
            val q = max(0.03, rho(z))
            if (u > 0.8) return v(-bx * ((u - 0.8) / 0.2), q, z)
            val a = start(q) + u / 0.8 * (PI / 2 - start(q))
            return v(q * cos(a), q * sin(a), z)
        }
        val arc = 44
        val shaped = type == MillToolType.BALL_END || type == MillToolType.CORNER_RADIUS || type == MillToolType.CHAMFER
        val look = stock(i.material)
        parts += part(look, 3) {
            surface(arc, if (shaped) 14 else 2) { u, t, _, _ -> wall(u, t * ap).let { m(it[0], it[1], it[2]) } }
        }
        parts += part(look, 1) {
            val outline = mutableListOf(row(bx, yE))
            for (k in 0..arc) outline += wall(k.toDouble() / arc, ap).copyOf(2)
            outline += row(-bx, by)
            outline += row(bx, by)
            polygon(outline, v(0.0, 0.0, 1.0)) { m(it[0], it[1], ap) }
        }
        parts += part(look) {
            val xs = rt * cos(start(rt))
            if (!slot) quad(m(xs, yE, 0.0), m(bx, yE, 0.0), m(bx, yE, ap), m(xs, yE, ap))
            quad(m(bx, yE, 0.0), m(bx, by, 0.0), m(bx, by, ap), m(bx, yE, ap))
            quad(m(-bx, rt, 0.0), m(-bx, by, 0.0), m(-bx, by, ap), m(-bx, rt, ap))
            quad(v(-bx, by, base), v(bx, by, base), v(bx, by, ap), v(-bx, by, ap))
            if (slot) box(-bx, bx, yF, -1.0, 0.0, ap)
        }
        parts += part(look) {
            quad(v(-bx, yF, base), v(bx, yF, base), v(bx, yF, 0.0), v(-bx, yF, 0.0))
            quad(v(bx, yF, base), v(bx, by, base), v(bx, by, 0.0), v(bx, yF, 0.0))
            quad(v(-bx, by, base), v(-bx, yF, base), v(-bx, yF, 0.0), v(-bx, by, 0.0))
        }
        parts += part(look, 2) { quad(v(-bx, yF, 0.0), v(bx, yF, 0.0), v(bx, by, 0.0), v(-bx, by, 0.0)) }
        val edge = if (slot) 1.0 else yE
        val zd = min(len * 0.72, len - 0.3)
        return SceneModel(
            parts, v(0.0, 0.25, min(len * 0.46, 7.0)), max(3.4, len * 0.56 + 0.95),
            marks = v(sx, max(0.1, min(ae, 2.0)), 1.0), shadow = v(1.0, 0.0, len),
            dims = mapOf(
                "ap" to listOf(m(bx, edge, 0.0), m(bx, edge, ap)),
                "ae" to listOf(m(2.2, yE, ap), m(2.2, rt, ap)),
                "stickout" to listOf(v(sx * -1.25, -0.6, 0.0), v(sx * -1.25, -0.6, len)),
                "diameter" to listOf(v(-1.0, 0.0, zd), v(1.0, 0.0, zd)),
            ),
        )
    }

    /** Block cut in half through a hole whose radius is bore(angle, z). */
    private fun sectioned(look: Look, depth: Double, tipZ: Double?, bottom: Double, bx: Double, steps: Int, bore: (Double, Double) -> Double): List<ScenePart> {
        val by = 1.9
        val face = part(look, 4) {
            for (s in listOf(1.0, -1.0)) {
                val outline = mutableListOf(row(s * bx, 0.0))
                for (k in 0..steps) {
                    val z = -(k.toDouble() / steps) * depth
                    outline += row(s * bore(if (s > 0) 0.0 else PI, z), z)
                }
                if (tipZ != null) {
                    outline += row(0.0, tipZ)
                    outline += row(0.0, bottom)
                }
                outline += row(s * bx, bottom)
                polygon(outline, v(0.0, -1.0, 0.0)) { v(it[0], 0.0, it[1]) }
            }
        }
        val wall = part(look, 3) {
            surface(56, steps) { u, t, _, _ ->
                val q = bore(u * PI, -t * depth)
                v(cos(u * PI) * q, sin(u * PI) * q, -t * depth)
            }
            if (tipZ != null) surface(56, 6) { u, t, _, _ ->
                val q = bore(u * PI, -depth) * (1 - t)
                v(cos(u * PI) * q, sin(u * PI) * q, -depth + (tipZ + depth) * t)
            }
        }
        val top = part(look, 1) {
            val ring = mutableListOf(row(bx, 0.0))
            for (k in 0..40) {
                val a = k / 40.0 * PI
                val q = bore(a, 0.0)
                ring += row(cos(a) * q, sin(a) * q)
            }
            ring += listOf(row(-bx, 0.0), row(-bx, by), row(bx, by))
            polygon(ring, v(0.0, 0.0, 1.0)) { v(it[0], it[1], 0.0) }
        }
        val side = part(look) {
            quad(v(bx, 0.0, bottom), v(bx, by, bottom), v(bx, by, 0.0), v(bx, 0.0, 0.0))
            quad(v(-bx, by, bottom), v(-bx, 0.0, bottom), v(-bx, 0.0, 0.0), v(-bx, by, 0.0))
        }
        return listOf(face, wall, top, side)
    }

    fun drilling(i: DrillingInput): SceneModel {
        val rad = i.diameter / 2
        val flat = i.drillType == DrillType.INDEXABLE
        val ream = i.drillType == DrillType.REAMER
        val angle = when (i.drillType) {
            DrillType.HSS_TWIST -> 118.0
            DrillType.COBALT_SPLIT -> 135.0
            DrillType.SPOT -> 90.0
            else -> 140.0
        }
        val d = (i.depth / rad).coerceIn(0.2, 30.0)
        val point = if (flat) 0.08 else if (ream) 0.12 else 1 / tan(angle * PI / 360)
        val len = d + 1.5
        val env = dense(
            listOf(row(0.001, -point, 1.0), row(if (ream) 0.85 else 1.0, if (ream) -0.12 else 0.0, 1.0), row(1.0, 0.02, 1.0), row(1.0, len - 0.6, 1.0), row(1.0, len, 0.0), row(1.0, len + 0.5, 0.0))
                .map { row(it[0], it[1] - d, it[2]) },
            0.14,
        )
        val n = if (ream) i.flutes.coerceIn(2, 12) else 2
        val twist = if (ream) 0.05 else if (flat) 0.18 else 0.62
        val parts = mutableListOf(
            part(if (flat) BODY else coat(i.coating), tool = true) {
                surface(n * if (ream) 22 else 64, env.size - 1) { u, _, _, j ->
                    val (rho, z, mix) = env[j]
                    val th = u * TAU + twist * (z + d)
                    val s = section((u * n) % 1.0, if (ream) 0.76 else 0.3, if (ream) 0.5 else 0.34)
                    val q = rho * (1 + (s - 1) * mix) * 0.985
                    v(cos(th) * q, sin(th) * q, z)
                }
            },
            part(HOLDER, tool = true, holder = true) {
                val z = len - d
                lathe(listOf(row(1.02, z), row(1.5, z), row(1.62, z + 0.14), row(1.62, z + 1.3), row(1.75, z + 1.4), row(1.85, z + 16)))
            },
        )
        if (flat) parts += part(INSERT, tool = true) {
            for (inner in listOf(false, true)) {
                val x0 = if (inner) 0.02 else 0.42
                val x1 = if (inner) 0.6 else 1.0
                val side = if (inner) -1.0 else 1.0
                prism(listOf(row(x0, 0.0), row(x1, 0.0), row(x1, 0.5), row(x0, 0.5)), 0.12, 0.015) { (x, z, t) -> v(side * x, -side * (t - 0.02), z - d - 0.08) }
            }
        }
        parts += sectioned(stock(i.material), d, -d - point, -(d + point + 0.8), 2.7, 2) { _, _ -> 1.0 }
        return SceneModel(
            parts, v(0.0, 0.0, 0.8 - d / 2), max(2.6, d * 0.52 + 1.7),
            dims = mapOf("diameter" to listOf(v(-1.0, -0.2, 0.8), v(1.0, -0.2, 0.8)), "depth" to listOf(v(1.55, 0.0, 0.0), v(1.55, 0.0, -d))),
        )
    }

    fun tapping(i: TappingInput, r: TappingResult): SceneModel {
        val rad = i.thread.majorDiameter / 2
        val p = i.thread.pitch / rad
        val d = max(p * 2, min(14.0, i.threadDepth / rad))
        val rd = (r.drill / 2 / rad).coerceIn(0.4, 0.995)
        val root = 1 - 0.61 * p * 2 * 0.5 * 1.02
        fun wave(a: Double, z: Double): Double {
            val q = z / p - a / TAU
            return (1.18 * (1 - 2 * abs(q - floor(q) - 0.5)) - 0.1).coerceIn(0.0, 1.0)
        }
        val lift = -d * 0.42
        val lt = min(d * 0.75 + 1, 6.0)
        val n = i.flutes.coerceIn(1, 6)
        val form = i.tapType == TapType.FORM
        val twist = when (i.tapType) {
            TapType.SPIRAL_FLUTE -> 0.75
            TapType.SPIRAL_POINT -> -0.04
            else -> 0.0
        }
        val lead = when (i.chamfer) {
            TapChamfer.TAPER -> 8.0
            TapChamfer.PLUG -> 4.0
            TapChamfer.SEMI_BOTTOMING -> 2.5
            TapChamfer.BOTTOMING -> 1.5
        }
        val nz = roundInt(lt / p * 9).coerceIn(40, 220)
        val hz = lift + lt + 2.1
        val parts = mutableListOf(
            part(coat(i.coating), tool = true) {
                surface(n * 34, nz + 14) { u, _, _, j ->
                    val threaded = j <= nz
                    val z = if (threaded) j.toDouble() / nz * lt else lt + (j - nz) / 14.0 * 2.2
                    val th = u * TAU + twist * z
                    val s = section((u * n) % 1.0, if (form) 0.93 else 0.5, 0.52)
                    val k = if (threaded) 1.0 else max(0.0, 1 - (j - nz) / 7.0)
                    val cut = min(1.0, 0.55 + 0.45 * (z / (lead * p)))
                    var q = if (threaded) min(root + (1 - root) * wave(th, z + lift), root + (1 - root) * cut) else 0.86
                    if (z < 0.08) q *= 0.6 + z * 5
                    q *= 1 + (s - 1) * k * if (form) 0.6 else 1.0
                    if (j == 0) q = 0.001
                    v(cos(th) * q * 0.965, sin(th) * q * 0.965, z + lift)
                }
            },
            part(HOLDER, tool = true, holder = true) {
                lathe(listOf(row(0.88, hz), row(1.35, hz), row(1.45, hz + 0.12), row(1.45, hz + 1.2), row(1.6, hz + 1.3), row(1.7, hz + 16)))
            },
        )
        val deep = d + if (i.blindHole) 0.7 else 0.0
        parts += sectioned(
            stock(i.material), deep, if (i.blindHole) -deep - 0.35 else null, if (i.blindHole) -(deep + 0.35 + 0.6) else -d, 2.5,
            roundInt(d / p * 10).coerceIn(30, 260),
        ) { a, z -> if (z < -d) rd else max(rd, root + (1 - root) * wave(a, z)) }
        return SceneModel(
            parts, v(0.0, 0.0, 0.7 - d / 2), max(2.4, d * 0.5 + 1.7),
            dims = mapOf("threadDepth" to listOf(v(1.5, 0.0, 0.0), v(1.5, 0.0, -d)), "drillDiameter" to listOf(v(-rd, 0.0, -d * 0.82), v(rd, 0.0, -d * 0.82))),
        )
    }

    fun turning(i: TurningInput, r: TurningResult): SceneModel {
        val rad = i.diameter / 2
        val ap = (r.ap / rad).coerceIn(0.012, 0.9)
        val len = (i.lengthOfCut / rad).coerceIn(0.6, 6.0)
        val xt = len * 0.42
        val x0 = -0.5
        val q = 1 - ap
        val look = stock(i.material)
        fun bar(look: Look, finish: Int, vararg profile: DoubleArray) = part(look, finish) {
            surface(90, profile.size - 1) { u, _, _, j ->
                val (rr, x) = profile[j]
                v(x, cos(u * TAU) * rr, -sin(u * TAU) * rr)
            }
        }
        val cx = x0 - 0.35
        val parts = mutableListOf(
            bar(look, 0, row(1.0, x0 - 0.4), row(1.0, xt - 0.02), row(q, xt)),
            bar(look, 5, row(q, xt), row(q, len - 0.05), row(q - 0.05, len)),
            bar(look, 6, row(q - 0.05, len), row(0.001, len)),
            bar(Look(0x8B9196, 0.3, 1.0), 0, row(0.4, cx), row(1.95, cx), row(2.05, cx - 0.1), row(2.05, cx - 1.1), row(1.95, cx - 1.2), row(0.001, cx - 1.2)),
            part(Look(0x5D6368, 0.32, 1.0)) {
                for (k in 0 until 3) {
                    val c = cos(k / 3.0 * TAU + 0.5)
                    val s = sin(k / 3.0 * TAU + 0.5)
                    val turn = { p: Vec -> v(p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]) }
                    box(cx - 0.02, cx + 0.62, 1.0, 1.42, -0.27, 0.27, turn)
                    box(cx - 0.02, cx + 0.34, 1.42, 1.85, -0.27, 0.27, turn)
                }
            },
        )
        // 80° insert, tip on the finished diameter, on the operator's side.
        val a1 = PI + (i.enteringAngle.takeIf { it > 0 } ?: 95.0) * PI / 180
        val a2 = a1 + 80 * PI / 180
        val e = 0.62
        val outline = listOf(
            row(xt, -q), row(xt + cos(a1) * e, -q + sin(a1) * e),
            row(xt + (cos(a1) + cos(a2)) * e, -q + (sin(a1) + sin(a2)) * e), row(xt + cos(a2) * e, -q + sin(a2) * e),
        )
        parts += part(if (i.grade == InsertGrade.CERAMIC) CERAMIC else INSERT, tool = true) { prism(outline, 0.17, 0.02) { v(it[0], it[1], it[2] - 0.17) } }
        parts += part(HOLDER, tool = true) { box(xt + 0.1, xt + 0.98, -q - 2.1, -q - 0.3, -0.72, -0.18) }
        parts += part(STEEL, tool = true) {
            lathe(
                listOf(row(0.001, 0.05), row(0.1, 0.05), row(0.13, 0.02), row(0.13, 0.0), row(0.13, -0.05)), 24,
                (outline[0][0] + outline[2][0]) / 2, (outline[0][1] + outline[2][1]) / 2,
            )
        }
        val xa = min(len, xt + 1.25)
        return SceneModel(
            parts, v((len + cx - 0.6) / 2, -0.3, -0.15), max(2.9, (len + 2.6) * 0.46), (len + 3) * 0.62, 0.5, 0.36,
            dims = mapOf(
                "diameter" to listOf(v(x0 + 0.42, 0.0, -1.0), v(x0 + 0.42, 0.0, 1.0)),
                "lengthOfCut" to listOf(v(x0, 0.0, 1.22), v(len, 0.0, 1.22)),
                "ap" to listOf(v(xa, -q, 0.02), v(xa, -1.0, 0.02)),
            ),
        )
    }
}
