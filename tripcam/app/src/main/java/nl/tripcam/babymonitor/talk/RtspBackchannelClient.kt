package nl.tripcam.babymonitor.talk

import nl.tripcam.babymonitor.config.CameraConfig
import java.io.BufferedInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import kotlin.random.Random

class BackchannelUnsupportedException : IOException("De camera biedt lokaal geen terugspreekkanaal (ONVIF backchannel) aan")

/**
 * ONVIF RTSP audio backchannel over RTSP/TCP-interleaved.
 * DESCRIBE with `Require: www.onvif.org/ver20/backchannel`, SETUP the sendonly audio track,
 * PLAY, then push G.711 RTP packets on the interleaved channel.
 */
/**
 * @param useStreamAudio experimental: when the camera offers no backchannel, send audio back on the
 *   regular (camera -> phone) audio track. Some firmware plays what it receives there.
 */
class RtspBackchannelClient(private val config: CameraConfig, private val useStreamAudio: Boolean = false) {

    data class Response(val code: Int, val headers: Map<String, String>, val body: String)

    /** Opens a talk session. Blocking; call from a background thread. */
    fun open(): Session {
        var lastError: IOException = BackchannelUnsupportedException()
        for (path in listOf(config.subPath, config.mainPath).distinct()) {
            val url = "rtsp://${config.host}:${config.rtspPort}/${path.trimStart('/')}"
            val conn = try {
                Connection(url)
            } catch (e: IOException) {
                lastError = e
                continue
            }
            try {
                val (track, sdpBase) = conn.describe()
                val trackUrl = Sdp.resolveControl(sdpBase, track.control)
                val setup = conn.request(
                    "SETUP", trackUrl,
                    mapOf("Transport" to "RTP/AVP/TCP;unicast;interleaved=0-1", REQUIRE)
                )
                if (setup.code != 200) throw IOException("SETUP mislukt (${setup.code})")
                conn.session = setup.headers["session"]?.substringBefore(';')?.trim()
                val channel = Regex("interleaved=(\\d+)").find(setup.headers["transport"] ?: "")
                    ?.groupValues?.get(1)?.toIntOrNull() ?: 0
                val play = conn.request("PLAY", sdpBase, mapOf("Range" to "npt=0.000-", REQUIRE))
                if (play.code != 200) throw IOException("PLAY mislukt (${play.code})")
                return Session(conn, track, channel, sdpBase)
            } catch (e: IOException) {
                conn.close()
                lastError = e
            }
        }
        throw lastError
    }

    /** DESCRIBE on the configured stream path (normal, no backchannel). Returns the RTSP status code. */
    fun checkStream(path: String): Int {
        val url = "rtsp://${config.host}:${config.rtspPort}/${path.trimStart('/')}"
        val conn = Connection(url)
        try {
            return conn.request("DESCRIBE", url, mapOf("Accept" to "application/sdp")).code
        } finally {
            conn.close()
        }
    }

    /** Raw RTSP answers about audio, for the talk diagnosis (never contains the password). */
    fun diagnose(): String = buildString {
        for (path in listOf(config.subPath, config.mainPath).distinct()) {
            val url = "rtsp://${config.host}:${config.rtspPort}/${path.trimStart('/')}"
            appendLine("== RTSP $url")
            val conn = try { Connection(url) } catch (e: IOException) { appendLine("verbinden mislukt: ${e.message}"); continue }
            try {
                val opt = conn.request("OPTIONS", url)
                appendLine("OPTIONS ${opt.code}  Public: ${opt.headers["public"] ?: "-"}")
                for ((label, extra) in listOf("met Require-backchannel" to mapOf("Accept" to "application/sdp", REQUIRE),
                    "zonder Require" to mapOf("Accept" to "application/sdp"))) {
                    val r = conn.request("DESCRIBE", url, extra)
                    appendLine("-- DESCRIBE $label: ${r.code}")
                    r.headers["unsupported"]?.let { appendLine("Unsupported: $it") }
                    val audio = Sdp.audioSections(r.body)
                    appendLine("audiotracks: " + if (audio.isEmpty()) "geen" else audio.joinToString("; ") {
                        "${it.control} ${it.direction} [${it.codecs}]"
                    })
                    if (r.body.isNotBlank()) appendLine(r.body.trim().lines().filter { l ->
                        !l.startsWith("a=fmtp") && !l.startsWith("a=x-") }.joinToString("\n"))
                }
            } catch (e: IOException) {
                appendLine("fout: ${e.message}")
            } finally {
                conn.close()
            }
        }
    }

