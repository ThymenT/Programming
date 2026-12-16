package nl.tripcam.babymonitor.onvif

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import nl.tripcam.babymonitor.config.CameraConfig
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar
import java.util.TimeZone

data class PtzPreset(val token: String, val name: String)

/** A media profile with its resolution (0 if unknown). */
data class MediaProfile(val token: String, val width: Int, val height: Int)

/** RTSP stream address reported by the camera for one profile. */
data class StreamInfo(val profile: MediaProfile, val uri: String)

class OnvifException(msg: String) : IOException(msg)

/**
 * Minimal ONVIF client: device/media/PTZ over SOAP 1.2 with WS-Security PasswordDigest.
 * Service addresses from GetCapabilities are re-pointed at the configured host and port,
 * because cheap cameras often advertise an unusable address.
 */
class OnvifPtzClient(private val config: CameraConfig) {
    private var clockOffsetMs = 0L
    private var mediaUrl: String = config.onvifDeviceUrl
    private var ptzUrl: String = config.onvifDeviceUrl
    var profileToken: String? = null
        private set
    val isReady get() = profileToken != null

    suspend fun connect() = withContext(Dispatchers.IO) {
        // 1. Camera clock (unauthenticated) so the digest timestamp matches the camera's time.
        runCatching {
            val r = post(config.onvifDeviceUrl, Soap.body(Soap.GET_SYSTEM_DATE_TIME), auth = false)
            Soap.parseUtcMillis(r)?.let { clockOffsetMs = it - System.currentTimeMillis() }
        }
        // 2. Service addresses.
        runCatching {
            val caps = post(config.onvifDeviceUrl, Soap.body(Soap.GET_CAPABILITIES))
            Soap.xaddr(caps, "Media")?.let { mediaUrl = rebase(it) }
            Soap.xaddr(caps, "PTZ")?.let { ptzUrl = rebase(it) }
        }
        // 3. Profile token.
        val profilesXml = post(mediaUrl, Soap.body(Soap.GET_PROFILES))
        profiles = Soap.mediaProfiles(profilesXml)
        profileToken = Soap.profileTokens(profilesXml).firstOrNull()
            ?: throw OnvifException("Geen ONVIF-mediaprofiel gevonden")
    }

    var profiles: List<MediaProfile> = emptyList()
        private set

    /** Asks the camera for the RTSP address of every media profile. */
    suspend fun streamUris(): List<StreamInfo> = withContext(Dispatchers.IO) {
        if (profileToken == null) connect()
        profiles.mapNotNull { p ->
            runCatching { Soap.streamUri(post(mediaUrl, Soap.body(Soap.getStreamUri(p.token)))) }
                .getOrNull()?.let { StreamInfo(p, it) }
        }
    }

    suspend fun continuousMove(pan: Float, tilt: Float, zoom: Float = 0f) = call(ptzUrl) { t ->
        Soap.continuousMove(t, pan, tilt, zoom)
    }

    suspend fun stop() = call(ptzUrl) { t -> Soap.stop(t) }

    suspend fun presets(): List<PtzPreset> = Soap.presets(call(ptzUrl) { t -> Soap.getPresets(t) })

    suspend fun gotoPreset(token: String) = call(ptzUrl) { t -> Soap.gotoPreset(t, token) }

    suspend fun setPreset(name: String): String? =
        Xml.text(call(ptzUrl) { t -> Soap.setPreset(t, name) }, "PresetToken")

    suspend fun removePreset(token: String) = call(ptzUrl) { t -> Soap.removePreset(t, token) }

