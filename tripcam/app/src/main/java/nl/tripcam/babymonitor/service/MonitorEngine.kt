package nl.tripcam.babymonitor.service

import android.content.Context
import android.graphics.Bitmap
import android.os.PowerManager
import android.os.SystemClock
import android.view.TextureView
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.rtsp.RtspMediaSource
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import nl.tripcam.babymonitor.config.AppSettings
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.config.RtspTransport
import nl.tripcam.babymonitor.config.SecureConfigStore
import nl.tripcam.babymonitor.config.StreamQuality
import nl.tripcam.babymonitor.history.SoundTimeline
import nl.tripcam.babymonitor.media.AudioLevelProcessor
import nl.tripcam.babymonitor.media.ClipRecorder
import nl.tripcam.babymonitor.media.LevelMath
import nl.tripcam.babymonitor.media.MediaSaver
import nl.tripcam.babymonitor.monitor.Backoff
import nl.tripcam.babymonitor.monitor.FailSafeMonitor
import nl.tripcam.babymonitor.monitor.LinkState
import nl.tripcam.babymonitor.monitor.VoxEngine
import nl.tripcam.babymonitor.onvif.OnvifPtzClient
import nl.tripcam.babymonitor.onvif.StreamDiscovery
import nl.tripcam.babymonitor.sound.SoothingSoundEngine
import nl.tripcam.babymonitor.talk.RtspBackchannelClient
import nl.tripcam.babymonitor.talk.TalkController
import nl.tripcam.babymonitor.talk.TalkState
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.random.Random

data class MonitorState(
    val running: Boolean = false,
    val demo: Boolean = false,
    val link: LinkState = LinkState.OFFLINE,
    val quality: StreamQuality = StreamQuality.SD,
    val fps: Float = 0f,
    val videoWidth: Int = 0,
    val videoHeight: Int = 0,
    val levelDb: Float = LevelMath.FLOOR_DB,
    val userMuted: Boolean = false,
    val effectiveMuted: Boolean = false,
    val voxActive: Boolean = false,
    val alarm: Boolean = false,
    val alarmSilenced: Boolean = false,
    val reconnectAttempt: Int = 0,
    val retryInSec: Int = 0,
    val lastError: String? = null,
    val recording: Boolean = false,
    val recordingSec: Int = 0,
    val simulatedOutage: Boolean = false,
    val wakeCounter: Long = 0,
    val backchannel: Boolean? = null,
    val unhealthySec: Int = 0,
)

/**
 * App-wide monitoring engine. Owns the RTSP player, level metering, VOX, the fail-safe
 * watchdog with reconnect/backoff, clip recording and the talk/soothing-sound helpers.
 * Lives as long as the process; [BabyMonitorService] keeps the process in the foreground.
 */
@OptIn(UnstableApi::class)
class MonitorEngine(private val context: Context, val store: SecureConfigStore) {
    private val scope = CoroutineScope(
        SupervisorJob() + Dispatchers.Main.immediate +
            CoroutineExceptionHandler { _, e -> android.util.Log.e("TripCam", "engine error", e) }
    )

    private val _state = MutableStateFlow(MonitorState(quality = store.settings.value.defaultQuality))
    val state: StateFlow<MonitorState> = _state
    private val _messages = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val messages: SharedFlow<String> = _messages

    val timeline = SoundTimeline()
    val talk = TalkController(scope)
    val soothing = SoothingSoundEngine(scope)
    private val alerts = AlertSounds(context)
    private val vox = VoxEngine()
    private val failSafe = FailSafeMonitor()
    private val backoff = Backoff()

    private var player: ExoPlayer? = null
    private var videoView: TextureView? = null
    private var loopJob: Job? = null
    private var reconnectJob: Job? = null
    private var connectStartedMs = 0L
    private var firstFrameSeen = false
    private var lastInputCount = -1
    private var lastFrameMs = -1L
    private var fpsWindowStart = 0L
    private var fpsFrames = 0
    private var displayDb = LevelMath.FLOOR_DB
    private var outageUntil = 0L
    private var forcedLevelUntil = 0L
    private var alarmSilencedAt = 0L
    private var onvifClient: OnvifPtzClient? = null
    private var probedBackchannel = false

