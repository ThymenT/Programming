package nl.tripcam.babymonitor.media

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer

/**
 * Pass-through processor inside ExoPlayer's audio sink. It sees the decoded PCM *before*
 * the player volume is applied, so the level stays measurable while the sound is muted.
 */
@UnstableApi
class AudioLevelProcessor(
    private val listener: Listener,
) : BaseAudioProcessor() {

    interface Listener {
        /** Called on the playback thread for every decoded buffer. */
        fun onLevel(db: Float)
        /** Raw PCM16 copy for the clip recorder (only while [wantPcm] is true). */
        fun onPcm(data: ByteBuffer, sampleRate: Int, channels: Int) {}
        val wantPcm: Boolean get() = false
    }

    @Volatile var sampleRate = 0; private set
    @Volatile var channels = 0; private set

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) return AudioProcessor.AudioFormat.NOT_SET
        sampleRate = inputAudioFormat.sampleRate
        channels = inputAudioFormat.channelCount
        return inputAudioFormat
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val size = inputBuffer.remaining()
        if (size == 0) return
        listener.onLevel(LevelMath.rmsDb(inputBuffer))
        if (listener.wantPcm) listener.onPcm(inputBuffer.duplicate(), sampleRate, channels)
        val out = replaceOutputBuffer(size)
        out.put(inputBuffer)
        out.flip()
    }
}
