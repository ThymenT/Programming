package nl.tripcam.babymonitor.ui

import android.app.Activity
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import nl.tripcam.babymonitor.config.NightFilter
import nl.tripcam.babymonitor.ui.theme.Sage

/** Multiplies everything drawn by the given colour: red or amber night filter. */
fun Modifier.nightFilter(filter: NightFilter): Modifier = if (filter == NightFilter.NONE) this else
    this.graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
        .drawWithContent {
            drawContent()
            drawRect(if (filter == NightFilter.RED) Color(0xFFFF2A00) else Color(0xFFFF9A00), blendMode = BlendMode.Multiply)
        }

/**
 * OLED-black bedside mode: big dim clock, connection dot and a subtle level bar.
 * Lights up (shows the live picture) on tap or when VOX triggers, then dims again.
 */
@Composable
fun NightstandOverlay(vm: MonitorViewModel) {
    val st by vm.engine.state.collectAsState()
    val settings by vm.settings.collectAsState()
    val demo by vm.demo.collectAsState()
    var litUntilToken by remember { mutableIntStateOf(0) }
    var lit by remember { mutableStateOf(false) }
    val activity = LocalContext.current as? Activity

    BackHandler { vm.nightstand = false }

    // Wake on VOX / alarm
    LaunchedEffect(st.wakeCounter) { if (st.wakeCounter > 0) { lit = true; litUntilToken++ } }
    LaunchedEffect(litUntilToken) {
        if (lit) { delay(15_000); if (!vm.engine.state.value.voxActive) lit = false else litUntilToken++ }
    }

    // Dim the backlight while dark.
    DisposableEffect(lit) {
        val w = activity?.window
        val old = w?.attributes?.screenBrightness ?: WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
        w?.attributes = w?.attributes?.apply {
            screenBrightness = if (lit) WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE else 0.02f
        }
        onDispose {
            w?.attributes = w?.attributes?.apply { screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE.takeIf { old < 0 } ?: old }
        }
    }

    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black)
            .nightFilter(settings.nightFilter)
            .pointerInput(Unit) { detectTapGestures { lit = true; litUntilToken++ } }
    ) {
        AnimatedVisibility(lit, enter = fadeIn(tween(600)), exit = fadeOut(tween(1200))) {
            Box(Modifier.fillMaxSize()) {
                VideoSurface(vm.engine, demo, zoomEnabled = false, onTap = { lit = true; litUntilToken++ })
                Row(
                    Modifier.align(Alignment.TopStart).statusBarsPadding().padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StatusDot(linkColor(st), pulse = false)
                    Spacer(Modifier.width(8.dp))
                    ClockText(TextStyle(fontSize = 20.sp), Color.White.copy(alpha = 0.8f))
                }
                LevelMeter(
                    st.levelDb, settings.voxThresholdDb,
                    Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(24.dp),
                    height = 6.dp,
                )
            }
        }
        AnimatedVisibility(!lit, enter = fadeIn(tween(1200)), exit = fadeOut(tween(300))) {
            Column(
                Modifier.fillMaxSize().padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
            ) {
                val dim = Sage.Sage.copy(alpha = 0.55f)
                ClockText(TextStyle(fontSize = 96.sp, fontWeight = FontWeight.Thin), dim)
                ClockText(TextStyle(fontSize = 16.sp), dim.copy(alpha = 0.4f), pattern = "EEEE d MMMM")
                Spacer(Modifier.height(40.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StatusDot(linkColor(st).copy(alpha = 0.6f), pulse = st.link != nl.tripcam.babymonitor.monitor.LinkState.LIVE)
                    Spacer(Modifier.width(10.dp))
                    LevelMeter(
                        st.levelDb, settings.voxThresholdDb, Modifier.width(160.dp), height = 4.dp,
                        showThreshold = false, track = Color.White.copy(alpha = 0.06f),
                    )
                }
            }
        }
        IconButton(
            onClick = { vm.nightstand = false },
            modifier = Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(8.dp),
        ) { Icon(Icons.Filled.Close, "Nachtkastje sluiten", tint = Color.White.copy(alpha = 0.25f)) }
    }
}
