package nl.tripcam.babymonitor.talk

/** The ONVIF audio backchannel track from a DESCRIBE answer (a=sendonly from the camera's view is recvonly). */
data class BackchannelTrack(
    val control: String,
    val payloadType: Int,
    val aLaw: Boolean,
    val clockRate: Int,
)

object Sdp {
    data class AudioSection(val control: String?, val direction: String, val track: BackchannelTrack?, val codecs: String)

    /** All audio media sections with their direction and (if G.711) the usable track. */
    fun audioSections(sdp: String): List<AudioSection> {
        val sections = sdp.replace("\r", "").split(Regex("\n(?=m=)"))
        return sections.filter { it.startsWith("m=audio") }.map { sec ->
            val lines = sec.lines().map { it.trim() }
            // "unspecified" instead of the SDP default (sendrecv): cameras simply omit it on their normal tracks
            val direction = lines.firstOrNull { it in DIRECTIONS }?.removePrefix("a=") ?: "unspecified"
            val control = lines.firstOrNull { it.startsWith("a=control:") }?.removePrefix("a=control:")?.trim()
            val pts = lines.first().split(' ').drop(3).mapNotNull { it.trim().toIntOrNull() }
            val rtpmaps = lines.filter { it.startsWith("a=rtpmap:") }.associate { l ->
                val pt = l.removePrefix("a=rtpmap:").substringBefore(' ').toIntOrNull() ?: -1
                pt to l.substringAfter(' ').trim()
            }
            var track: BackchannelTrack? = null
            if (control != null) for (pt in pts) {
                val enc = rtpmaps[pt]?.uppercase()
                val alaw = when {
                    enc?.startsWith("PCMA") == true -> true
                    enc?.startsWith("PCMU") == true -> false
                    enc == null && pt == 8 -> true
                    enc == null && pt == 0 -> false
                    else -> null
                } ?: continue
                track = BackchannelTrack(control, pt, alaw, enc?.split('/')?.getOrNull(1)?.toIntOrNull() ?: 8000)
                break
            }
            AudioSection(control, direction, track, pts.joinToString(",") { rtpmaps[it] ?: "PT$it" })
        }
    }

    /**
     * Finds the audio track the camera *receives* on. In order of preference:
     * 1. a=sendonly (ONVIF backchannel convention, direction seen from the client);
     * 2. an audio track that only appears when the backchannel was requested
     *    (compared with [normalSdp], the DESCRIBE answer without the Require header);
     * 3. a two-way (a=sendrecv) audio track.
     * Only G.711 (PCMU/PCMA) is accepted.
     */
    fun findBackchannel(sdp: String, normalSdp: String? = null): BackchannelTrack? {
        val audio = audioSections(sdp)
        audio.firstOrNull { it.direction == "sendonly" && it.track != null }?.let { return it.track }
        if (normalSdp != null) {
            val normalControls = audioSections(normalSdp).mapNotNull { it.control }.toSet()
            audio.firstOrNull { it.track != null && it.control !in normalControls }?.let { return it.track }
        }
        audio.firstOrNull { it.direction == "sendrecv" && it.track != null && audio.size > 1 }?.let { return it.track }
        return null
    }

    private val DIRECTIONS = setOf("a=sendonly", "a=recvonly", "a=sendrecv", "a=inactive")

    fun resolveControl(base: String, control: String): String = when {
        control.startsWith("rtsp://", ignoreCase = true) -> control
        control == "*" -> base
        else -> base.trimEnd('/') + "/" + control.trimStart('/')
    }
}
