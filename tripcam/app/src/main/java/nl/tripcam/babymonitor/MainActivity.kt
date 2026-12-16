package nl.tripcam.babymonitor

import android.app.PictureInPictureParams
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import nl.tripcam.babymonitor.ui.DebugScreen
import nl.tripcam.babymonitor.ui.MonitorScreen
import nl.tripcam.babymonitor.ui.MonitorViewModel
import nl.tripcam.babymonitor.ui.QrScanScreen
import nl.tripcam.babymonitor.ui.QrShareScreen
import nl.tripcam.babymonitor.ui.Screen
import nl.tripcam.babymonitor.ui.SettingsScreen
import nl.tripcam.babymonitor.ui.SetupScreen
import nl.tripcam.babymonitor.ui.theme.TripCamTheme

class MainActivity : ComponentActivity() {
    private val vm: MonitorViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        setContent {
            val settings by vm.settings.collectAsState()
            TripCamTheme(settings.themeMode) { AppRoot(vm, ::enterPip) }
        }

        // Window behaviour follows the monitoring state.
        lifecycleScope.launch {
            vm.state.combine(vm.settings) { s, set -> Triple(s.running, set, s.videoWidth to s.videoHeight) }
                .collect { (running, set, size) ->
                    if (running && set.keepScreenOn) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    // Let VOX/alarm wake-ups show the monitor over the lock screen.
                    if (Build.VERSION.SDK_INT >= 27) {
                        setShowWhenLocked(running && set.voxWakeScreen)
                        setTurnScreenOn(running && set.voxWakeScreen)
                    }
                    updatePipParams(running && set.autoPip && vm.screen == Screen.MONITOR, size.first, size.second)
                }
        }
    }

    private fun pipParams(auto: Boolean, w: Int, h: Int): PictureInPictureParams {
        val ratio = if (w > 0 && h > 0) Rational(w, h) else Rational(16, 9)
        val clamped = when {
            ratio.toFloat() > 2.39f -> Rational(239, 100)
            ratio.toFloat() < 0.42f -> Rational(42, 100)
            else -> ratio
        }
        return PictureInPictureParams.Builder().setAspectRatio(clamped).apply {
            if (Build.VERSION.SDK_INT >= 31) {
                setAutoEnterEnabled(auto)
                setSeamlessResizeEnabled(true)
            }
        }.build()
    }

    private fun updatePipParams(auto: Boolean, w: Int, h: Int) {
        runCatching { setPictureInPictureParams(pipParams(auto, w, h)) }
    }

    fun enterPip() {
        val s = vm.state.value
        runCatching { enterPictureInPictureMode(pipParams(vm.settings.value.autoPip, s.videoWidth, s.videoHeight)) }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // Android 8–11: no auto-enter, so do it manually.
        if (Build.VERSION.SDK_INT < 31 && vm.settings.value.autoPip && vm.state.value.running && vm.screen == Screen.MONITOR) enterPip()
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        vm.inPip = isInPictureInPictureMode
    }
}

@Composable
private fun AppRoot(vm: MonitorViewModel, onPip: () -> Unit) {
    val cfg by vm.config.collectAsState()
    val demo by vm.demo.collectAsState()
    LaunchedEffect(cfg, demo) {
        if (cfg == null && !demo && vm.screen == Screen.MONITOR) vm.screen = Screen.SETUP
    }
    androidx.compose.material3.Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        when (vm.screen) {
            Screen.SETUP -> SetupScreen(vm)
            Screen.MONITOR -> MonitorScreen(vm, onPip)
            Screen.SETTINGS -> SettingsScreen(vm)
            Screen.QR_SHARE -> QrShareScreen(vm)
            Screen.QR_SCAN -> QrScanScreen(vm)
            Screen.DEBUG -> DebugScreen(vm)
        }
    }
}
