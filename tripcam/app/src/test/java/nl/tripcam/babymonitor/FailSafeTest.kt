package nl.tripcam.babymonitor

import nl.tripcam.babymonitor.monitor.Backoff
import nl.tripcam.babymonitor.monitor.FailSafeMonitor
import nl.tripcam.babymonitor.monitor.FailSafeMonitor.Verdict
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FailSafeTest {
    @Test fun backoffSequence() {
        val b = Backoff()
        assertEquals(listOf(1000L, 2000L, 4000L, 8000L, 15000L, 15000L, 15000L), List(7) { b.nextDelayMs() })
        b.reset()
        assertEquals(1000L, b.nextDelayMs())
    }

    @Test fun backoffNeverOverflows() {
        val b = Backoff()
        repeat(200) { b.nextDelayMs() }
        assertEquals(15000L, b.nextDelayMs())
    }

    @Test fun healthyStreamNeverAlarms() {
        val f = FailSafeMonitor(alarmTimeoutMs = 10_000, freezeMs = 4_000)
        f.start(0)
        for (t in 0L..120_000L step 200) {
            f.onFrame(t); f.onAudio(t)
            assertEquals(Verdict.OK, f.evaluate(t))
        }
        assertFalse(f.alarming)
    }

    @Test fun neverConnectedAlarmsAfterTimeout() {
        val f = FailSafeMonitor(alarmTimeoutMs = 10_000, freezeMs = 4_000)
        f.start(0)
        assertEquals(Verdict.DEGRADED, f.evaluate(9_999))
        assertEquals(Verdict.ALARM, f.evaluate(10_000))
        assertTrue(f.alarming)
    }

    @Test fun frozenVideoAlarmsTimeoutAfterLastHealthy() {
        val f = FailSafeMonitor(alarmTimeoutMs = 10_000, freezeMs = 4_000)
        f.start(0)
        for (t in 0L..5_000L step 100) { f.onFrame(t); f.evaluate(t) }
        // frames stop at 5000; healthy until 9000 (freeze window), alarm 10 s after the last frame
        assertEquals(Verdict.OK, f.evaluate(9_000))
        assertTrue(f.isFrozen(9_100))
        assertEquals(Verdict.DEGRADED, f.evaluate(14_999))
        assertEquals(Verdict.ALARM, f.evaluate(15_000))
    }

    @Test fun audioDropoutCountsOnceAudioWasSeen() {
        val f = FailSafeMonitor(alarmTimeoutMs = 5_000, freezeMs = 2_000)
        f.start(0)
        f.onAudio(0)
        for (t in 0L..20_000L step 100) f.onFrame(t)
        // video fine, audio stopped at 0 -> unhealthy from 2000, alarm 5 s after the last audio
        assertEquals(Verdict.OK, f.evaluate(1_000))
        assertEquals(Verdict.DEGRADED, f.evaluate(4_999))
        assertEquals(Verdict.ALARM, f.evaluate(5_000))
    }

    @Test fun videoOnlyStreamIsHealthy() {
        val f = FailSafeMonitor(alarmTimeoutMs = 5_000, freezeMs = 2_000)
        f.start(0)
        for (t in 0L..30_000L step 100) { f.onFrame(t); assertEquals(Verdict.OK, f.evaluate(t)) }
    }

    @Test fun alarmTimingDoesNotDependOnEvaluationRate() {
        val f = FailSafeMonitor(alarmTimeoutMs = 10_000, freezeMs = 4_000)
        f.start(0)
        f.onFrame(1_000)
        // evaluated rarely: still alarms exactly the timeout after the last frame
        assertEquals(Verdict.DEGRADED, f.evaluate(10_999))
        assertEquals(Verdict.ALARM, f.evaluate(11_000))
        assertEquals(10_000L, f.unhealthyForMs(11_000))
    }

    @Test fun recoveryClearsAlarm() {
        val f = FailSafeMonitor(alarmTimeoutMs = 3_000, freezeMs = 1_000)
        f.start(0)
        assertEquals(Verdict.ALARM, f.evaluate(5_000))
        f.onFrame(5_100)
        assertEquals(Verdict.OK, f.evaluate(5_100))
        assertFalse(f.alarming)
    }
}
