package com.shopref.app.ui.scene

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shopref.app.ui.theme.LocalPanelColors
import com.shopref.core.scene.Camera
import com.shopref.core.scene.SceneModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.withContext
import kotlin.math.hypot

/** A dimension shown on the 3D view: [key] matches a dimension of the scene and an input field. */
data class DimTag(val key: String, val label: String, val value: String, val left: Boolean)

/** What the 3D view shows. [key] changes whenever [build] would give a different model. */
class SceneSpec(val key: Any, val tags: List<DimTag>, val build: () -> SceneModel)

/** Links the dimensions on the drawing with their input boxes. */
class DimensionFocus {
    private val requesters = mutableMapOf<String, FocusRequester>()
    var active by mutableStateOf<String?>(null)

    fun requester(key: String) = requesters.getOrPut(key) { FocusRequester() }
}

val LocalDimensionFocus = staticCompositionLocalOf { DimensionFocus() }

/** Marks an input box as the one behind a dimension on the drawing. */
@Composable
fun Modifier.dimension(key: String): Modifier {
    val focus = LocalDimensionFocus.current
    return focusRequester(focus.requester(key)).onFocusChanged {
        if (it.hasFocus) focus.active = key else if (focus.active == key) focus.active = null
    }
}

private class Frame(val image: ImageBitmap, val camera: Camera, val model: SceneModel)

private val TagWidth = 74.dp
private const val TAG_HEIGHT = 38f

