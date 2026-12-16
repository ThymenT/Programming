package nl.tripcam.babymonitor.ui

import android.view.TextureView
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.viewinterop.AndroidView
import nl.tripcam.babymonitor.service.MonitorEngine

/**
 * Live video (TextureView bound to the engine's ExoPlayer, or the demo scene) with
 * pinch-to-zoom up to 4x, panning while zoomed and double-tap to reset.
 */
@Composable
fun VideoSurface(
    engine: MonitorEngine,
    demo: Boolean,
    modifier: Modifier = Modifier,
    zoomEnabled: Boolean = true,
    onTap: () -> Unit = {},
) {
    val st by engine.state.collectAsState()
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val aspect = if (!demo && st.videoWidth > 0 && st.videoHeight > 0) st.videoWidth / st.videoHeight.toFloat() else 16f / 9f

    BoxWithConstraints(modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        val density = LocalDensity.current
        val boxW = with(density) { maxWidth.toPx() }
        val boxH = with(density) { maxHeight.toPx() }
        val contentW = minOf(boxW, boxH * aspect)
        val contentH = contentW / aspect

        fun clamp(o: Offset, s: Float): Offset {
            val mx = maxOf(0f, (contentW * s - boxW) / 2f, (contentW * (s - 1)) / 2f)
            val my = maxOf(0f, (contentH * s - boxH) / 2f, (contentH * (s - 1)) / 2f)
            return Offset(o.x.coerceIn(-mx, mx), o.y.coerceIn(-my, my))
        }

        val gestures = Modifier
            .fillMaxSize()
            .pointerInput(zoomEnabled) {
                detectTapGestures(
                    onTap = { onTap() },
                    onDoubleTap = { scale = 1f; offset = Offset.Zero },
                )
            }
            .then(
                if (zoomEnabled) Modifier.pointerInput(Unit) {
                    detectTransformGestures { _, pan, zoom, _ ->
                        val s = (scale * zoom).coerceIn(1f, 4f)
                        scale = s
                        offset = if (s <= 1.001f) Offset.Zero else clamp(offset + pan, s)
                    }
                } else Modifier
            )

        Box(gestures, contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .aspectRatio(aspect)
                    .graphicsLayer {
                        scaleX = scale; scaleY = scale
                        translationX = offset.x; translationY = offset.y
                    }
            ) {
                if (demo) {
                    var sceneRef by remember { mutableStateOf<DemoSceneView?>(null) }
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx ->
                            DemoSceneView(ctx, crying = { engine.demoCrying }, frozen = { engine.outageActive })
                                .also { sceneRef = it }
                        },
                    )
                    DisposableEffect(sceneRef) {
                        val v = sceneRef
                        if (v != null) engine.frameGrabber = { max -> v.capture(max) }
                        onDispose { if (v != null) engine.frameGrabber = null }
                    }
                } else {
                    var texRef by remember { mutableStateOf<TextureView?>(null) }
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx -> TextureView(ctx).also { engine.attachVideo(it); texRef = it } },
                        onRelease = { engine.detachVideo(it) },
                    )
                    DisposableEffect(texRef) {
                        val v = texRef
                        if (v != null) engine.frameGrabber = { max ->
                            if (!v.isAvailable || v.width == 0) null else {
                                val s = engine.state.value
                                val vw = if (s.videoWidth > 0) s.videoWidth else v.width
                                val vh = if (s.videoHeight > 0) s.videoHeight else v.height
                                val k = minOf(1f, max / vw.toFloat())
                                v.getBitmap((vw * k).toInt().coerceAtLeast(2), (vh * k).toInt().coerceAtLeast(2))
                            }
                        }
                        onDispose { if (v != null) engine.frameGrabber = null }
                    }
                }
            }
        }
    }
}
