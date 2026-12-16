package nl.tripcam.babymonitor.ui

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import nl.tripcam.babymonitor.TripCamApp
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.onvif.PtzPreset
import nl.tripcam.babymonitor.onvif.OnvifPtzClient
import nl.tripcam.babymonitor.talk.RtspBackchannelClient

enum class Screen { SETUP, MONITOR, SETTINGS, QR_SHARE, QR_SCAN, DEBUG }

data class PtzUi(
    val presets: List<PtzPreset> = emptyList(),
    val loading: Boolean = false,
    val error: String? = null,
    val speed: Float = 0.5f,
)

class MonitorViewModel(app: Application) : AndroidViewModel(app) {
    private val tc = app as TripCamApp
    val engine = tc.engine
    val store = tc.store
    val state = engine.state
    val config = store.config
    val settings = store.settings
    val demo = store.demoMode

    var screen by mutableStateOf(if (store.config.value == null && !store.demoMode.value) Screen.SETUP else Screen.MONITOR)
    var nightstand by mutableStateOf(false)
    var inPip by mutableStateOf(false)
    /** Where QR scanning returns to (setup wizard or settings). */
    var scanReturn: Screen = Screen.SETUP

    private val _ptz = MutableStateFlow(PtzUi())
    val ptz: StateFlow<PtzUi> = _ptz
    private var moveJob: Job? = null

    // ---------------------------------------------------------------- setup

    fun saveConfig(c: CameraConfig) {
        store.saveConfig(c)
        store.setDemoMode(false)
        engine.restart()
        screen = Screen.MONITOR
    }

    fun startDemo() {
        store.setDemoMode(true)
        engine.restart()
        screen = Screen.MONITOR
    }

    fun leaveDemo() {
        engine.stop()
        store.setDemoMode(false)
        screen = if (store.config.value == null) Screen.SETUP else Screen.MONITOR
    }

    /** Checks ONVIF and RTSP reachability + credentials. Returns a human readable report. */
    suspend fun testConnection(c: CameraConfig): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        val onvif = runCatching { OnvifPtzClient(c).let { it.ping() } }.getOrDefault(false)
        val rtsp = runCatching { RtspBackchannelClient(c).checkStream(c.subPath) }
        val rtspText = rtsp.fold(
            onSuccess = { code ->
                when (code) {
                    200 -> "RTSP-stream: OK ✓"
                    401 -> "RTSP-stream: wachtwoord onjuist ✗"
                    404 -> "RTSP-stream: pad '${c.subPath}' niet gevonden ✗"
                    else -> "RTSP-stream: antwoord $code"
                }
            },
            onFailure = { "RTSP-stream: niet bereikbaar op ${c.host}:${c.rtspPort} ✗" }
        )
        val onvifText = if (onvif) "ONVIF (PTZ): bereikbaar ✓" else "ONVIF (PTZ): niet bereikbaar op poort ${c.onvifPort}"
        (rtsp.getOrNull() == 200) to "$rtspText\n$onvifText"
    }

    // ---------------------------------------------------------------- PTZ

    private fun onvif(): OnvifPtzClient? = engine.onvif()

    fun setPtzSpeed(v: Float) = _ptz.update { it.copy(speed = v) }

    fun ptzMove(pan: Float, tilt: Float, zoom: Float = 0f) {
        val client = onvif() ?: return ptzError("PTZ werkt niet in de demo-modus")
        val sp = _ptz.value.speed
        moveJob?.cancel()
        moveJob = viewModelScope.launch {
            runCatching { client.continuousMove(pan * sp, tilt * sp, zoom * sp) }
                .onFailure { ptzError(it.message) }
        }
    }

    fun ptzStop() {
        val client = onvif() ?: return
        viewModelScope.launch {
            moveJob?.join()
            runCatching { client.stop() }.onFailure { ptzError(it.message) }
        }
    }

    fun loadPresets() {
        val client = onvif() ?: return ptzError("PTZ werkt niet in de demo-modus")
        _ptz.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            runCatching { client.presets() }
                .onSuccess { p -> _ptz.update { it.copy(presets = p, loading = false) } }
                .onFailure { ptzError(it.message) }
        }
    }

    fun gotoPreset(p: PtzPreset) {
        val client = onvif() ?: return
        viewModelScope.launch { runCatching { client.gotoPreset(p.token) }.onFailure { ptzError(it.message) } }
    }

    fun savePreset(name: String) {
        val client = onvif() ?: return ptzError("PTZ werkt niet in de demo-modus")
        viewModelScope.launch {
            runCatching { client.setPreset(name) }
                .onSuccess { loadPresets() }
                .onFailure { ptzError(it.message) }
        }
    }

    fun removePreset(p: PtzPreset) {
        val client = onvif() ?: return
        viewModelScope.launch {
            runCatching { client.removePreset(p.token) }.onSuccess { loadPresets() }.onFailure { ptzError(it.message) }
        }
    }

    private fun ptzError(msg: String?) = _ptz.update { it.copy(loading = false, error = msg ?: "PTZ-opdracht mislukt") }
    fun clearPtzError() = _ptz.update { it.copy(error = null) }
}