    /** True if the camera advertises a backchannel (DESCRIBE only). */
    fun probe(): BackchannelTrack? {
        for (path in listOf(config.subPath, config.mainPath).distinct()) {
            val conn = try {
                Connection("rtsp://${config.host}:${config.rtspPort}/${path.trimStart('/')}")
            } catch (_: IOException) {
                return null
            }
            try {
                return conn.describe().first
            } catch (_: IOException) {
            } finally {
                conn.close()
            }
        }
        return null
    }

    inner class Connection(val url: String) {
        private val socket = Socket()
        private lateinit var input: InputStream
        private lateinit var output: OutputStream
        private var cseq = 0
        private val auth = RtspAuth(config.username, config.password)
        var session: String? = null

        init {
            val host = config.host
            socket.connect(InetSocketAddress(host, config.rtspPort), 4000)
            socket.soTimeout = 5000
            socket.tcpNoDelay = true
            input = BufferedInputStream(socket.getInputStream())
            output = socket.getOutputStream()
        }

        fun describe(): Pair<BackchannelTrack, String> {
            val r = request("DESCRIBE", url, mapOf("Accept" to "application/sdp", REQUIRE))
            if (r.code == 551 || r.code == 501) throw BackchannelUnsupportedException()
            if (r.code != 200) throw IOException("DESCRIBE mislukt (${r.code})")
            val base = r.headers["content-base"] ?: r.headers["content-location"] ?: url
            Sdp.findBackchannel(r.body)?.let { return it to base }
            // Not marked the ONVIF way: compare with the normal answer to spot an extra (talk) track.
            val normal = request("DESCRIBE", url, mapOf("Accept" to "application/sdp"))
            val track = Sdp.findBackchannel(r.body, normal.body.takeIf { normal.code == 200 })
                ?: (if (useStreamAudio) Sdp.audioSections(r.body).firstNotNullOfOrNull { it.track } else null)
                ?: throw BackchannelUnsupportedException()
            return track to base
        }

        @Synchronized
        fun request(method: String, uri: String, extra: Map<String, String> = emptyMap()): Response {
            var resp = send(method, uri, extra)
            if (resp.code == 401) {
                val challenge = resp.headers["www-authenticate"] ?: throw IOException("Authenticatie geweigerd")
                auth.onChallenge(challenge)
                resp = send(method, uri, extra)
                if (resp.code == 401) throw IOException("RTSP: gebruikersnaam of wachtwoord onjuist")
            }
            return resp
        }

        private fun send(method: String, uri: String, extra: Map<String, String>): Response {
            cseq++
            val sb = StringBuilder("$method $uri RTSP/1.0\r\nCSeq: $cseq\r\nUser-Agent: TripCam\r\n")
            extra.forEach { (k, v) -> sb.append("$k: $v\r\n") }
            session?.let { sb.append("Session: $it\r\n") }
            if (auth.hasChallenge) auth.header(method, uri)?.let { sb.append("Authorization: $it\r\n") }
            sb.append("\r\n")
            synchronized(output) {
                output.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
                output.flush()
            }
            return readResponse()
        }

        /** Reads the next RTSP response, skipping interleaved binary frames. */
        fun readResponse(): Response {
            while (true) {
                val first = input.read()
                if (first < 0) throw IOException("Verbinding gesloten door camera")
                if (first == '$'.code) {
                    input.read()
                    val len = (input.read() shl 8) or input.read()
                    skipFully(len)
                    continue
                }
                val statusLine = (first.toChar() + readLine()).trim()
                if (!statusLine.startsWith("RTSP/")) continue
                val code = statusLine.split(' ').getOrNull(1)?.toIntOrNull() ?: 0
                val headers = HashMap<String, String>()
                while (true) {
                    val l = readLine()
                    if (l.isEmpty()) break
                    val i = l.indexOf(':')
                    if (i > 0) {
                        val k = l.substring(0, i).trim().lowercase()
                        val v = l.substring(i + 1).trim()
                        // Keep the Digest challenge if both Basic and Digest are offered.
                        if (k == "www-authenticate" && headers[k]?.startsWith("Digest", true) == true) continue
                        headers[k] = v
                    }
                }
                val len = headers["content-length"]?.toIntOrNull() ?: 0
                val body = if (len > 0) String(readFully(len), Charsets.UTF_8) else ""
                return Response(code, headers, body)
            }
        }

        private fun readLine(): String {
            val sb = StringBuilder()
            while (true) {
                val c = input.read()
                if (c < 0) throw IOException("Verbinding gesloten")
                if (c == '\n'.code) break
                if (c != '\r'.code) sb.append(c.toChar())
            }
            return sb.toString()
        }

        private fun readFully(n: Int): ByteArray {
            val b = ByteArray(n)
            var off = 0
            while (off < n) {
                val r = input.read(b, off, n - off)
                if (r < 0) throw IOException("Verbinding gesloten")
                off += r
            }
            return b
        }

        private fun skipFully(n: Int) { readFully(n) }

        fun writeRaw(data: ByteArray) = synchronized(output) { output.write(data); output.flush() }

        fun startDrainThread(onClosed: () -> Unit) = Thread({
            socket.soTimeout = 0
            try {
                while (!socket.isClosed) readResponse()
            } catch (_: IOException) {
            }
            onClosed()
        }, "rtsp-backchannel-rx").apply { isDaemon = true; start() }

        fun close() = runCatching { socket.close() }
    }

