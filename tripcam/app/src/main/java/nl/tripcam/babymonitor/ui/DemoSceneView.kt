package nl.tripcam.babymonitor.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.SystemClock
import android.view.View
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.sin

/**
 * Simulated night-vision view of a calm nursery for demo mode: a sleeping baby that
 * breathes, a slowly turning mobile and a camera-style timestamp. Fully offline.
 */
class DemoSceneView(
    context: Context,
    private val crying: () -> Boolean,
    private val frozen: () -> Boolean,
) : View(context) {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG)
    private val osd = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(200, 230, 240, 235); typeface = Typeface.MONOSPACE
    }
    private val fmt = SimpleDateFormat("yyyy-MM-dd  HH:mm:ss", Locale.US)
    private var frozenAt = -1L
    private val rnd = java.util.Random(7)

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val now = SystemClock.uptimeMillis()
        val t = if (frozen()) {
            if (frozenAt < 0) frozenAt = now
            frozenAt
        } else {
            frozenAt = -1; now
        } / 1000f
        drawScene(canvas, width.toFloat(), height.toFloat(), t, crying() && frozenAt < 0)
        postInvalidateOnAnimation()
    }

    fun capture(maxWidth: Int): Bitmap? {
        if (width == 0 || height == 0) return null
        val scale = minOf(1f, maxWidth / width.toFloat())
        val bmp = Bitmap.createBitmap((width * scale).toInt(), (height * scale).toInt(), Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.scale(scale, scale)
        drawScene(c, width.toFloat(), height.toFloat(), SystemClock.uptimeMillis() / 1000f, crying())
        return bmp
    }

    private fun drawScene(c: Canvas, w: Float, h: Float, t: Float, cry: Boolean) {
        // Night-vision backdrop
        p.shader = RadialGradient(w * 0.5f, h * 0.55f, w * 0.75f,
            Color.rgb(78, 96, 90), Color.rgb(14, 20, 19), Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, w, h, p)
        p.shader = null

        // Wall/floor line and a window glow
        p.color = Color.argb(40, 200, 230, 220)
        c.drawRect(w * 0.72f, h * 0.10f, w * 0.92f, h * 0.42f, p)
        p.color = Color.argb(60, 0, 0, 0)
        c.drawRect(0f, h * 0.78f, w, h, p)

        // Crib
        val cribL = w * 0.16f; val cribR = w * 0.84f
        val cribT = h * 0.38f; val cribB = h * 0.86f
        p.color = Color.rgb(120, 140, 133)
        p.strokeWidth = h * 0.018f
        p.style = Paint.Style.STROKE
        c.drawLine(cribL, cribT, cribR, cribT, p)
        c.drawLine(cribL, cribB, cribR, cribB, p)

        // Mattress & blanket
        p.style = Paint.Style.FILL
        p.color = Color.rgb(150, 170, 163)
        c.drawRoundRect(RectF(cribL + 10, h * 0.66f, cribR - 10, cribB - 6), 20f, 20f, p)

        // Baby (head + breathing blanket)
        val breath = sin(t * 2f * Math.PI.toFloat() / 3.6f)
        val wiggle = if (cry) sin(t * 18f) * w * 0.006f else 0f
        val headX = w * 0.36f + wiggle; val headY = h * 0.62f
        p.color = Color.rgb(200, 214, 208)
        c.drawCircle(headX, headY, h * 0.065f, p)
        p.shader = LinearGradient(0f, h * 0.55f, 0f, h * 0.75f,
            Color.rgb(176, 196, 189), Color.rgb(130, 150, 143), Shader.TileMode.CLAMP)
        val lift = breath * h * 0.008f + if (cry) sin(t * 9f) * h * 0.01f else 0f
        c.drawRoundRect(RectF(w * 0.40f, h * 0.575f - lift, w * 0.70f, h * 0.70f), h * 0.07f, h * 0.07f, p)
        p.shader = null

        // Crib bars
        p.color = Color.rgb(112, 132, 125)
        val bars = 11
        for (i in 0..bars) {
            val x = cribL + (cribR - cribL) * i / bars
            c.drawRect(x - w * 0.006f, cribT, x + w * 0.006f, cribB, p)
        }

        // Mobile
        val mx = w * 0.5f; val my = h * 0.12f
        p.color = Color.argb(150, 190, 210, 203)
        c.drawRect(mx - 1.5f, 0f, mx + 1.5f, my, p)
        for (k in 0 until 4) {
            val a = t * 0.35f + k * Math.PI.toFloat() / 2
            val ox = sin(a) * w * 0.12f
            val depth = (sin(a + Math.PI.toFloat() / 2) + 2f) / 3f
            p.color = Color.argb((120 * depth).toInt() + 60, 210, 228, 221)
            c.drawLine(mx, my, mx + ox, my + h * 0.06f, p)
            c.drawCircle(mx + ox, my + h * 0.08f, h * 0.022f * depth, p)
        }

        // Sensor noise
        p.color = Color.argb(18, 255, 255, 255)
        repeat(220) { c.drawPoint(rnd.nextFloat() * w, rnd.nextFloat() * h, p) }

        // OSD timestamp
        osd.textSize = h * 0.045f
        c.drawText(fmt.format(Date()), w * 0.03f, h * 0.07f, osd)
        c.drawText("DEMO  IR", w * 0.03f, h * 0.95f, osd)
    }
}
