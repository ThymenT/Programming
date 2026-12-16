package nl.tripcam.babymonitor.config

import java.net.URLEncoder

enum class StreamQuality { SD, HD }
enum class RtspTransport { TCP, UDP }

/** Everything needed to reach the camera on the local network. */
data class CameraConfig(
    val host: String = DEFAULT_HOST,
    val rtspPort: Int = 8554,
    val onvifPort: Int = 8000,
    val username: String = "admin",
    val password: String = "",
    val mainPath: String = DEFAULT_MAIN_PATH,
    val subPath: String = DEFAULT_SUB_PATH,
    val transport: RtspTransport = RtspTransport.TCP,
) {
    fun rtspUrl(quality: StreamQuality, withCredentials: Boolean = true): String {
        val path = (if (quality == StreamQuality.HD) mainPath else subPath).trimStart('/')
        val auth = if (withCredentials && username.isNotEmpty()) {
            enc(username) + ":" + enc(password) + "@"
        } else ""
        return "rtsp://$auth$host:$rtspPort/$path"
    }

    val onvifDeviceUrl: String get() = "http://$host:$onvifPort/onvif/device_service"

    fun isComplete(): Boolean = host.isNotBlank() && rtspPort in 1..65535 && onvifPort in 1..65535

    companion object {
        const val DEFAULT_HOST = "192.168.178.159"
        const val DEFAULT_MAIN_PATH = "Streaming/Channels/101"
        const val DEFAULT_SUB_PATH = "Streaming/Channels/102"
        private fun enc(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")
    }
}

enum class ThemeMode { DARK, LIGHT, SYSTEM }
enum class NightFilter { NONE, RED, AMBER }

/** User preferences. Every alarm and VOX option is an independent toggle. */
data class AppSettings(
    // Appearance
    val themeMode: ThemeMode = ThemeMode.DARK,
    val nightFilter: NightFilter = NightFilter.NONE,
    val autoHideTopBar: Boolean = true,
    val autoPip: Boolean = true,
    val keepScreenOn: Boolean = true,
    // Stream
    val defaultQuality: StreamQuality = StreamQuality.SD,
    val bufferMs: Int = 250,
    // Fail-safe connection alarm
    val failSafeEnabled: Boolean = true,
    val failSafeTimeoutSec: Int = 10,
    val failSafeThroughDnd: Boolean = true,
    val failSafeVibrate: Boolean = true,
    // VOX
    val voxEnabled: Boolean = true,
    val voxThresholdDb: Float = -38f,
    val voxDebounceMs: Int = 600,
    val voxHoldSec: Int = 8,
    val voxWakeScreen: Boolean = true,
    val voxSound: Boolean = true,
    val voxVibrate: Boolean = false,
    val voxNotifyLocked: Boolean = true,
    val voxAutoUnmute: Boolean = false,
    // Talk / sounds
    val talkEchoDamping: Boolean = true,
    /** Experimental: talk over the normal stream audio track when there is no backchannel. */
    val talkViaStreamAudio: Boolean = false,
)
