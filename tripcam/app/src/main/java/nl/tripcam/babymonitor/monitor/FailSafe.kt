package nl.tripcam.babymonitor.monitor

/** Exponential reconnect backoff: 1s, 2s, 4s, 8s, then capped at 15s. */
class Backoff(private val baseMs: Long = 1_000, private val maxMs: Long = 15_000) {
    var attempt = 0
        private set

    fun nextDelayMs(): Long {
        val d = (baseMs shl attempt.coerceAtMost(20)).coerceAtMost(maxMs)
        attempt++
        return d
    }

    fun reset() { attempt = 0 }
}

enum class LinkState { CONNECTING, LIVE, STALLED, RECONNECTING, OFFLINE }

/**
 * Watches video-frame and audio heartbeats. A stream counts as healthy while a frame
 * arrived within [freezeMs] (and, once the stream has shown audio, an audio buffer within
 * [freezeMs]). When no heartbeat arrived for [alarmTimeoutMs] the alarm must sound.
 */
class FailSafeMonitor(
    var alarmTimeoutMs: Long = 10_000,
    var freezeMs: Long = 4_000,
) {
    private var startedAt = 0L
    private var lastFrame = -1L
    private var lastAudio = -1L
    private var hasAudio = false
    var alarming = false
        private set

    fun start(nowMs: Long) {
        startedAt = nowMs; lastFrame = -1; lastAudio = -1; hasAudio = false; alarming = false
    }

    fun onFrame(nowMs: Long) { lastFrame = nowMs }
    fun onAudio(nowMs: Long) { lastAudio = nowMs; hasAudio = true }

    /** Time of the last complete heartbeat (video and, once seen, audio); the alarm clock starts here. */
    private fun lastHeartbeat(): Long {
        val video = if (lastFrame >= 0) lastFrame else startedAt
        val audio = if (hasAudio) lastAudio else Long.MAX_VALUE
        return maxOf(startedAt, minOf(video, audio))
    }

    fun isHealthy(nowMs: Long): Boolean {
        val videoOk = lastFrame >= 0 && nowMs - lastFrame <= freezeMs
        val audioOk = !hasAudio || nowMs - lastAudio <= freezeMs
        return videoOk && audioOk
    }

    /** True when the stream is frozen (it played before but heartbeats stopped). */
    fun isFrozen(nowMs: Long) = lastFrame >= 0 && !isHealthy(nowMs)

    enum class Verdict { OK, DEGRADED, ALARM }

    fun evaluate(nowMs: Long): Verdict {
        if (isHealthy(nowMs)) {
            alarming = false
            return Verdict.OK
        }
        if (nowMs - lastHeartbeat() >= alarmTimeoutMs) {
            alarming = true
            return Verdict.ALARM
        }
        return Verdict.DEGRADED
    }

    fun unhealthyForMs(nowMs: Long) = if (isHealthy(nowMs)) 0 else (nowMs - lastHeartbeat()).coerceAtLeast(0)
}
