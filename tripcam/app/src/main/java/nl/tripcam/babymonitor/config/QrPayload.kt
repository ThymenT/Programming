package nl.tripcam.babymonitor.config

import java.util.Base64
import java.util.zip.CRC32

/**
 * Offline pairing payload for a second phone. Format:
 *   TRIPCAM1:<base64url(key=value lines)>:<crc32 hex>
 * Values are percent-escaped so that '=' and newlines are safe.
 */
object QrPayload {
    private const val PREFIX = "TRIPCAM1"

    fun encode(c: CameraConfig): String {
        val body = linkedMapOf(
            "h" to c.host,
            "r" to c.rtspPort.toString(),
            "o" to c.onvifPort.toString(),
            "u" to c.username,
            "p" to c.password,
            "m" to c.mainPath,
            "s" to c.subPath,
            "t" to c.transport.name,
        ).entries.joinToString("\n") { (k, v) -> "$k=${esc(v)}" }
        val bytes = body.toByteArray(Charsets.UTF_8)
        val b64 = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        return "$PREFIX:$b64:${crc(bytes)}"
    }

    /** Returns null for anything that is not a valid, intact TripCam payload. */
    fun decode(text: String): CameraConfig? {
        val parts = text.trim().split(':')
        if (parts.size != 3 || parts[0] != PREFIX) return null
        val bytes = try {
            Base64.getUrlDecoder().decode(parts[1])
        } catch (_: IllegalArgumentException) {
            return null
        }
        if (crc(bytes) != parts[2].lowercase()) return null
        val map = String(bytes, Charsets.UTF_8).split('\n').mapNotNull { line ->
            val i = line.indexOf('=')
            if (i <= 0) null else line.substring(0, i) to unesc(line.substring(i + 1))
        }.toMap()
        val host = map["h"]?.takeIf { it.isNotBlank() } ?: return null
        return CameraConfig(
            host = host,
            rtspPort = map["r"]?.toIntOrNull() ?: return null,
            onvifPort = map["o"]?.toIntOrNull() ?: return null,
            username = map["u"] ?: "",
            password = map["p"] ?: "",
            mainPath = map["m"] ?: CameraConfig.DEFAULT_MAIN_PATH,
            subPath = map["s"] ?: CameraConfig.DEFAULT_SUB_PATH,
            transport = runCatching { RtspTransport.valueOf(map["t"] ?: "TCP") }.getOrDefault(RtspTransport.TCP),
        )
    }

    private fun crc(b: ByteArray) = CRC32().apply { update(b) }.value.toString(16).padStart(8, '0')

    private fun esc(s: String) = buildString {
        for (ch in s) when (ch) {
            '%' -> append("%25"); '\n' -> append("%0A"); '\r' -> append("%0D"); else -> append(ch)
        }
    }

    private fun unesc(s: String) = s.replace("%0A", "\n").replace("%0D", "\r").replace("%25", "%")
}
