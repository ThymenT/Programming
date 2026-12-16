package nl.tripcam.babymonitor

import android.graphics.Bitmap
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Launches the real activity on the JVM and walks the main flows in demo mode.
 * Fails on any crash; also writes screenshots to build/ui-shots for a visual check.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class UiSmokeTest {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()

    private fun shot(name: String) {
        if (rule.mainClock.autoAdvance) rule.waitForIdle() else rule.mainClock.advanceTimeByFrame()
        val root = rule.activity.window.decorView
        val bmp = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        root.draw(android.graphics.Canvas(bmp))
        val dir = File(System.getProperty("user.dir"), "build/ui-shots").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun advance(ms: Long) {
        // Real time must pass too: the engine loop and Robolectric's looper run on wall-clock delays.
        var left = ms
        while (left > 0) {
            val step = minOf(left, 100L)
            rule.mainClock.advanceTimeBy(step)
            org.robolectric.shadows.ShadowLooper.idleMainLooper(step, java.util.concurrent.TimeUnit.MILLISECONDS)
            left -= step
        }
    }

    private fun scrollClick(text: String) {
        val node = rule.onNodeWithText(text)
        // scrolling animates: let the clock run on its own for that, then pause it again
        rule.mainClock.autoAdvance = true
        try { node.performScrollTo() } finally { rule.mainClock.autoAdvance = false }
        node.performClick()
    }

    @Test fun setupDemoAndAllPanels() {
        rule.onNodeWithText("Welkom bij TripCam").assertExists()
        rule.onNodeWithText("192.168.178.159").assertExists()
        shot("01_setup")

        rule.onNodeWithText("Eerst proberen in demo-modus").performScrollTo()
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText("Eerst proberen in demo-modus").performClick()
        advance(2500)
        shot("02_monitor_demo")

        rule.onNodeWithText("Meer").performClick(); advance(800)
        shot("03_more_timeline")
        rule.onNodeWithText("Witte ruis").performClick(); advance(500)
        shot("04_more_noise")
        rule.onNodeWithText("VOX").performClick(); advance(500)
        shot("05_more_vox")
        rule.activity.onBackPressedDispatcher.onBackPressed(); advance(800)

        rule.onNodeWithText("PTZ").performClick(); advance(800)
        shot("06_ptz")
        rule.activity.onBackPressedDispatcher.onBackPressed(); advance(800)

        rule.onNodeWithContentDescription("Nachtkastje-modus").performClick(); advance(3000)
        shot("07_nightstand")
        rule.onNodeWithContentDescription("Nachtkastje sluiten").performClick(); advance(800)

        rule.onNodeWithContentDescription("Instellingen").performClick(); advance(800)
        shot("08_settings")
        scrollClick("Test- & debugpaneel"); advance(800)
        shot("09_debug")
        scrollClick("Simuleer stream-uitval (60 s)")
        val eng = (rule.activity.application as TripCamApp).engine
        org.robolectric.shadows.ShadowLog.stream = System.out
        advance(11_000)
        assert(eng.state.value.alarm) { "alarm did not start: ${eng.state.value}" }
        shot("10_alarm")
        rule.onNodeWithText("Verbinding met camera verbroken").assertExists()
        rule.onNodeWithText("Alarm stil").performClick(); advance(500)
    }
}
