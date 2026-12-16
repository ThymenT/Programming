package nl.tripcam.babymonitor.talk

/** The ONVIF audio backchannel track from a DESCRIBE answer (a=sendonly from the camera's view is recvonly). */
data class BackchannelTrack(
    val control: String,
    val payloadType: Int,
    val aLaw: Boolean,
    val clockRate: Int,
)

object Sdp {
    /**
     * Finds the media section the camera *receives* on (a=sendonly in ONVIF's backchannel
     * convention: the camera describes the direction from the client's point of view).
     * Accepts PCMU (0) and PCMA (8), also through rtpmap.
     */
    fun findBackchannel(sdp: String): BackchannelTrack? {
        val sections = sdp.replace("\r", "").split(Regex("\n(?=m=)"))
        for (sec in sections) {
            if (!sec.startsWith("m=audio")) continue
            val lines = sec.lines()
            val isBack = lines.any { it.trim() == "a=sendonly" }
            if (!isBack) continue
            val pts = lines.first().split(' ').drop(3).mapNotNull { it.trim().toIntOrNull() }
            val rtpmaps = lines.filter { it.startsWith("a=rtpmap:") }.associate { l ->
                val pt = l.removePrefix("a=rtpmap:").substringBefore(' ').toIntOrNull() ?: -1
                pt to l.substringAfter(' ').trim()
            }
            val control = lines.firstOrNull { it.startsWith("a=control:") }?.removePrefix("a=control:")?.trim()
                ?: continue
            for (pt in pts) {
                val enc = rtpmaps[pt]?.uppercase()
                val alaw = when {
                    enc?.startsWith("PCMA") == true -> true
                    enc?.startsWith("PCMU") == true -> false
                    enc == null && pt == 8 -> true
                    enc == null && pt == 0 -> false
                    else -> null
                } ?: continue
                val rate = enc?.split('/')?.getOrNull(1)?.toIntOrNull() ?: 8000
                return BackchannelTrack(control, pt, alaw, rate)
            }
        }
        return null
    }

    fun resolveControl(base: String, control: String): String = when {
        control.startsWith("rtsp://", ignoreCase = true) -> control
        control == "*" -> base
        else -> base.trimEnd('/') + "/" + control.trimStart('/')
    }
}
