package nl.tripcam.babymonitor.media

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt

object LevelMath {
    const val FLOOR_DB = -90f

    /** RMS level in dBFS of interleaved 16-bit PCM samples (all channels mixed). */
    fun rmsDb(samples: ShortArray, count: Int = samples.size): Float {
        if (count <= 0) return FLOOR_DB
        var sum = 0.0
        for (i in 0 until count) {
            val v = samples[i] / 32768.0
            sum += v * v
        }
        return toDb(sqrt(sum / count))
    }

    /** Same as [rmsDb] but reads little-endian PCM16 from [buf] without moving its position. */
    fun rmsDb(buf: ByteBuffer): Float {
        val b = buf.duplicate().order(ByteOrder.LITTLE_ENDIAN)
        val n = b.remaining() / 2
        if (n == 0) return FLOOR_DB
        var sum = 0.0
        for (i in 0 until n) {
            val v = b.short / 32768.0
            sum += v * v
        }
        return toDb(sqrt(sum / n))
    }

    fun toDb(rms: Double): Float = max(FLOOR_DB, (20 * log10(max(rms, 1e-9))).toFloat())

    /** Maps dBFS onto 0..1 for meters (FLOOR..0). */
    fun normalized(db: Float, floor: Float = -80f): Float = ((db - floor) / -floor).coerceIn(0f, 1f)
}
