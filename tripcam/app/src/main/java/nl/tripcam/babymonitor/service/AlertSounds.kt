package nl.tripcam.babymonitor.service

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Synthesized alert sounds (no ringtone files needed).
 * The connection alarm uses USAGE_ALARM so it plays through silent mode / Do Not Disturb
 * (alarms are allowed by default in DND).
 */
class AlertSounds(private val context: Context) {
    private var alarmTrack: AudioTrack? = null
    private var fallback: android.media.Ringtone? = null
    private val vibrator: Vibrator =
        if (Build.VERSION.SDK_INT >= 31) (context.getSystemService(VibratorManager::class.java)).defaultVibrator
        else @Suppress("DEPRECATION") context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator

    val alarmPlaying get() = alarmTrack != null || fallback != null

    fun startAlarm(throughDnd: Boolean, vibrate: Boolean) {
        if (alarmPlaying) return
        if (vibrate) runCatching { vibrate(longArrayOf(0, 600, 400, 600, 400), repeat = 0, alarm = true) }
        try {
            startTone(throughDnd)
        } catch (e: Exception) {
            // Fall back to the phone's own alarm ringtone.
            val uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM)
                ?: android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE)
            val r = android.media.RingtoneManager.getRingtone(context, uri) ?: throw e
            r.audioAttributes = AudioAttributes.Builder()
                .setUsage(if (throughDnd) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION_EVENT).build()
            if (android.os.Build.VERSION.SDK_INT >= 28) r.isLooping = true
            r.play()
            fallback = r
        }
    }

    private fun startTone(throughDnd: Boolean) {
        val rate = 22050
        val pcm = alarmPattern(rate)
        val usage = if (throughDnd) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION_EVENT
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(usage)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(pcm.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()
        try {
            track.write(pcm, 0, pcm.size)
            track.setLoopPoints(0, pcm.size, -1)
            track.play()
        } catch (e: Exception) {
            track.release(); throw e
        }
        alarmTrack = track
    }

    fun stopAlarm() {
        alarmTrack?.let { runCatching { it.stop() }; it.release() }
        alarmTrack = null
        fallback?.let { runCatching { it.stop() } }
        fallback = null
        vibrator.cancel()
    }

    /** Soft two-note chime for VOX. */
    fun chime(vibrate: Boolean) {
        val rate = 22050
        val len = (rate * 0.9).toInt()
        val pcm = ShortArray(len) { i ->
            val t = i / rate.toFloat()
            val a = note(t, 659.25f, 0f) + note(t, 880f, 0.22f)
            (a * 0.28f * 32767).toInt().coerceIn(-32768, 32767).toShort()
        }
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(pcm.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()
        track.write(pcm, 0, pcm.size)
        track.setNotificationMarkerPosition(pcm.size - 1)
        track.setPlaybackPositionUpdateListener(object : AudioTrack.OnPlaybackPositionUpdateListener {
            override fun onMarkerReached(t: AudioTrack) { t.release() }
            override fun onPeriodicNotification(t: AudioTrack) {}
        })
        track.play()
        if (vibrate) vibrate(longArrayOf(0, 120, 120, 120), repeat = -1, alarm = false)
    }

    /** Vibration only (VOX with sound switched off). */
    fun buzz() = vibrate(longArrayOf(0, 120, 120, 120), repeat = -1, alarm = false)

    private fun note(t: Float, f: Float, start: Float): Float {
        val x = t - start
        if (x < 0) return 0f
        return (1 - exp(-x * 80f)) * exp(-x * 4f) * sin(2 * PI * f * x).toFloat()
    }

    private fun alarmPattern(rate: Int): ShortArray {
        // 0.25 s 880 Hz, 0.25 s 660 Hz, twice, then 0.6 s silence
        val seg = (rate * 0.25).toInt()
        val out = ShortArray(seg * 4 + (rate * 0.6).toInt())
        for (k in 0 until 4) {
            val f = if (k % 2 == 0) 880.0 else 660.0
            for (i in 0 until seg) {
                val env = minOf(1.0, i / 200.0, (seg - i) / 200.0)
                out[k * seg + i] = (sin(2 * PI * f * i / rate) * env * 0.8 * 32767).toInt().toShort()
            }
        }
        return out
    }

    private fun vibrate(pattern: LongArray, repeat: Int, alarm: Boolean) {
        if (!vibrator.hasVibrator()) return
        val effect = VibrationEffect.createWaveform(pattern, repeat)
        if (Build.VERSION.SDK_INT >= 33) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(
                if (alarm) VibrationAttributes.USAGE_ALARM else VibrationAttributes.USAGE_NOTIFICATION))
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(effect, AudioAttributes.Builder()
                .setUsage(if (alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION).build())
        }
    }
}