    /** A live talk session. [sendPcm] takes 8 kHz mono PCM16 at real-time pace. */
    inner class Session(
        private val conn: Connection,
        val track: BackchannelTrack,
        private val channel: Int,
        private val baseUrl: String,
    ) {
        @Volatile var closed = false; private set
        private var seq = Random.nextInt(0, 0xFFFF)
        private var timestamp = Random.nextInt()
        private val ssrc = Random.nextInt()
        private var lastKeepAlive = System.currentTimeMillis()

        init {
            conn.startDrainThread { closed = true }
        }

        fun sendPcm(pcm: ShortArray, count: Int) {
            if (closed) throw IOException("Terugspreekverbinding verbroken")
            var off = 0
            while (off < count) {
                val n = minOf(160, count - off)
                val chunk = pcm.copyOfRange(off, off + n)
                sendRtp(G711.encode(chunk, n, track.aLaw), n)
                off += n
            }
            if (System.currentTimeMillis() - lastKeepAlive > 25_000) {
                lastKeepAlive = System.currentTimeMillis()
                runCatching {
                    val ka = "GET_PARAMETER $baseUrl RTSP/1.0\r\nCSeq: 999\r\nSession: ${conn.session}\r\n\r\n"
                    conn.writeRaw(ka.toByteArray(Charsets.ISO_8859_1))
                }
            }
        }

        private fun sendRtp(payload: ByteArray, samples: Int) {
            val rtpLen = 12 + payload.size
            val pkt = ByteArray(4 + rtpLen)
            pkt[0] = '$'.code.toByte(); pkt[1] = channel.toByte()
            pkt[2] = (rtpLen shr 8).toByte(); pkt[3] = rtpLen.toByte()
            pkt[4] = 0x80.toByte()
            pkt[5] = (track.payloadType and 0x7F).toByte()
            pkt[6] = (seq shr 8).toByte(); pkt[7] = seq.toByte()
            for (i in 0..3) pkt[8 + i] = (timestamp shr (24 - 8 * i)).toByte()
            for (i in 0..3) pkt[12 + i] = (ssrc shr (24 - 8 * i)).toByte()
            System.arraycopy(payload, 0, pkt, 16, payload.size)
            seq = (seq + 1) and 0xFFFF
            timestamp += samples
            try {
                conn.writeRaw(pkt)
            } catch (e: IOException) {
                closed = true; throw e
            }
        }

        fun close() {
            if (closed) { conn.close(); return }
            closed = true
            runCatching {
                val td = "TEARDOWN $baseUrl RTSP/1.0\r\nCSeq: 1000\r\nSession: ${conn.session}\r\n\r\n"
                conn.writeRaw(td.toByteArray(Charsets.ISO_8859_1))
            }
            conn.close()
        }
    }

    companion object {
        private val REQUIRE = "Require" to "www.onvif.org/ver20/backchannel"
    }
}
