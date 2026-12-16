package nl.tripcam.babymonitor.sound

import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

enum class SoothingSound(val label: String) {
    WHITE("Witte ruis"),
    PINK("Roze ruis"),
    BROWN("Bruine ruis"),
    RAIN("Zachte regen"),
    WOMB("Baarmoeder / hartslag"),
    LULLABY("Wiegeliedje"),
}

/** Fully offline synthesizers. [next] returns one sample in -1..1. */
abstract class Generator(protected val rate: Int) {
    protected val rnd = Random(42)
    protected fun white() = rnd.nextFloat() * 2f - 1f
    abstract fun next(): Float

    fun fill(out: ShortArray, count: Int, gain: Float) {
        for (i in 0 until count) {
            out[i] = (next() * gain * 32767f).coerceIn(-32768f, 32767f).toInt().toShort()
        }
    }

    companion object {
        fun create(type: SoothingSound, rate: Int): Generator = when (type) {
            SoothingSound.WHITE -> WhiteNoise(rate)
            SoothingSound.PINK -> PinkNoise(rate)
            SoothingSound.BROWN -> BrownNoise(rate)
            SoothingSound.RAIN -> Rain(rate)
            SoothingSound.WOMB -> Womb(rate)
            SoothingSound.LULLABY -> Lullaby(rate)
        }
    }
}

class WhiteNoise(rate: Int) : Generator(rate) {
    override fun next() = white() * 0.5f
}

/** Paul Kellet's refined pink-noise filter. */
class PinkNoise(rate: Int) : Generator(rate) {
    private var b0 = 0f; private var b1 = 0f; private var b2 = 0f
    private var b3 = 0f; private var b4 = 0f; private var b5 = 0f; private var b6 = 0f
    override fun next(): Float {
        val w = white()
        b0 = 0.99886f * b0 + w * 0.0555179f
        b1 = 0.99332f * b1 + w * 0.0750759f
        b2 = 0.96900f * b2 + w * 0.1538520f
        b3 = 0.86650f * b3 + w * 0.3104856f
        b4 = 0.55000f * b4 + w * 0.5329522f
        b5 = -0.7616f * b5 - w * 0.0168980f
        val out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362f
        b6 = w * 0.115926f
        return out * 0.11f
    }
}

class BrownNoise(rate: Int) : Generator(rate) {
    private var last = 0f
    override fun next(): Float {
        last = (last + 0.02f * white()) / 1.02f
        return last * 3.5f
    }
}

/** Soft rain: band-limited noise with a slow swell plus scattered drops. */
class Rain(rate: Int) : Generator(rate) {
    private val pink = PinkNoise(rate)
    private var lp = 0f
    private var t = 0L
    private var dropEnv = 0f
    private var dropPhase = 0f
    private var dropFreq = 0f
    override fun next(): Float {
        t++
        lp += 0.25f * (pink.next() - lp)
        val swell = 0.8f + 0.2f * sin(2 * PI * t / (rate * 7.0)).toFloat()
        if (rnd.nextFloat() < 6f / rate) {
            dropEnv = 0.25f + rnd.nextFloat() * 0.25f
            dropFreq = 1500f + rnd.nextFloat() * 2500f
        }
        dropEnv *= 0.9985f
        dropPhase += dropFreq / rate
        val drop = dropEnv * sin(2 * PI * dropPhase).toFloat() * white() * 0.5f
        return lp * 0.9f * swell + drop * 0.3f
    }
}

/** Womb: deep filtered whoosh with a calm heartbeat (~66 bpm, "lub-dub"). */
class Womb(rate: Int) : Generator(rate) {
    private val brown = BrownNoise(rate)
    private var lp = 0f
    private var n = 0L
    private val beatLen = (rate * 60 / 66)
    private fun thump(tSec: Float, freq: Float): Float =
        if (tSec < 0f || tSec > 0.25f) 0f else (exp(-tSec * 18f) * sin(2 * PI * freq * tSec)).toFloat()

    override fun next(): Float {
        lp += 0.04f * (brown.next() - lp)
        val pos = (n % beatLen).toFloat() / rate
        n++
        val whoosh = 0.85f + 0.15f * sin(2 * PI * n / beatLen).toFloat()
        val beat = thump(pos, 55f) * 0.8f + thump(pos - 0.28f, 48f) * 0.55f
        return lp * 2.2f * whoosh + beat * 0.6f
    }
}

/** A gentle original lullaby: soft bell-like tones on a pentatonic melody with a drone. */
class Lullaby(rate: Int) : Generator(rate) {
    // Semitones above A3 (220 Hz); -1 = rest. Each step is one beat at 66 bpm.
    private val melody = intArrayOf(
        7, 4, 7, 9, 7, 4, 2, -1,
        4, 2, 0, 2, 4, 7, 4, -1,
        7, 9, 12, 9, 7, 4, 7, -1,
        4, 2, 0, 2, 0, -1, -1, -1,
    )
    private val beat = rate * 60 / 66
    private var n = 0L
    override fun next(): Float {
        val step = ((n / beat) % melody.size).toInt()
        val inBeat = (n % beat).toFloat() / rate
        val t = n.toFloat() / rate
        n++
        val note = melody[step]
        var s = 0f
        if (note >= 0) {
            val f = 220f * Math.pow(2.0, note / 12.0).toFloat()
            val env = (1f - exp(-inBeat * 60f)) * exp(-inBeat * 2.2f)
            s += env * (sin(2 * PI * f * t).toFloat() + 0.25f * sin(4 * PI * f * t).toFloat())
        }
        val drone = 0.12f * sin(2 * PI * 110f * t).toFloat() * (0.8f + 0.2f * sin(2 * PI * t / 8f).toFloat())
        return (s * 0.35f + drone) * 0.9f
    }
}