/** The tool in the cut, with its main dimensions. Drag sideways to turn it; tap a dimension to edit it. */
@Composable
fun SceneView(spec: SceneSpec, modifier: Modifier = Modifier) {
    val focus = LocalDimensionFocus.current
    val panel = LocalPanelColors.current
    val density = LocalDensity.current.density
    val current by rememberUpdatedState(spec)
    var frame by remember { mutableStateOf<Frame?>(null) }
    var unavailable by remember { mutableStateOf(false) }
    var turn by remember { mutableStateOf(0.0) }
    if (unavailable) return

    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .height(250.dp)
            .background(panel.stage, MaterialTheme.shapes.small)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.small)
            .clipToBounds()
            .draggable(rememberDraggableState { turn = (turn - it / density * 0.006).coerceIn(-1.6, 1.6) }, Orientation.Horizontal)
            .testTag("sceneView"),
    ) {
        val width = maxWidth.value
        val height = maxHeight.value
        LaunchedEffect(width, height, density, panel) {
            var key: Any? = null
            var model: SceneModel? = null
            // Only the newest state is drawn, so typing and dragging never queue up work.
            snapshotFlow { current to turn }.conflate().collect { (wanted, angle) ->
                val shown = model?.takeIf { key == wanted.key } ?: withContext(Dispatchers.Default) { wanted.build() }
                key = wanted.key
                model = shown
                val camera = Camera.framing(
                    shown, width.toDouble(), height.toDouble(), 14.0, if (shown.wide != null) 56.0 else 78.0,
                    (shown.yaw + angle).coerceIn(-1.35, 1.1),
                )
                val image = SceneRenderer.render(shown, camera, (width * density).toInt(), (height * density).toInt(), panel.sky.toArgb(), panel.ground.toArgb())
                if (image != null) frame = Frame(image, camera, shown) else unavailable = frame == null
            }
        }
        val f = frame ?: return@BoxWithConstraints
        Image(f.image, contentDescription = "3D view of the cut", contentScale = ContentScale.FillBounds, modifier = Modifier.fillMaxSize().testTag("sceneImage"))
        val placed = listOf(true, false).flatMap { left -> place(spec.tags.filter { it.left == left && it.key in f.model.dims }, f, height) }
        val ink = MaterialTheme.colorScheme.onSurface
        val accent = MaterialTheme.colorScheme.primary
        Canvas(Modifier.fillMaxSize()) {
            for (p in placed) {
                val on = focus.active == p.tag.key
                val colour = if (on) accent else ink
                val stroke = (if (on) 2.dp else 1.dp).toPx()
                fun at(x: Float, y: Float) = Offset(x.dp.toPx(), y.dp.toPx())
                fun DrawScope.line(a: Offset, b: Offset, alpha: Float = 1f) = drawLine(colour, a, b, stroke, alpha = alpha)
                val under = p.y + TAG_HEIGHT
                val outer = if (p.tag.left) 6f else width - 6f - TagWidth.value
                val inner = if (p.tag.left) outer + TagWidth.value else outer
                line(at(outer, under), at(outer + TagWidth.value, under), 0.7f)
                line(at(inner, under), at((p.a.first + p.b.first) / 2, (p.a.second + p.b.second) / 2), 0.7f)
                line(at(p.a.first, p.a.second), at(p.b.first, p.b.second))
                val dx = p.b.first - p.a.first
                val dy = p.b.second - p.a.second
                val length = hypot(dx, dy).coerceAtLeast(0.01f)
                val ux = -dy / length * 5
                val uy = dx / length * 5
                for ((x, y) in listOf(p.a, p.b)) line(at(x - ux, y - uy), at(x + ux, y + uy))
            }
        }
        for (p in placed) {
            val on = focus.active == p.tag.key
            val colour = if (on) accent else ink
            Column(
                Modifier
                    .offset(if (p.tag.left) 6.dp else maxWidth - 6.dp - TagWidth, p.y.dp)
                    .width(TagWidth)
                    .height(TAG_HEIGHT.dp)
                    .clickable(onClickLabel = "Edit ${p.tag.label}") { focus.requester(p.tag.key).requestFocus() }
                    .testTag("dim_${p.tag.key}"),
            ) {
                Text(p.tag.label, style = MaterialTheme.typography.labelSmall, color = colour, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(p.tag.value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = colour, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private class Placed(val tag: DimTag, val a: Pair<Float, Float>, val b: Pair<Float, Float>, var y: Float)

/** Puts each tag level with its dimension, then spreads the column so tags never overlap. */
private fun place(tags: List<DimTag>, frame: Frame, height: Float): List<Placed> {
    val gap = TAG_HEIGHT + 10
    val top = 8f
    val placed = tags.map { tag ->
        val (a, b) = frame.model.dims.getValue(tag.key).map(frame.camera::project)
        Placed(tag, a, b, (a.second + b.second) / 2 - TAG_HEIGHT / 2)
    }.sortedBy { it.y }
    var next = top
    for (p in placed) {
        p.y = p.y.coerceAtLeast(next)
        next = p.y + gap
    }
    var limit = height - 10 - TAG_HEIGHT
    for (p in placed.asReversed()) {
        p.y = p.y.coerceAtMost(limit).coerceAtLeast(top)
        limit = p.y - gap
    }
    return placed
}

/** Pictures already drawn for the tool boxes, by tool, finish and theme. */
private val pictures = mutableStateMapOf<Any, ImageBitmap>()

/** Close-up of a tool. [key] identifies everything its look depends on; the space stays empty until it is drawn. */
@Composable
fun ToolPicture(key: Any, modifier: Modifier = Modifier, build: () -> SceneModel) {
    val density = LocalDensity.current.density
    LaunchedEffect(key) {
        if (key in pictures) return@LaunchedEffect
        val model = withContext(Dispatchers.Default) { build() }
        val w = (132 * density).toInt()
        val h = (100 * density).toInt()
        SceneRenderer.render(model, Camera.closeUp(model, 132.0, 100.0), w, h, 0xB4BABF, 0x53585C, toolOnly = true)?.let {
            if (pictures.size > 60) pictures.clear()
            pictures[key] = it
        }
    }
    Box(modifier.background(LocalPanelColors.current.stage, MaterialTheme.shapes.small)) {
        pictures[key]?.let { Image(it, contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize().padding(2.dp)) }
    }
}
