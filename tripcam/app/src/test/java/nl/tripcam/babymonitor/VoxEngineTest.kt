package nl.tripcam.babymonitor

import nl.tripcam.babymonitor.monitor.VoxEngine
import nl.tripcam.babymonitor.monitor.VoxEngine.Event
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VoxEngineTest {
    private fun feed(v: VoxEngine, from: Long, to: Long, db: Float, step: Long = 100): List<Pair<Long, Event>> =
        (from..to step step).map { it to v.onSample(it, db) }.filter { it.second != Event.NONE }

    @Test fun quietNeverTriggers() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 500, holdMs = 2000)
        assertTrue(feed(v, 0, 60_000, -60f).isEmpty())
        assertFalse(v.active)
    }

    @Test fun shortTapIsDebounced() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 600, holdMs = 2000)
        feed(v, 0, 1000, -60f)
        assertTrue(feed(v, 1100, 1500, -20f).isEmpty()) // 400 ms loud: below debounce
        assertTrue(feed(v, 1600, 5000, -60f).isEmpty())
        assertFalse(v.active)
    }

    @Test fun sustainedSoundTriggersAfterDebounce() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 600, holdMs = 2000)
        val events = feed(v, 0, 2000, -25f)
        assertEquals(listOf(600L to Event.TRIGGERED), events)
        assertTrue(v.active)
    }

    @Test fun zeroDebounceTriggersImmediately() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 0, holdMs = 1000)
        assertEquals(Event.TRIGGERED, v.onSample(0, -10f))
    }

    @Test fun holdTimeKeepsActiveThenReleases() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 0, holdMs = 3000)
        v.onSample(0, -20f)
        assertTrue(feed(v, 100, 2900, -60f).isEmpty())
        assertTrue(v.active)
        assertEquals(listOf(3000L to Event.RELEASED), feed(v, 3000, 4000, -60f))
        assertFalse(v.active)
    }

    @Test fun soundDuringHoldExtendsIt() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 0, holdMs = 3000)
        v.onSample(0, -20f)
        feed(v, 100, 2000, -60f)
        v.onSample(2100, -20f) // a new burst within the hold time
        assertTrue(feed(v, 2200, 5000, -60f).isEmpty())
        assertEquals(listOf(5100L to Event.RELEASED), feed(v, 5100, 6000, -60f))
    }

    @Test fun thresholdIsInclusive() {
        val v = VoxEngine(thresholdDb = -40f, debounceMs = 0, holdMs = 1000)
        assertEquals(Event.TRIGGERED, v.onSample(0, -40f))
    }
}