    /** What the camera reports about audio output (speaker) over ONVIF, for the talk diagnosis. */
    suspend fun audioReport(): String = withContext(Dispatchers.IO) {
        buildString {
            runCatching { if (profileToken == null) connect() }.onFailure { appendLine("ONVIF verbinden: ${it.message}") }
            val services = runCatching { post(config.onvifDeviceUrl, Soap.body(Soap.GET_SERVICES)) }
            services.onSuccess { xml ->
                val ns = Xml.texts(xml, "Namespace")
                appendLine("ONVIF-services: " + ns.joinToString(", ") { it.substringAfter("onvif.org/").substringBefore("/wsdl") })
                val dio = Xml.blocks(xml, "Service").firstOrNull { it.contains("deviceIO") }?.let { Xml.text(it, "XAddr") }
                if (dio != null) {
                    runCatching { post(rebase(dio), Soap.body(Soap.GET_AUDIO_OUTPUTS)) }
                        .onSuccess { appendLine("DeviceIO AudioOutputs: ${Xml.attrs(it, "AudioOutputs", "token").ifEmpty { listOf("geen") }}") }
                        .onFailure { appendLine("DeviceIO GetAudioOutputs: ${it.message}") }
                } else appendLine("Geen DeviceIO-service (dus geen ONVIF-speaker gemeld)")
            }.onFailure { appendLine("GetServices: ${it.message}") }
            runCatching { post(mediaUrl, Soap.body(Soap.GET_AUDIO_OUTPUT_CONFIGS)) }
                .onSuccess { appendLine("Media AudioOutputConfigurations: ${Xml.attrs(it, "Configurations", "token").ifEmpty { listOf("geen") }}") }
                .onFailure { appendLine("GetAudioOutputConfigurations: ${it.message}") }
            runCatching { post(mediaUrl, Soap.body(Soap.GET_PROFILES)) }.onSuccess { xml ->
                appendLine("Profielen met AudioOutputConfiguration: ${xml.contains("AudioOutputConfiguration")}, met AudioDecoderConfiguration: ${xml.contains("AudioDecoderConfiguration")}")
            }
        }
    }

    /** Quick unauthenticated reachability check (used by the setup wizard). */
    suspend fun ping(): Boolean = withContext(Dispatchers.IO) {
        runCatching { post(config.onvifDeviceUrl, Soap.body(Soap.GET_SYSTEM_DATE_TIME), auth = false, timeoutMs = 3000) }.isSuccess
    }

    private suspend fun call(url: String, body: (String) -> String): String = withContext(Dispatchers.IO) {
        if (profileToken == null) connect()
        post(url, Soap.body(body(profileToken!!)))
    }

    private fun rebase(xaddr: String): String = runCatching {
        val u = URL(xaddr)
        URL("http", config.host, config.onvifPort, u.file.ifEmpty { "/onvif/device_service" }).toString()
    }.getOrDefault(config.onvifDeviceUrl)

    private fun post(url: String, inner: String, auth: Boolean = true, timeoutMs: Int = 5000): String {
        val header = if (auth && config.username.isNotEmpty()) {
            WsSecurity.header(config.username, config.password, System.currentTimeMillis() + clockOffsetMs)
        } else ""
        val envelope = Soap.envelope(header, inner)
        val conn = URL(url).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/soap+xml; charset=utf-8")
            conn.outputStream.use { it.write(envelope.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                val reason = Xml.text(text, "Text") ?: "HTTP $code"
                throw OnvifException(if (code == 401 || reason.contains("NotAuthorized", true)) "ONVIF: gebruikersnaam of wachtwoord onjuist" else "ONVIF: $reason")
            }
            return text
        } finally {
            conn.disconnect()
        }
    }
}

/** SOAP message builders and response parsers (pure, unit-tested). */
object Soap {
    private const val NS = """xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl" xmlns:trt="http://www.onvif.org/ver10/media/wsdl" xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema""""

    const val GET_SYSTEM_DATE_TIME = "<tds:GetSystemDateAndTime/>"
    const val GET_CAPABILITIES = "<tds:GetCapabilities><tds:Category>All</tds:Category></tds:GetCapabilities>"
    const val GET_PROFILES = "<trt:GetProfiles/>"
    const val GET_SERVICES = "<tds:GetServices><tds:IncludeCapability>false</tds:IncludeCapability></tds:GetServices>"
    const val GET_AUDIO_OUTPUTS = "<tmd:GetAudioOutputs xmlns:tmd=\"http://www.onvif.org/ver10/deviceIO/wsdl\"/>"
    const val GET_AUDIO_OUTPUT_CONFIGS = "<trt:GetAudioOutputConfigurations/>"

    fun envelope(header: String, body: String) =
        """<?xml version="1.0" encoding="UTF-8"?><s:Envelope $NS>$header$body</s:Envelope>"""

    fun body(inner: String) = "<s:Body>$inner</s:Body>"

    private fun f(v: Float) = String.format(java.util.Locale.US, "%.3f", v.coerceIn(-1f, 1f))