    // Demo-mode inputs
    var demoBaseDb = -60f
    private var demoCryUntil = 0L
    val demoCrying: Boolean get() = demoCryUntil > SystemClock.elapsedRealtime()
    val outageActive: Boolean get() = outageUntil > SystemClock.elapsedRealtime()

    // Audio thread -> main thread
    private val maxDbBits = AtomicInteger(java.lang.Float.floatToIntBits(Float.NaN))
    private val lastAudioMs = AtomicLong(-1)

    // Recording
    private var recorder: ClipRecorder? = null
    private var recordJob: Job? = null
    private var recordFile: File? = null

    /** Grabs the current video frame (set by the UI, main thread only). */
    var frameGrabber: ((maxWidth: Int) -> Bitmap?)? = null

    private val levelListener = object : AudioLevelProcessor.Listener {
        override fun onLevel(db: Float) {
            lastAudioMs.set(SystemClock.elapsedRealtime())
            while (true) {
                val cur = maxDbBits.get()
                val curF = java.lang.Float.intBitsToFloat(cur)
                if (!curF.isNaN() && curF >= db) break
                if (maxDbBits.compareAndSet(cur, java.lang.Float.floatToIntBits(db))) break
            }
        }

        override fun onPcm(data: ByteBuffer, sampleRate: Int, channels: Int) {
            recorder?.writePcm(data)
        }

        override val wantPcm: Boolean get() = recorder != null
    }
    private var levelProcessor: AudioLevelProcessor? = null

    init {
        scope.launch {
            store.settings.collect { applySettings(it) }
        }
        scope.launch {
            talk.state.collect { applyVolume() }
        }
    }

    private val settings: AppSettings get() = store.settings.value

    private fun applySettings(s: AppSettings) {
        vox.thresholdDb = s.voxThresholdDb
        vox.debounceMs = s.voxDebounceMs.toLong()
        vox.holdMs = s.voxHoldSec * 1000L
        failSafe.alarmTimeoutMs = s.failSafeTimeoutSec * 1000L
        if (!s.voxEnabled && vox.active) {
            vox.reset(); _state.update { it.copy(voxActive = false) }
        }
        if (!s.failSafeEnabled) stopAlarm(silenced = false)
        applyVolume()
    }

    // ------------------------------------------------------------------ lifecycle

    fun start() {
        if (_state.value.running) return
        val demo = store.demoMode.value
        val cfg = store.config.value
        if (!demo && cfg == null) return
        _state.update {
            it.copy(running = true, demo = demo, link = LinkState.CONNECTING, lastError = null,
                reconnectAttempt = 0, alarm = false, alarmSilenced = false, simulatedOutage = false)
        }
        failSafe.start(SystemClock.elapsedRealtime())
        pathDiscoveryTried = false
        vox.reset()
        backoff.reset()
        ContextCompat.startForegroundService(context, BabyMonitorService.startIntent(context))
        if (!demo) connect() else {
            firstFrameSeen = false
            connectStartedMs = SystemClock.elapsedRealtime()
        }
        loopJob?.cancel()
        loopJob = scope.launch { tickLoop() }
    }

    fun stop() {
        if (!_state.value.running) return
        loopJob?.cancel(); loopJob = null
        reconnectJob?.cancel(); reconnectJob = null
        if (recorder != null) stopRecording()
        releasePlayer()
        stopAlarm(silenced = false)
        talk.stop()
        vox.reset()
        _state.update {
            MonitorState(quality = it.quality, userMuted = it.userMuted)
        }
        context.stopService(BabyMonitorService.stopIntent(context))
    }

    /** Re-reads config/demo mode and restarts if running. */
    fun restart() {
        onvifClient = null
        pathDiscoveryTried = false
        probedBackchannel = false
        if (_state.value.running) { stop(); start() }
    }

    // ------------------------------------------------------------------ player

