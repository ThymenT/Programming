package nl.tripcam.babymonitor.sound

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.talk.RtspBackchannelClient

enum class SoundOutput { PHONE, CAMERA }

data class SoothingState(
    val playing: Boolean = false,
    val sound: SoothingSound = SoothingSound.WHITE,
    val output: SoundOutput = SoundOutput.PHONE,
    val volume: Float = 0.6f,
    val timerMin: Int = 30,
    val remainingSec: Int = 0,
    val error: String? = null,
)

/**
 * Plays a synthesized soothing sound on the phone or streams it to the camera speaker
 * over the RTSP backchannel. A sleep timer fades out over the last 30 seconds.
 */
class SoothingSoundEngine(private val scope: CoroutineScope) {
    private val _state = MutableStateFlow(SoothingState())
    val state: StateFlow<SoothingState> = _state
    private var job: Job? = null
    @Volatile private var volume = 0.6f

    fun setVolume(v: Float) { volume = v; _state.value = _state.value.copy(volume = v) }
    fun setSound(s: SoothingSound) { _state.value = _state.value.copy(sound = s); if (_state.value.playing) restart() }
    fun setOutput(o: SoundOutput) { _state.value = _state.value.copy(output = o); if (_state.value.playing) restart() }
    fun setTimer(min: Int) { _state.value = _state.value.copy(timerMin = min, remainingSec = min * 60) }

    private var config: CameraConfig? = null
    private var viaStreamAudio = false
    private fun restart() { config?.let { stop(); play(it, viaStreamAudio) } }

    fun play(camera: CameraConfig?, viaStreamAudio: Boolean = false) {
        config = camera
        this.viaStreamAudio = viaStreamAudio
        job?.cancel()
        val st = _state.value
        _state.value = st.copy(playing = true, error = null, remainingSec = st.timerMin * 60)
        job = scope.launch(Dispatchers.IO) {
            val endAt = if (st.timerMin > 0) System.currentTimeMillis() + st.timerMin * 60_000L else Long.MAX_VALUE
            val timerJob = launch {
                while (isActive) {
                    val left = ((endAt - System.currentTimeMillis()) / 1000).toInt().coerceAtLeast(0)
                    _state.value = _state.value.copy(remainingSec = if (st.timerMin > 0) left else 0)
                    delay(1000)
                }
            }
            try {
                if (st.output == SoundOutput.CAMERA && camera != null) playToCamera(camera, st.sound, endAt)
                else playToPhone(st.sound, endAt)
            } catch (e: Exception) {
                _state.value = _state.value.copy(error = e.message ?: "Afspelen mislukt")
            } finally {
                timerJob.cancel()
                _state.value = _state.value.copy(playing = false)
            }
        }
    }

    fun stop() {
        job?.cancel(); job = null
        _state.value = _state.value.copy(playing = false)
    }

    private fun fade(endAt: Long): Float {
        val left = endAt - System.currentTimeMillis()
        return if (left > 30_000) 1f else (left / 30_000f).coerceIn(0f, 1f)
    }

    private suspend fun playToPhone(type: SoothingSound, endAt: Long) {
        val rate = 22050
        val gen = Generator.create(type, rate)
        val min = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(maxOf(min, rate / 2))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        val buf = ShortArray(1024)
        var fadeIn = 0f
        try {
            track.play()
            while (scope.isActive && job?.isActive == true && System.currentTimeMillis() < endAt) {
                fadeIn = (fadeIn + 0.02f).coerceAtMost(1f)
                gen.fill(buf, buf.size, volume * fade(endAt) * fadeIn)
                track.write(buf, 0, buf.size)
            }
        } finally {
            runCatching { track.stop() }; track.release()
        }
    }

    private fun playToCamera(camera: CameraConfig, type: SoothingSound, endAt: Long) {
        val gen = Generator.create(type, 8000)
        val session = RtspBackchannelClient(camera, viaStreamAudio).open()
        val buf = ShortArray(160) // 20 ms
        try {
            var next = System.nanoTime()
            while (job?.isActive == true && System.currentTimeMillis() < endAt && !session.closed) {
                gen.fill(buf, buf.size, volume * fade(endAt))
                session.sendPcm(buf, buf.size)
                next += 20_000_000L
                val sleep = (next - System.nanoTime()) / 1_000_000L
                if (sleep > 0) Thread.sleep(sleep)
            }
        } finally {
            session.close()
        }
    }
}
