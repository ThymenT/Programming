package nl.tripcam.babymonitor.talk

/** ITU-T G.711 μ-law and A-law codecs (16-bit linear PCM <-> 8-bit). */
object G711 {
    private const val BIAS = 0x84
    private const val CLIP = 32635

    fun linearToUlaw(pcm: Int): Byte {
        var sample = pcm.coerceIn(-32768, 32767)
        val sign = if (sample < 0) 0x80 else 0
        if (sample < 0) sample = -sample
        if (sample > CLIP) sample = CLIP
        sample += BIAS
        var exponent = 7
        var mask = 0x4000
        while (exponent > 0 && sample and mask == 0) {
            exponent--; mask = mask shr 1
        }
        val mantissa = (sample shr (exponent + 3)) and 0x0F
        return (sign or (exponent shl 4) or mantissa).inv().toByte()
    }

    fun ulawToLinear(u: Byte): Int {
        val v = u.toInt().inv() and 0xFF
        val sign = v and 0x80
        val exponent = (v shr 4) and 0x07
        val mantissa = v and 0x0F
        var sample = ((mantissa shl 3) + BIAS) shl exponent
        sample -= BIAS
        return if (sign != 0) -sample else sample
    }

    private val SEG_AEND = intArrayOf(0x1F, 0x3F, 0x7F, 0xFF, 0x1FF, 0x3FF, 0x7FF, 0xFFF)

    fun linearToAlaw(pcm: Int): Byte {
        var v = pcm.coerceIn(-32768, 32767) shr 3
        val mask: Int
        if (v >= 0) {
            mask = 0xD5
        } else {
            mask = 0x55
            v = -v - 1
        }
        var seg = 0
        while (seg < 8 && v > SEG_AEND[seg]) seg++
        if (seg >= 8) return (0x7F xor mask).toByte()
        var aval = seg shl 4
        aval = aval or if (seg < 2) (v shr 1) and 0x0F else (v shr seg) and 0x0F
        return (aval xor mask).toByte()
    }

    fun alawToLinear(a: Byte): Int {
        val v = (a.toInt() and 0xFF) xor 0x55
        val seg = (v and 0x70) shr 4
        var t = (v and 0x0F) shl 4
        t = when (seg) {
            0 -> t + 8
            1 -> t + 0x108
            else -> (t + 0x108) shl (seg - 1)
        }
        return if (v and 0x80 != 0) t else -t
    }

    fun encode(pcm: ShortArray, count: Int, aLaw: Boolean): ByteArray =
        ByteArray(count) { if (aLaw) linearToAlaw(pcm[it].toInt()) else linearToUlaw(pcm[it].toInt()) }
}