    fun continuousMove(token: String, pan: Float, tilt: Float, zoom: Float) =
        "<tptz:ContinuousMove><tptz:ProfileToken>${Xml.escape(token)}</tptz:ProfileToken><tptz:Velocity>" +
            "<tt:PanTilt x=\"${f(pan)}\" y=\"${f(tilt)}\"/>" +
            (if (zoom != 0f) "<tt:Zoom x=\"${f(zoom)}\"/>" else "") +
            "</tptz:Velocity></tptz:ContinuousMove>"

    fun stop(token: String) =
        "<tptz:Stop><tptz:ProfileToken>${Xml.escape(token)}</tptz:ProfileToken><tptz:PanTilt>true</tptz:PanTilt><tptz:Zoom>true</tptz:Zoom></tptz:Stop>"

    fun getPresets(token: String) = "<tptz:GetPresets><tptz:ProfileToken>${Xml.escape(token)}</tptz:ProfileToken></tptz:GetPresets>"

    fun gotoPreset(token: String, preset: String) =
        "<tptz:GotoPreset><tptz:ProfileToken>${Xml.escape(token)}</tptz:ProfileToken><tptz:PresetToken>${Xml.escape(preset)}</tptz:PresetToken></tptz:GotoPreset>"

    fun setPreset(token: String, name: String) =
        "<tptz:SetPreset><tptz:ProfileToken>${Xml.escape(token)}</tptz:ProfileToken><tptz:PresetName>${Xml.escape(name)}</tptz:PresetName></tptz:SetPreset>"

    fun removePreset(token: String, preset: String) =
        "<tptz:RemovePreset><tptz:ProfileToken>${Xml.escape(token)}</tptz:ProfileToken><tptz:PresetToken>${Xml.escape(preset)}</tptz:PresetToken></tptz:RemovePreset>"

    fun getStreamUri(token: String) =
        "<trt:GetStreamUri><trt:StreamSetup><tt:Stream>RTP-Unicast</tt:Stream><tt:Transport><tt:Protocol>RTSP</tt:Protocol></tt:Transport></trt:StreamSetup>" +
            "<trt:ProfileToken>${Xml.escape(token)}</trt:ProfileToken></trt:GetStreamUri>"

    fun streamUri(xml: String): String? = Xml.text(xml, "Uri")?.let { Xml.unescape(it) }?.takeIf { it.startsWith("rtsp", true) }

    /** Profiles with the resolution of their video encoder. */
    fun mediaProfiles(xml: String): List<MediaProfile> =
        Regex("<(?:[\\w-]+:)?Profiles\\s[^>]*?\\btoken=\"([^\"]*)\"[^>]*?(?:/>|>(.*?)</(?:[\\w-]+:)?Profiles>)", RegexOption.DOT_MATCHES_ALL)
            .findAll(xml).map { m ->
                val res = Xml.blocks(m.groupValues[2], "Resolution").firstOrNull() ?: ""
                MediaProfile(m.groupValues[1], Xml.text(res, "Width")?.toIntOrNull() ?: 0, Xml.text(res, "Height")?.toIntOrNull() ?: 0)
            }.toList()

    fun xaddr(caps: String, service: String): String? =
        Xml.blocks(caps, service).firstNotNullOfOrNull { Xml.text(it, "XAddr") }

    fun profileTokens(xml: String): List<String> = Xml.attrs(xml, "Profiles", "token")

    fun presets(xml: String): List<PtzPreset> =
        Regex("<(?:[\\w-]+:)?Preset\\s[^>]*?\\btoken=\"([^\"]*)\"[^>]*?(?:/>|>(.*?)</(?:[\\w-]+:)?Preset>)", RegexOption.DOT_MATCHES_ALL)
            .findAll(xml).map { m ->
                val token = m.groupValues[1]
                val name = Xml.text(m.groupValues[2], "Name")?.takeIf { it.isNotBlank() } ?: "Preset $token"
                PtzPreset(token, name)
            }.toList()

    fun parseUtcMillis(xml: String): Long? {
        val utc = Xml.blocks(xml, "UTCDateTime").firstOrNull() ?: return null
        fun n(tag: String) = Xml.text(utc, tag)?.toIntOrNull()
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            clear()
            set(n("Year") ?: return null, (n("Month") ?: return null) - 1, n("Day") ?: return null,
                n("Hour") ?: 0, n("Minute") ?: 0, n("Second") ?: 0)
        }
        return cal.timeInMillis
    }
}
