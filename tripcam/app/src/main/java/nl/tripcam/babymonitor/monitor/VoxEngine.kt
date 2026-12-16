package nl.tripcam.babymonitor.monitor

/**
 * Voice-operated switch. Pure state machine fed with (time, level) samples:
 * - the level must stay above [thresholdDb] for [debounceMs] before VOX triggers
 *   (short taps and clicks are ignored);
 * - once active it stays active until the level has been below the threshold
 *   for [holdMs] (the "nalooptijd").
 */
class VoxEngine(
    var thresholdDb: Float = -38f,
    var debounceMs: Long = 600,
    var holdMs: Long = 8_000,
) {
    enum class Event { NONE, TRIGGERED, RELEASED }

    var active: Boolean = false
        private set
    private var aboveSince: Long = -1
    private var lastAbove: Long = -1

    fun reset() {
        active = false; aboveSince = -1; lastAbove = -1
    }

    fun onSample(nowMs: Long, levelDb: Float): Event {
        val above = levelDb >= thresholdDb
        if (above) {
            if (aboveSince < 0) aboveSince = nowMs
            lastAbove = nowMs
        } else {
            aboveSince = -1
        }
        if (!active) {
            if (above && nowMs - aboveSince >= debounceMs) {
                active = true
                return Event.TRIGGERED
            }
        } else if (!above && lastAbove >= 0 && nowMs - lastAbove >= holdMs) {
            active = false
            return Event.RELEASED
        }
        return Event.NONE
    }
}