    private fun connect() {
        val cfg = store.config.value ?: return
        releasePlayer()
        firstFrameSeen = false
        lastInputCount = -1
        connectStartedMs = SystemClock.elapsedRealtime()
        _state.update { it.copy(link = if (it.reconnectAttempt > 0) LinkState.RECONNECTING else LinkState.CONNECTING, retryInSec = 0) }

        val proc = AudioLevelProcessor(levelListener).also { levelProcessor = it }
        val renderers = object : DefaultRenderersFactory(context) {
            override fun buildAudioSink(ctx: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): AudioSink =
                DefaultAudioSink.Builder(ctx)
                    .setAudioProcessors(arrayOf(proc))
                    .build()
        }.setEnableDecoderFallback(true)
        val buf = settings.bufferMs.coerceIn(150, 2000)
        val load = DefaultLoadControl.Builder()
            .setBufferDurationsMs(buf * 2, maxOf(buf * 4, 1000), buf / 2, buf)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()
        val p = ExoPlayer.Builder(context, renderers)
            .setLoadControl(load)
            .build()
        p.setWakeMode(C.WAKE_MODE_NETWORK)
        p.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                _state.update { it.copy(lastError = describe(error)) }
                if (isWrongPath(error) && !pathDiscoveryTried) discoverPathThenReconnect() else scheduleReconnect()
            }

