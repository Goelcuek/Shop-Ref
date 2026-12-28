package com.shopref.core.scene

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.tan

/** A fixed viewpoint: the combined matrix (column by column) for the shader and for placing labels. */
class Camera private constructor(val matrix: FloatArray, val eye: DoubleArray, private val width: Double, private val height: Double) {

    /** Where a point of the scene lands in the picture, in the units the camera was made with. */
    fun project(p: DoubleArray): Pair<Float, Float> {
        fun row(r: Int) = matrix[r] * p[0] + matrix[4 + r] * p[1] + matrix[8 + r] * p[2] + matrix[12 + r]
        val w = row(3)
        return ((row(0) / w * 0.5 + 0.5) * width).toFloat() to ((0.5 - row(1) / w * 0.5) * height).toFloat()
    }

    companion object {
        private val focal = 1 / tan(0.21)

        /** Frames [model] in a picture of [width] × [height], keeping [margin] free above and below and [side] at each side. */
        fun framing(model: SceneModel, width: Double, height: Double, margin: Double, side: Double, yaw: Double = model.yaw): Camera {
            val h = max(60.0, height - 2 * margin)
            val w = max(60.0, width - 2 * side)
            val distance = max(model.size, (model.wide ?: (model.size * 0.92)) * (h / w)) * focal * 1.06
            return look(model.centre, yaw, model.pitch, distance, focal * h / width, focal * h / height, width, height)
        }

        /** Close-up of the cutting end, for the tool picker. */
        fun closeUp(model: SceneModel, width: Double, height: Double): Camera {
            var low = Double.MAX_VALUE
            var radius = 0.0
            for (part in model.parts) if (part.tool && !part.holder) for (k in part.vertices.indices step 6) {
                low = minOf(low, part.vertices[k + 2].toDouble())
                radius = maxOf(radius, abs(part.vertices[k].toDouble()))
            }
            val half = 1.65 * radius
            return look(v(0.0, 0.0, low + half * 0.72), -0.5, 0.3, half * focal, focal * height / width, focal, width, height)
        }

        private fun look(centre: DoubleArray, yaw: Double, pitch: Double, distance: Double, fx: Double, fy: Double, width: Double, height: Double): Camera {
            val z = v(sin(yaw) * cos(pitch), -cos(yaw) * cos(pitch), sin(pitch))
            val eye = DoubleArray(3) { centre[it] + z[it] * distance }
            val x = unit(cross(v(0.0, 0.0, 1.0), z))
            val y = cross(z, x)
            val near = 0.5
            val far = distance + 60
            val matrix = FloatArray(16)
            for (i in 0..3) {
                fun axis(a: Vec) = if (i < 3) a[i] else -dot(a, eye)
                matrix[i * 4] = (fx * axis(x)).toFloat()
                matrix[i * 4 + 1] = (fy * axis(y)).toFloat()
                matrix[i * 4 + 2] = (-(far + near) / (far - near) * axis(z) + if (i == 3) -2 * far * near / (far - near) else 0.0).toFloat()
                matrix[i * 4 + 3] = (-axis(z)).toFloat()
            }
            return Camera(matrix, eye, width, height)
        }
    }
}
