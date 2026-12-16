package nl.tripcam.babymonitor.onvif

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.talk.RtspBackchannelClient
import java.net.URI

/**
 * Finds working RTSP paths for a camera:
 * 1. ask the camera itself via ONVIF GetStreamUri (exact addresses per profile);
 * 2. otherwise try well-known paths until one answers DESCRIBE with 200 OK.
 */
object StreamDiscovery {
    data class Result(val config: CameraConfig, val source: String)

    /** (sub, main) pairs, most likely first. */
    val CANDIDATES = listOf(
        "Streaming/Channels/102" to "Streaming/Channels/101",
        "102" to "101",
        "live/ch00_1" to "live/ch00_0",
        "ch0_1.h264" to "ch0_0.h264",
        "h264/ch1/sub/av_stream" to "h264/ch1/main/av_stream",
        "onvif2" to "onvif1",
        "live/sub" to "live/main",
        "stream2" to "stream1",
    )

    /** Path (+query) of an RTSP URI, without the leading slash. */
    fun pathOf(uri: String): String? = runCatching {
        val u = URI(uri)
        val p = (u.rawPath ?: "").trimStart('/')
        val q = u.rawQuery?.let { "?$it" } ?: ""
        (p + q).ifEmpty { null }
    }.getOrNull()

    fun portOf(uri: String): Int? = runCatching { URI(uri).port }.getOrNull()?.takeIf { it > 0 }

    /** Picks main = highest resolution, sub = lowest, from ONVIF stream info. */
    fun fromOnvif(base: CameraConfig, streams: List<StreamInfo>): CameraConfig? {
        if (streams.isEmpty()) return null
        val sorted = streams.sortedByDescending { it.profile.width * it.profile.height }
        val main = sorted.first(); val sub = sorted.last()
        val mainPath = pathOf(main.uri) ?: return null
        val subPath = pathOf(sub.uri) ?: mainPath
        return base.copy(mainPath = mainPath, subPath = subPath, rtspPort = portOf(sub.uri) ?: base.rtspPort)
    }

    suspend fun discover(base: CameraConfig, includeOnvif: Boolean = true): Result? = withContext(Dispatchers.IO) {
        fun works(c: CameraConfig, path: String) =
            runCatching { RtspBackchannelClient(c).checkStream(path) == 200 }.getOrDefault(false)

        if (includeOnvif) {
            val viaOnvif = runCatching { fromOnvif(base, OnvifPtzClient(base).streamUris()) }.getOrNull()
            if (viaOnvif != null && works(viaOnvif, viaOnvif.subPath)) return@withContext Result(viaOnvif, "ONVIF")
        }
        for ((sub, main) in CANDIDATES) {
            val c = base.copy(subPath = sub, mainPath = main)
            if (works(c, sub)) {
                val mainOk = works(c, main)
                return@withContext Result(if (mainOk) c else c.copy(mainPath = sub), "bekend pad")
            }
        }
        null
    }
}