            override fun onVideoSizeChanged(videoSize: VideoSize) {
                if (videoSize.width > 0) _state.update { it.copy(videoWidth = videoSize.width, videoHeight = videoSize.height) }
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) scheduleReconnect()
            }
        })
        val source = RtspMediaSource.Factory()
            .setForceUseRtpTcp(cfg.transport == RtspTransport.TCP)
            .setTimeoutMs(8_000)
            .createMediaSource(MediaItem.fromUri(cfg.rtspUrl(_state.value.quality)))
        p.setMediaSource(source)
        videoView?.let { p.setVideoTextureView(it) }
        p.prepare()
        p.playWhenReady = true
        player = p
        applyVolume()
    }

    private fun releasePlayer() {
        player?.let {
            it.clearVideoTextureView(videoView)
            it.release()
        }
        player = null
        levelProcessor = null
    }

    private var pathDiscoveryTried = false

    private fun isWrongPath(e: PlaybackException): Boolean {
        val msg = generateSequence(e as Throwable) { it.cause }.mapNotNull { it.message }.joinToString(" ")
        return Regex("\\b(404|454)\\b").containsMatchIn(msg)
    }

    /** The camera rejects the stream path: look up the right one, save it and reconnect. */
    private fun discoverPathThenReconnect() {
        pathDiscoveryTried = true
        val cfg = store.config.value ?: return scheduleReconnect()
        releasePlayer()
        _state.update { it.copy(link = LinkState.RECONNECTING, lastError = "Streamadres zoeken…") }
        reconnectJob = scope.launch {
            val found = StreamDiscovery.discover(cfg)
            if (found != null && found.config != cfg) {
                store.saveConfig(found.config)
                _messages.tryEmit("Juiste streamadres gevonden (${found.source}): ${found.config.subPath}")
                _state.update { it.copy(lastError = null) }
                connect()
            } else {
                _state.update { it.copy(lastError = "De camera kent het streampad '${cfg.subPath}' niet. Controleer of RTSP aan staat in de Arenti-app.") }
                reconnectJob = null
                scheduleReconnect()
            }
        }
    }

    private fun describe(e: PlaybackException): String {
        val root = generateSequence(e as Throwable) { it.cause }.last()
        val msg = root.message ?: e.errorCodeName
        return when {
            msg.contains("401") || msg.contains("Unauthorized", true) -> "Inloggen bij de camera mislukt (controleer wachtwoord)"
            isWrongPath(e) -> "Camera kent dit streampad niet (${msg.trim()})"
            e.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED -> "Camera niet bereikbaar op het netwerk"
            e.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT -> "Time-out bij verbinden met de camera"
            else -> msg
        }
    }

    private fun scheduleReconnect() {
        if (!_state.value.running || _state.value.demo || reconnectJob?.isActive == true) return
        if (outageUntil > SystemClock.elapsedRealtime()) return
        releasePlayer()
        val delayMs = backoff.nextDelayMs()
        _state.update { it.copy(link = LinkState.RECONNECTING, reconnectAttempt = backoff.attempt) }
        reconnectJob = scope.launch {
            var left = delayMs
            while (left > 0) {
                _state.update { it.copy(retryInSec = ((left + 999) / 1000).toInt()) }
                delay(minOf(250, left)); left -= 250
            }
            connect()
        }
    }

    fun attachVideo(view: TextureView) {
        videoView = view
        player?.setVideoTextureView(view)
    }

    fun detachVideo(view: TextureView) {
        if (videoView === view) {
            player?.clearVideoTextureView(view)
            videoView = null
        }
    }

    fun setQuality(q: StreamQuality) {
        if (_state.value.quality == q) return
        _state.update { it.copy(quality = q) }
        if (_state.value.running && !_state.value.demo) {
            reconnectJob?.cancel(); backoff.reset()
            _state.update { it.copy(reconnectAttempt = 0) }
            connect()
        }
    }

    // ------------------------------------------------------------------ audio

    fun toggleMute() = setMuted(!_state.value.userMuted)

    fun setMuted(m: Boolean) {
        _state.update { it.copy(userMuted = m) }
        applyVolume()
    }

    private fun applyVolume() {
        val s = _state.value
        val talking = talk.state.value == TalkState.TALKING || talk.state.value == TalkState.CONNECTING
        val muted = (s.userMuted && !(settings.voxAutoUnmute && s.voxActive)) ||
            (talking && settings.talkEchoDamping) || s.simulatedOutage
        player?.volume = if (muted) 0f else 1f
        if (s.effectiveMuted != muted) _state.update { it.copy(effectiveMuted = muted) }
    }

    // ------------------------------------------------------------------ main loop

    private suspend fun tickLoop() {
        fpsWindowStart = SystemClock.elapsedRealtime()
        while (scope.isActive && _state.value.running) {
            // One failing step (e.g. an audio device error) must never stop the watchdog.
            try {
                tick(SystemClock.elapsedRealtime())
            } catch (e: Exception) {
                android.util.Log.e("TripCam", "tick failed", e)
            }
            delay(100)
        }
    }

    private fun tick(now: Long) {
        val s = _state.value
        val outage = outageUntil > now
        if (s.simulatedOutage && !outage) endSimulatedOutage()

        // --- heartbeats
        var newFrames = 0
        if (s.demo) {
            if (!outage) { newFrames = 2; lastFrameMs = now }
        } else {
            val counters = player?.videoDecoderCounters
            val count = counters?.queuedInputBufferCount ?: -1
            if (count >= 0 && lastInputCount >= 0 && count > lastInputCount) newFrames = count - lastInputCount
            if (count >= 0) lastInputCount = count
            if (newFrames > 0 && !outage) lastFrameMs = now
        }
        if (!outage) {
            if (newFrames > 0) failSafe.onFrame(now)
            val la = lastAudioMs.get()
            if (la > 0 && !s.demo) failSafe.onAudio(la)
        }
        fpsFrames += if (outage) 0 else newFrames
        var fps = s.fps
        if (now - fpsWindowStart >= 1000) {
            fps = fpsFrames * 1000f / (now - fpsWindowStart)
            fpsFrames = 0; fpsWindowStart = now
        }

        // --- level
        var level = if (s.demo) demoLevel(now) else {
            val v = java.lang.Float.intBitsToFloat(maxDbBits.getAndSet(java.lang.Float.floatToIntBits(Float.NaN)))
            if (v.isNaN()) LevelMath.FLOOR_DB else v
        }
        if (outage) level = LevelMath.FLOOR_DB
        if (forcedLevelUntil > now) level = maxOf(level, settings.voxThresholdDb + 12f + Random.nextFloat() * 4f)
        displayDb = if (level > displayDb) level else maxOf(level, displayDb - 1.8f)
        timeline.add(System.currentTimeMillis(), level)

        // --- VOX
        if (settings.voxEnabled && s.link == LinkState.LIVE) {
            when (vox.onSample(now, level)) {
                VoxEngine.Event.TRIGGERED -> onVoxTriggered(level)
                VoxEngine.Event.RELEASED -> { _state.update { it.copy(voxActive = false) }; applyVolume() }
                VoxEngine.Event.NONE -> {}
            }
        }

        // --- link state & reconnect
        var link = s.link
        if (lastFrameMs > connectStartedMs && !firstFrameSeen) {
            firstFrameSeen = true
            backoff.reset()
            link = LinkState.LIVE
            _state.update { it.copy(reconnectAttempt = 0, lastError = null) }
            if (!s.demo && !probedBackchannel) probeBackchannel()
        }
        if (firstFrameSeen) {
            link = if (now - lastFrameMs > failSafe.freezeMs) LinkState.STALLED else LinkState.LIVE
            if (link == LinkState.STALLED && !s.demo && !outage) {
                _state.update { it.copy(lastError = "Beeld bevroren — opnieuw verbinden") }
                scheduleReconnect(); link = LinkState.RECONNECTING
            }
        } else if (!s.demo && reconnectJob?.isActive != true && now - connectStartedMs > 12_000 && !outage) {
            _state.update { it.copy(lastError = it.lastError ?: "Geen beeld ontvangen van de camera") }
            scheduleReconnect(); link = LinkState.RECONNECTING
        }
        if (reconnectJob?.isActive == true) link = LinkState.RECONNECTING
        if (outage) link = LinkState.STALLED

        // --- fail-safe alarm
        val verdict = failSafe.evaluate(now)
        val st = _state.value
        if (verdict == FailSafeMonitor.Verdict.ALARM && settings.failSafeEnabled) {
            if (st.alarmSilenced && now - alarmSilencedAt > 5 * 60_000) _state.update { it.copy(alarmSilenced = false) }
            if (!_state.value.alarmSilenced && !st.alarm) startAlarm()
        } else if (verdict == FailSafeMonitor.Verdict.OK && (st.alarm || st.alarmSilenced)) {
            stopAlarm(silenced = false)
            BabyMonitorService.cancelAlarmNotification(context)
        }

        _state.update {
            it.copy(link = link, fps = fps, levelDb = displayDb,
                unhealthySec = (failSafe.unhealthyForMs(now) / 1000).toInt())
        }
    }

    private fun demoLevel(now: Long): Float {
        val base = demoBaseDb + (Random.nextFloat() - 0.5f) * 6f
        if (demoCryUntil > now) {
            val phase = ((demoCryUntil - now) % 1400) / 1400f
            return -18f - phase * 10f + Random.nextFloat() * 4f
        }
        return base
    }

    private fun onVoxTriggered(level: Float) {
        timeline.addPeak(System.currentTimeMillis(), level)
        _state.update { it.copy(voxActive = true, wakeCounter = it.wakeCounter + 1) }
        applyVolume()
        val s = settings
        if (s.voxNotifyLocked) runCatching { BabyMonitorService.notifyVox(context, level) }
        if (s.voxWakeScreen) runCatching { wakeScreen() }
        runCatching { if (s.voxSound) alerts.chime(s.voxVibrate) else if (s.voxVibrate) alerts.buzz() }
    }

    @Suppress("DEPRECATION")
    private fun wakeScreen() {
        val pm = context.getSystemService(PowerManager::class.java)
        if (pm.isInteractive) return
        runCatching {
            pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "TripCam:vox")
                .acquire(10_000)
        }
    }

    private fun startAlarm() {
        val s = settings
        // State and notification first: they must happen even if the sound fails.
        _state.update { it.copy(alarm = true, wakeCounter = it.wakeCounter + 1) }
        runCatching { BabyMonitorService.notifyAlarm(context) }
        runCatching { wakeScreen() }
        runCatching { alerts.startAlarm(s.failSafeThroughDnd, s.failSafeVibrate) }
            .onFailure { android.util.Log.e("TripCam", "alarm sound failed", it) }
    }

    private fun stopAlarm(silenced: Boolean) {
        runCatching { alerts.stopAlarm() }
        if (silenced) alarmSilencedAt = SystemClock.elapsedRealtime()
        _state.update { it.copy(alarm = false, alarmSilenced = silenced) }
    }

    /** User pressed "Alarm stil": quiet until the link recovers (re-arms after 5 min). */
    fun silenceAlarm() {
        stopAlarm(silenced = true)
        BabyMonitorService.cancelAlarmNotification(context)
    }

    private fun probeBackchannel() {
        probedBackchannel = true
        val cfg = store.config.value ?: return
        scope.launch {
            val ok = withContext(Dispatchers.IO) { runCatching { RtspBackchannelClient(cfg).probe() != null }.getOrNull() }
            _state.update { it.copy(backchannel = ok) }
        }
    }

    // ------------------------------------------------------------------ debug / demo

    fun simulateOutage(seconds: Int = 60) {
        if (!_state.value.running) return
        outageUntil = SystemClock.elapsedRealtime() + seconds * 1000L
        _state.update { it.copy(simulatedOutage = true) }
        applyVolume()
        _messages.tryEmit("Stream-uitval gesimuleerd: alarm volgt na ${settings.failSafeTimeoutSec} s")
    }

    fun endSimulatedOutage() {
        outageUntil = 0
        _state.update { it.copy(simulatedOutage = false) }
        applyVolume()
    }

    fun testVox(seconds: Int = 3) {
        forcedLevelUntil = SystemClock.elapsedRealtime() + seconds * 1000L
    }

    fun demoCry(seconds: Int = 6) {
        demoCryUntil = SystemClock.elapsedRealtime() + seconds * 1000L
    }

    fun testAlarmSound() {
        if (alerts.alarmPlaying) { alerts.stopAlarm(); return }
        runCatching { alerts.startAlarm(settings.failSafeThroughDnd, settings.failSafeVibrate) }
            .onFailure { _messages.tryEmit("Alarmgeluid kon niet starten: ${it.message}") }
        scope.launch { delay(3000); if (!_state.value.alarm) alerts.stopAlarm() }
    }

    fun clearTimeline() = timeline.clear()

    // ------------------------------------------------------------------ PTZ

    fun onvif(): OnvifPtzClient? {
        val cfg = store.config.value ?: return null
        return onvifClient ?: OnvifPtzClient(cfg).also { onvifClient = it }
    }

    // ------------------------------------------------------------------ talk

    fun startTalk() {
        val cfg = store.config.value ?: run { _messages.tryEmit("Terugspreken werkt niet in de demo-modus"); return }
        if (_state.value.demo) { _messages.tryEmit("Terugspreken werkt niet in de demo-modus"); return }
        talk.start(cfg, settings.talkViaStreamAudio)
    }

    fun stopTalk() = talk.stop()

    // ------------------------------------------------------------------ snapshots & clips

    fun snapshot() {
        val bmp = frameGrabber?.invoke(1920) ?: run { _messages.tryEmit("Nog geen beeld om op te slaan"); return }
        scope.launch {
            val uri = withContext(Dispatchers.IO) { MediaSaver.saveSnapshot(context, bmp) }
            bmp.recycle()
            _messages.tryEmit(if (uri != null) "Foto opgeslagen in Afbeeldingen/TripCam" else "Foto opslaan mislukt")
        }
    }

    fun toggleRecording() = if (recorder != null) stopRecording() else startRecording()

    private fun startRecording() {
        val probe = frameGrabber?.invoke(1280) ?: run { _messages.tryEmit("Nog geen beeld om op te nemen"); return }
        val w = probe.width; val h = probe.height
        probe.recycle()
        val proc = levelProcessor
        val rate = if (_state.value.demo) 0 else proc?.sampleRate ?: 0
        val ch = if (_state.value.demo) 0 else proc?.channels ?: 0
        val dir = File(context.cacheDir, "clips").apply { mkdirs() }
        val file = File(dir, "clip_${System.currentTimeMillis()}.mp4")
        val rec = ClipRecorder(file, w, h, rate, ch)
        try {
            rec.start()
        } catch (e: Exception) {
            _messages.tryEmit("Opname starten mislukt: ${e.message}")
            return
        }
        recorder = rec
        recordFile = file
        val started = SystemClock.elapsedRealtime()
        _state.update { it.copy(recording = true, recordingSec = 0) }
        recordJob = scope.launch {
            while (isActive) {
                frameGrabber?.invoke(1280)?.let { rec.drawFrame(it) }
                val sec = ((SystemClock.elapsedRealtime() - started) / 1000).toInt()
                if (sec != _state.value.recordingSec) _state.update { it.copy(recordingSec = sec) }
                if (sec >= MAX_CLIP_SEC) { stopRecording(); break }
                delay(66)
            }
        }
    }

    private fun stopRecording() {
        val rec = recorder ?: return
        recorder = null
        recordJob?.cancel(); recordJob = null
        _state.update { it.copy(recording = false) }
        val file = recordFile
        scope.launch {
            val uri = withContext(Dispatchers.IO) {
                val ok = runCatching { rec.stop() }.getOrDefault(false)
                if (ok && file != null) MediaSaver.saveClip(context, file) else { file?.delete(); null }
            }
            _messages.tryEmit(if (uri != null) "Clip opgeslagen in Films/TripCam" else "Clip opslaan mislukt")
        }
    }

    companion object {
        const val MAX_CLIP_SEC = 300
    }
}
