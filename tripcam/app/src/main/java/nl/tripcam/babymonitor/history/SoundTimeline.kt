package nl.tripcam.babymonitor.history

/**
 * Ring buffer of one loudness value per second (the loudest RMS seen in that second),
 * covering the last 8 hours, plus the list of VOX peak events.
 */
class SoundTimeline(val capacitySec: Int = 8 * 3600) {
    data class Peak(val epochSec: Long, val db: Float)

    private val values = FloatArray(capacitySec) { Float.NaN }
    private var headSec = -1L          // epoch second of the newest slot
    private var currentMax = Float.NaN
    private val peaks = ArrayDeque<Peak>()

    @Synchronized
    fun add(epochMs: Long, db: Float) {
        val sec = epochMs / 1000
        if (headSec < 0) headSec = sec
        if (sec > headSec) {
            commit()
            val toClear = (sec - headSec - 1).coerceAtMost(capacitySec.toLong())
            for (i in 1..toClear) values[idx(headSec + i)] = Float.NaN
            headSec = sec
            currentMax = Float.NaN
        } else if (sec < headSec) return
        if (currentMax.isNaN() || db > currentMax) currentMax = db
        values[idx(headSec)] = currentMax
    }

    @Synchronized
    fun addPeak(epochMs: Long, db: Float) {
        peaks.addLast(Peak(epochMs / 1000, db))
        val oldest = epochMs / 1000 - capacitySec
        while (peaks.isNotEmpty() && peaks.first().epochSec < oldest) peaks.removeFirst()
    }

    private fun commit() { if (headSec >= 0 && !currentMax.isNaN()) values[idx(headSec)] = currentMax }
    private fun idx(sec: Long) = Math.floorMod(sec, capacitySec.toLong()).toInt()

    /**
     * The last [windowSec] seconds ending at [nowEpochMs], reduced to [buckets] values
     * (max per bucket; NaN where no data).
     */
    @Synchronized
    fun window(nowEpochMs: Long, windowSec: Int, buckets: Int): FloatArray {
        val out = FloatArray(buckets) { Float.NaN }
        if (headSec < 0) return out
        val end = nowEpochMs / 1000
        val start = end - windowSec + 1
        for (s in start..end) {
            if (s > headSec || s <= headSec - capacitySec) continue
            val v = values[idx(s)]
            if (v.isNaN()) continue
            val b = ((s - start) * buckets / windowSec).toInt().coerceIn(0, buckets - 1)
            if (out[b].isNaN() || v > out[b]) out[b] = v
        }
        return out
    }

    @Synchronized
    fun peaksSince(epochSec: Long): List<Peak> = peaks.filter { it.epochSec >= epochSec }

    @Synchronized
    fun clear() {
        values.fill(Float.NaN); peaks.clear(); headSec = -1; currentMax = Float.NaN
    }
}
