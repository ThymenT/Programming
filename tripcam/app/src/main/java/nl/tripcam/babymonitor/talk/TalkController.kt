package nl.tripcam.babymonitor.talk

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import nl.tripcam.babymonitor.config.CameraConfig

enum class TalkState { IDLE, CONNECTING, TALKING, UNSUPPORTED, ERROR }

/** Push-to-talk: microphone (8 kHz, echo-cancelled) -> G.711 -> RTSP backchannel. */
class TalkController(private val scope: CoroutineScope) {
    private val _state = MutableStateFlow(TalkState.IDLE)
    val state: StateFlow<TalkState> = _state
    var lastError: String? = null; private set
    private var job: Job? = null
    @Volatile private var wantTalk = false

    @SuppressLint("MissingPermission") // checked by the UI before calling start()
    fun start(config: CameraConfig, viaStreamAudio: Boolean = false) {
        if (job?.isActive == true) { wantTalk = true; return }
        wantTalk = true
        _state.value = TalkState.CONNECTING
        job = scope.launch(Dispatchers.IO) {
            var session: RtspBackchannelClient.Session? = null
            var rec: AudioRecord? = null
            try {
                session = RtspBackchannelClient(config, viaStreamAudio).open()
                if (!wantTalk) return@launch
                val rate = 8000
                val min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
                rec = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_COMMUNICATION, rate,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, 3200)
                )
                if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(rec.audioSessionId)?.enabled = true
                if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(rec.audioSessionId)?.enabled = true
                rec.startRecording()
                _state.value = TalkState.TALKING
                val buf = ShortArray(160)
                while (isActive && wantTalk && !session.closed) {
                    val n = rec.read(buf, 0, buf.size)
                    if (n > 0) session.sendPcm(buf, n)
                }
                _state.value = TalkState.IDLE
            } catch (e: BackchannelUnsupportedException) {
                lastError = e.message
                _state.value = TalkState.UNSUPPORTED
            } catch (e: Exception) {
                lastError = e.message ?: e.javaClass.simpleName
                _state.value = TalkState.ERROR
            } finally {
                runCatching { rec?.stop() }; runCatching { rec?.release() }
                runCatching { session?.close() }
            }
        }
    }

    fun stop() {
        wantTalk = false
        if (_state.value == TalkState.CONNECTING || _state.value == TalkState.TALKING) {
            // the loop exits on its own; reflect idle right away for the UI
            _state.value = TalkState.IDLE
        }
    }

    fun resetError() {
        if (_state.value == TalkState.ERROR || _state.value == TalkState.UNSUPPORTED) _state.value = TalkState.IDLE
    }
}
