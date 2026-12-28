package com.shopref.core.scene

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** A point or direction (x, y, z). */
internal typealias Vec = DoubleArray

internal const val TAU = 2 * PI

internal fun v(x: Double, y: Double, z: Double): Vec = doubleArrayOf(x, y, z)
internal fun sub(a: Vec, b: Vec): Vec = v(a[0] - b[0], a[1] - b[1], a[2] - b[2])
internal fun dot(a: Vec, b: Vec): Double = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
internal fun cross(a: Vec, b: Vec): Vec = v(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
internal fun length(a: Vec): Double = sqrt(dot(a, a))
internal fun unit(a: Vec): Vec = length(a).let { if (it == 0.0) a else v(a[0] / it, a[1] / it, a[2] / it) }

/** Growing triangle list: six floats per vertex, position then normal. */
internal class Mesh {
    private var data = FloatArray(4096)
    var size = 0
        private set

    fun vertex(p: Vec, n: Vec) {
        if (size + 6 > data.size) data = data.copyOf(data.size * 2)
        for (k in 0..2) {
            data[size + k] = p[k].toFloat()
            data[size + 3 + k] = n[k].toFloat()
        }
        size += 6
    }

    fun toArray(): FloatArray = data.copyOf(size)

    /**
     * Grid surface p(u, v, i, j) as triangles. Corners sharper than about 45° stay crisp because
     * only faces pointing a similar way share a normal.
     */
    fun surface(nu: Int, nv: Int, p: (u: Double, v: Double, i: Int, j: Int) -> Vec): Mesh {
        val w = nu + 1
        val points = Array(w * (nv + 1)) { k -> p((k % w).toDouble() / nu, (k / w).toDouble() / nv, k % w, k / w) }
        fun at(i: Int, j: Int) = points[j * w + i]
        val closed = length(sub(at(0, nv shr 1), at(nu, nv shr 1))) < 1e-4
        val faces = Array<Vec?>(nu * nv) { k ->
            val i = k % nu
            val j = k / nu
            val n = cross(sub(at(i + 1, j + 1), at(i, j)), sub(at(i, j + 1), at(i + 1, j)))
            if (length(n) < 1e-9) null else unit(n)
        }
        fun face(i: Int, j: Int): Vec? {
            val c = if (closed) (i + nu) % nu else i
            return if (c < 0 || j < 0 || c >= nu || j >= nv) null else faces[j * nu + c]
        }
        for (j in 0 until nv) for (i in 0 until nu) {
            val f = face(i, j) ?: continue
            fun normal(di: Int, dj: Int): Vec {
                val sum = v(0.0, 0.0, 0.0)
                for (b in -1..0) for (a in -1..0) {
                    val g = face(i + di + a, j + dj + b)
                    if (g != null && dot(g, f) > 0.7) for (k in 0..2) sum[k] += g[k]
                }
                return unit(sum)
            }
            val a = normal(0, 0)
            val c = normal(1, 1)
            vertex(at(i, j), a); vertex(at(i + 1, j), normal(1, 0)); vertex(at(i + 1, j + 1), c)
            vertex(at(i, j), a); vertex(at(i + 1, j + 1), c); vertex(at(i, j + 1), normal(0, 1))
        }
        return this
    }

    fun quad(a: Vec, b: Vec, c: Vec, d: Vec): Mesh {
        val n = unit(cross(sub(c, a), sub(d, b)))
        for (p in arrayOf(a, b, c, a, c, d)) vertex(p, n)
        return this
    }

    /** Flat polygon by ear clipping; [map] lifts its 2D points into space and [n] is its normal. */
    fun polygon(points: List<DoubleArray>, n: Vec, map: (DoubleArray) -> Vec): Mesh {
        val area = points.indices.sumOf { i ->
            val p = points[i]
            val q = points[(i + 1) % points.size]
            p[0] * q[1] - q[0] * p[1]
        }
        val left = (if (area > 0) points else points.reversed()).toMutableList()
        fun turn(a: DoubleArray, b: DoubleArray, c: DoubleArray) = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        var guard = 0
        while (left.size > 2 && guard < 4000) {
            var cut = false
            for (i in left.indices) {
                guard++
                val a = left[(i + left.size - 1) % left.size]
                val b = left[i]
                val c = left[(i + 1) % left.size]
                val k = turn(a, b, c)
                if (k < -1e-12) continue
                if (k > 1e-12) {
                    if (left.any { p -> p !== a && p !== b && p !== c && turn(a, b, p) > 1e-9 && turn(b, c, p) > 1e-9 && turn(c, a, p) > 1e-9 }) continue
                    for (p in arrayOf(a, b, c)) vertex(map(p), n)
                }
                left.removeAt(i)
                cut = true
                break
            }
            if (!cut) break
        }
        return this
    }

    fun box(x0: Double, x1: Double, y0: Double, y1: Double, z0: Double, z1: Double, map: (Vec) -> Vec = { it }): Mesh {
        fun p(x: Int, y: Int, z: Int) = map(v(if (x == 1) x1 else x0, if (y == 1) y1 else y0, if (z == 1) z1 else z0))
        quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1))
        quad(p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1))
        quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1))
        quad(p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1))
        quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1))
        quad(p(0, 1, 0), p(1, 1, 0), p(1, 0, 0), p(0, 0, 0))
        return this
    }

    /** Prism of a 2D outline with a small bevel. */
    fun prism(outline: List<DoubleArray>, height: Double, bevel: Double, map: (Vec) -> Vec): Mesh {
        val cx = outline.sumOf { it[0] } / outline.size
        val cy = outline.sumOf { it[1] } / outline.size
        val inset = outline.map { p ->
            val k = 1 - bevel / hypot(p[0] - cx, p[1] - cy)
            doubleArrayOf(cx + (p[0] - cx) * k, cy + (p[1] - cy) * k)
        }
        fun m(p: DoubleArray, z: Double) = map(v(p[0], p[1], z))
        fun normal(a: Vec, b: Vec, c: Vec) = unit(cross(sub(b, a), sub(c, a)))
        for (i in outline.indices) {
            val j = (i + 1) % outline.size
            quad(m(outline[i], bevel), m(outline[j], bevel), m(outline[j], height - bevel), m(outline[i], height - bevel))
            quad(m(outline[i], height - bevel), m(outline[j], height - bevel), m(inset[j], height), m(inset[i], height))
            quad(m(inset[i], 0.0), m(inset[j], 0.0), m(outline[j], bevel), m(outline[i], bevel))
        }
        polygon(inset, normal(m(inset[0], height), m(inset[1], height), m(inset[2], height))) { m(it, height) }
        polygon(inset, normal(m(inset[2], 0.0), m(inset[1], 0.0), m(inset[0], 0.0))) { m(it, 0.0) }
        return this
    }

    /** Body of revolution about z from (radius, height) pairs. */
    fun lathe(profile: List<DoubleArray>, segments: Int = 72, dx: Double = 0.0, dy: Double = 0.0): Mesh = surface(segments, profile.size - 1) { u, _, _, j ->
        val a = u * TAU
        v(cos(a) * profile[j][0] + dx, sin(a) * profile[j][0] + dy, profile[j][1])
    }

    /**
     * A fluted tool: [env] gives radius, height and how much of the flute form applies;
     * [n] flutes twist by [twist] radians per unit height.
     */
    fun fluted(env: List<DoubleArray>, n: Int, twist: Double, core: Double, land: Double, ripple: ((Double) -> Double)? = null): Mesh {
        val per = (150.0 / n).let { kotlin.math.floor(it + 0.5) }.toInt().coerceIn(12, 40)
        return surface(n * per, env.size - 1) { u, _, _, j ->
            val (rho, z, mix) = env[j]
            val a = u * TAU + twist * z
            val s = section((u * n) % 1.0, core, land)
            var r = rho * (1 + (s - 1) * mix)
            if (ripple != null) r *= ripple(z)
            v(cos(a) * r, sin(a) * r, z + if (z < 0.5) (1 - s) * 0.35 * rho * mix * max(0.0, 1 - z * 2) else 0.0)
        }
    }
}

/** Flute cross-section: 1 on the land, dropping into the gullet and rising steeply to the cutting edge. */
internal fun section(p: Double, core: Double, land: Double): Double {
    if (p < land) return 1 - 0.025 * (p / land)
    val g = (p - land) / (1 - land)
    val u = if (g < 0.66) abs(cos(g / 0.66 * PI / 2)).pow(1.5) else ((g - 0.66) / 0.34).pow(1.6)
    return core + (0.975 + 0.025 * g - core) * u
}

/** Resamples an outline so long straight stretches carry enough rows for the helix. */
internal fun dense(env: List<DoubleArray>, step: Double): List<DoubleArray> {
    val out = mutableListOf(env[0])
    for (i in 1 until env.size) {
        val a = env[i - 1]
        val b = env[i]
        val k = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]) / step).toInt())
        for (q in 1..k) out += DoubleArray(a.size) { m -> a[m] + (b[m] - a[m]) * (q.toDouble() / k) }
    }
    return out
}

internal fun row(vararg x: Double): DoubleArray = x
