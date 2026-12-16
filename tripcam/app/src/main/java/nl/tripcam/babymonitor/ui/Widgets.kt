package nl.tripcam.babymonitor.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import nl.tripcam.babymonitor.config.StreamQuality
import nl.tripcam.babymonitor.history.SoundTimeline
import nl.tripcam.babymonitor.media.LevelMath
import nl.tripcam.babymonitor.monitor.LinkState
import nl.tripcam.babymonitor.service.MonitorState
import nl.tripcam.babymonitor.ui.theme.Sage
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private const val METER_FLOOR = -80f

/** Calm sage loudness bar with a threshold marker. */
@Composable
fun LevelMeter(
    db: Float,
    thresholdDb: Float,
    modifier: Modifier = Modifier,
    height: Dp = 8.dp,
    showThreshold: Boolean = true,
    track: Color = Color.White.copy(alpha = 0.12f),
) {
    val frac = LevelMath.normalized(db, METER_FLOOR)
    val thr = LevelMath.normalized(thresholdDb, METER_FLOOR)
    Canvas(modifier.fillMaxWidth().height(height)) {
        val r = CornerRadius(size.height / 2, size.height / 2)
        drawRoundRect(track, cornerRadius = r)
        val w = size.width * frac
        if (w > 0f) {
            drawRoundRect(
                brush = Brush.horizontalGradient(
                    0f to Sage.SageDeep, thr * 0.8f to Sage.Sage, thr to Sage.Amber, 1f to Sage.Coral,
                    endX = size.width,
                ),
                size = Size(w, size.height), cornerRadius = r,
            )
        }
        if (showThreshold) {
            val x = size.width * thr
            drawLine(Color.White.copy(alpha = 0.85f), Offset(x, -2f), Offset(x, size.height + 2f), strokeWidth = 2.dp.toPx())
        }
    }
}

@Composable
fun StatusDot(color: Color, pulse: Boolean, modifier: Modifier = Modifier, size: Dp = 9.dp) {
    val a = if (pulse) {
        val tr = rememberInfiniteTransition(label = "dot")
        tr.animateFloat(0.35f, 1f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "a").value
    } else 1f
    Box(modifier.size(size).alpha(a).clip(CircleShape).background(color))
}

fun linkColor(s: MonitorState): Color = when {
    s.alarm -> Sage.Coral
    s.simulatedOutage -> Sage.Coral
    s.link == LinkState.LIVE -> Sage.Sage
    s.link == LinkState.RECONNECTING || s.link == LinkState.STALLED || s.link == LinkState.CONNECTING -> Sage.Amber
    else -> Sage.Coral
}

fun linkText(s: MonitorState, subPath: String, mainPath: String): String {
    fun short(p: String) = p.substringBefore('?').trimEnd('/').substringAfterLast('/').ifEmpty { p }
    val q = if (s.quality == StreamQuality.HD) "${short(mainPath)} HD" else "${short(subPath)} SD"
    return when {
        s.simulatedOutage -> "Gesimuleerde uitval"
        s.link == LinkState.LIVE && s.demo -> "Demo • ${s.fps.toInt()} fps"
        s.link == LinkState.LIVE -> "Live • $q • ${s.fps.toInt()} fps"
        s.link == LinkState.RECONNECTING && s.retryInSec > 0 -> "Opnieuw verbinden over ${s.retryInSec} s"
        s.link == LinkState.RECONNECTING -> "Opnieuw verbinden…"
        s.link == LinkState.STALLED -> "Beeld hapert…"
        s.link == LinkState.CONNECTING -> "Verbinden…"
        else -> "Offline"
    }
}

@Composable
fun ConnectionPill(s: MonitorState, subPath: String, mainPath: String, modifier: Modifier = Modifier) {
    val c by animateColorAsState(linkColor(s), label = "pill")
    Row(
        modifier
            .clip(RoundedCornerShape(50))
            .background(Color.Black.copy(alpha = 0.45f))
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        StatusDot(c, pulse = s.link != LinkState.LIVE || s.alarm)
        Spacer(Modifier.width(8.dp))
        Text(linkText(s, subPath, mainPath), color = Color.White, style = MaterialTheme.typography.labelMedium)
    }
}

/** Recomposes every second with the current time. */
@Composable
fun rememberNow(periodMs: Long = 1000): Long {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(periodMs) {
        while (true) {
            now = System.currentTimeMillis()
            delay(periodMs - now % periodMs)
        }
    }
    return now
}

private val tabular = TextStyle(fontFeatureSettings = "tnum")

@Composable
fun ClockText(style: TextStyle, color: Color, modifier: Modifier = Modifier, pattern: String = "HH:mm") {
    val now = rememberNow()
    val fmt = remember(pattern) { SimpleDateFormat(pattern, Locale.getDefault()) }
    Text(fmt.format(Date(now)), style = style.merge(tabular), color = color, modifier = modifier)
}

/** Sound history: area of loudness per bucket, dashed threshold line and VOX peaks. */
@Composable
fun TimelineChart(
    timeline: SoundTimeline,
    windowSec: Int,
    thresholdDb: Float,
    modifier: Modifier = Modifier,
) {
    val now = rememberNow(2000)
    val buckets = 180
    val values = remember(now, windowSec) { timeline.window(now, windowSec, buckets) }
    val peaks = remember(now, windowSec) { timeline.peaksSince(now / 1000 - windowSec) }
    val fill = MaterialTheme.colorScheme.primary
    val grid = MaterialTheme.colorScheme.outlineVariant
    val label = MaterialTheme.colorScheme.onSurfaceVariant
    val fmt = remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }

    androidx.compose.foundation.layout.Column(modifier) {
        Canvas(Modifier.fillMaxWidth().height(150.dp)) {
            val w = size.width; val h = size.height
            fun y(db: Float) = h - h * LevelMath.normalized(db, METER_FLOOR)
            for (i in 1..3) drawLine(grid, Offset(0f, h * i / 4), Offset(w, h * i / 4), strokeWidth = 1f)
            val path = Path()
            var started = false
            val step = w / (buckets - 1)
            values.forEachIndexed { i, v ->
                val x = i * step
                if (v.isNaN()) {
                    if (started) { path.lineTo(x - step, h); path.close(); started = false }
                } else {
                    if (!started) { path.moveTo(x, h); path.lineTo(x, y(v)); started = true } else path.lineTo(x, y(v))
                }
            }
            if (started) { path.lineTo(w, h); path.close() }
            drawPath(path, Brush.verticalGradient(listOf(fill.copy(alpha = 0.75f), fill.copy(alpha = 0.10f))))
            val ty = y(thresholdDb)
            drawLine(Sage.Amber, Offset(0f, ty), Offset(w, ty), strokeWidth = 1.5.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f)))
            val start = now / 1000 - windowSec
            peaks.forEach { pk ->
                val x = ((pk.epochSec - start).toFloat() / windowSec) * w
                drawCircle(Sage.Coral, radius = 4.dp.toPx(), center = Offset(x, y(pk.db)))
                drawCircle(Color.White, radius = 4.dp.toPx(), center = Offset(x, y(pk.db)), style = Stroke(1.dp.toPx()))
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(fmt.format(Date(now - windowSec * 1000L)), color = label, fontSize = 11.sp)
            Text(fmt.format(Date(now - windowSec * 500L)), color = label, fontSize = 11.sp)
            Text("nu", color = label, fontSize = 11.sp)
        }
    }
}
