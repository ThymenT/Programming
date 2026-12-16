package nl.tripcam.babymonitor

import kotlinx.coroutines.runBlocking
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.onvif.OnvifException
import nl.tripcam.babymonitor.onvif.OnvifPtzClient
import nl.tripcam.babymonitor.onvif.WsSecurity
import nl.tripcam.babymonitor.onvif.Xml
import nl.tripcam.babymonitor.talk.BackchannelUnsupportedException
import nl.tripcam.babymonitor.talk.G711
import nl.tripcam.babymonitor.talk.RtspAuth
import nl.tripcam.babymonitor.talk.RtspBackchannelClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.BufferedReader
import java.io.DataInputStream
import java.io.InputStreamReader
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

/** A tiny fake ONVIF camera speaking RTSP with Digest auth and an audio backchannel. */
private class FakeRtspCamera(
    private val withBackchannel: Boolean,
    private val validPaths: Set<String>? = null,
    private val arentiStyle: Boolean = false,
) : AutoCloseable {
    val server = ServerSocket(0)
    val port get() = server.localPort
    val methods = CopyOnWriteArrayList<String>()
    val rtpPayloads = CopyOnWriteArrayList<ByteArray>()
    @Volatile var rtpHeaders = CopyOnWriteArrayList<ByteArray>()
    private val nonce = "f00dfeed"

    init {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val sock = try { server.accept() } catch (_: Exception) { break }
                thread(isDaemon = true) { serve(sock) }
            }
        }
    }

    private fun serve(s: java.net.Socket) {
        run {
            val inp = DataInputStream(s.getInputStream().buffered())
            val out = s.getOutputStream()
            try {
                while (true) {
                    inp.mark(1)
                    val first = inp.read()
                    if (first < 0) break
                    if (first == '$'.code) {
                        inp.read()
                        val len = inp.readUnsignedShort()
                        val pkt = ByteArray(len); inp.readFully(pkt)
                        rtpHeaders.add(pkt.copyOfRange(0, 12)); rtpPayloads.add(pkt.copyOfRange(12, len))
                        continue
                    }
                    val lines = ArrayList<String>()
                    var line = (first.toChar() + readLine(inp))
                    while (line.isNotEmpty()) { lines.add(line); line = readLine(inp) }
                    val (method, uri) = lines[0].split(' ')
                    val headers = lines.drop(1).associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
                    val cseq = headers["cseq"]
                    methods.add(method)
                    if (method == "TEARDOWN" || method == "GET_PARAMETER") continue
                    val auth = headers["authorization"]
                    if (auth == null || !validDigest(auth, method, uri)) {
                        out.write("RTSP/1.0 401 Unauthorized\r\nCSeq: $cseq\r\nWWW-Authenticate: Basic realm=\"cam\"\r\nWWW-Authenticate: Digest realm=\"cam\", nonce=\"$nonce\"\r\n\r\n".toByteArray())
                        continue
                    }
                    val path = java.net.URI(uri).path.trimStart('/')
                    if (method == "DESCRIBE" && validPaths != null && path !in validPaths) {
                        out.write("RTSP/1.0 454 Session Not Found\r\nCSeq: $cseq\r\n\r\n".toByteArray()); out.flush()
                        continue
                    }
                    when (method) {
                        "DESCRIBE" -> {
                            val require = headers["require"]
                            val back = if (withBackchannel && require == "www.onvif.org/ver20/backchannel")
                                "m=audio 0 RTP/AVP 8\r\na=rtpmap:8 PCMA/8000\r\na=control:trackID=5\r\na=sendonly\r\n" else ""
                            val sdp = if (arentiStyle) ARENTI_SDP.replace("HOST", uri) else "v=0\r\ns=cam\r\nt=0 0\r\nm=video 0 RTP/AVP 96\r\na=rtpmap:96 H264/90000\r\na=control:trackID=1\r\na=recvonly\r\n$back"
                            out.write("RTSP/1.0 200 OK\r\nCSeq: $cseq\r\nContent-Base: $uri/\r\nContent-Type: application/sdp\r\nContent-Length: ${sdp.length}\r\n\r\n$sdp".toByteArray())
                        }
                        "SETUP" -> {
                            check(uri.endsWith(if (arentiStyle) "/track2" else "/trackID=5")) { "SETUP on wrong track $uri" }
                            out.write("RTSP/1.0 200 OK\r\nCSeq: $cseq\r\nSession: 12345678;timeout=60\r\nTransport: RTP/AVP/TCP;unicast;interleaved=4-5\r\n\r\n".toByteArray())
                        }
                        "PLAY" -> {
                            check(headers["session"] == "12345678")
                            out.write("RTSP/1.0 200 OK\r\nCSeq: $cseq\r\nSession: 12345678\r\n\r\n".toByteArray())
                            // interleaved RTCP noise the client must skip
                            out.write(byteArrayOf('$'.code.toByte(), 1, 0, 4, 1, 2, 3, 4))
                        }
                        else -> out.write("RTSP/1.0 200 OK\r\nCSeq: $cseq\r\n\r\n".toByteArray())
                    }
                    out.flush()
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun validDigest(h: String, method: String, uri: String): Boolean {
        if (!h.startsWith("Digest")) return false
        val ha1 = RtspAuth.md5("admin:cam:geheim")
        val ha2 = RtspAuth.md5("$method:${RtspAuth.param(h, "uri")}")
        return RtspAuth.param(h, "uri") == uri && RtspAuth.param(h, "response") == RtspAuth.md5("$ha1:$nonce:$ha2")
    }

    private fun readLine(i: DataInputStream): String {
        val sb = StringBuilder()
        while (true) {
            val c = i.read()
            if (c < 0 || c == '\n'.code) break
            if (c != '\r'.code) sb.append(c.toChar())
        }
        return sb.toString()
    }

    override fun close() = server.close()

    companion object {
        /** The real answer of an Arenti P2Q (server "pps_rtsp"), with and without Require. */
        val ARENTI_SDP = "v=0\r\no=- 0 0 IN IP4 0.0.0.0\r\ns=pps_rtsp\r\nt=0 0\r\na=control:HOST\r\na=range:npt=0-\r\n" +
            "m=video 0 RTP/AVP 96\r\nc=IN IP4 0.0.0.0\r\na=rtpmap:96 H264/90000\r\na=control:HOST/track1\r\n" +
            "m=audio 0 RTP/AVP 0\r\nc=IN IP4 0.0.0.0\r\na=rtpmap:0 PCMU/8000/1\r\na=control:HOST/track2\r\n"
    }
}

class FakeRtspCameraTest {
    private fun cfg(port: Int) = CameraConfig(host = "127.0.0.1", rtspPort = port, username = "admin", password = "geheim", subPath = "102", mainPath = "102")

    @Test fun talkSessionSendsAlawRtpOverInterleavedChannel() {
        FakeRtspCamera(withBackchannel = true).use { cam ->
            val session = RtspBackchannelClient(cfg(cam.port)).open()
            assertEquals(true, session.track.aLaw)
            val pcm = ShortArray(400) { (it * 50).toShort() }
            session.sendPcm(pcm, pcm.size)
            Thread.sleep(300)
            session.close()
            Thread.sleep(200)
            assertEquals(listOf("DESCRIBE", "DESCRIBE", "SETUP", "PLAY"), cam.methods.take(4))
            assertTrue(cam.methods.contains("TEARDOWN"))
            assertEquals(listOf(160, 160, 80), cam.rtpPayloads.map { it.size })
            val h0 = cam.rtpHeaders[0]; val h1 = cam.rtpHeaders[1]
            assertEquals(0x80, h0[0].toInt() and 0xFF)
            assertEquals(8, h0[1].toInt() and 0x7F)
            val seq0 = ((h0[2].toInt() and 0xFF) shl 8) or (h0[3].toInt() and 0xFF)
            val seq1 = ((h1[2].toInt() and 0xFF) shl 8) or (h1[3].toInt() and 0xFF)
            assertEquals((seq0 + 1) and 0xFFFF, seq1)
            val ts0 = java.nio.ByteBuffer.wrap(h0, 4, 4).int; val ts1 = java.nio.ByteBuffer.wrap(h1, 4, 4).int
            assertEquals(160, ts1 - ts0)
            assertEquals(G711.linearToAlaw(pcm[10].toInt()), cam.rtpPayloads[0][10])
        }
    }

    @Test fun cameraWithoutBackchannelIsReportedClearly() {
        FakeRtspCamera(withBackchannel = false).use { cam ->
            try {
                RtspBackchannelClient(cfg(cam.port)).open()
                fail("expected BackchannelUnsupportedException")
            } catch (_: BackchannelUnsupportedException) {
            }
        }
    }

    @Test fun discoveryFindsArentiStylePathAfter454() = kotlinx.coroutines.runBlocking {
        FakeRtspCamera(false, validPaths = setOf("Streaming/Channels/101", "Streaming/Channels/102")).use { cam ->
            val old = cfg(cam.port).copy(subPath = "102", mainPath = "101")
            assertEquals(454, RtspBackchannelClient(old).checkStream("102"))
            val r = nl.tripcam.babymonitor.onvif.StreamDiscovery.discover(old, includeOnvif = false)!!
            assertEquals("Streaming/Channels/102", r.config.subPath)
            assertEquals("Streaming/Channels/101", r.config.mainPath)
        }
    }

    @Test fun discoveryGivesUpCleanly() = kotlinx.coroutines.runBlocking {
        FakeRtspCamera(false, validPaths = setOf("nothing/here")).use { cam ->
            assertEquals(null, nl.tripcam.babymonitor.onvif.StreamDiscovery.discover(cfg(cam.port), includeOnvif = false))
        }
    }

    @Test fun diagnosisListsAudioTracksWithoutPassword() {
        FakeRtspCamera(withBackchannel = true).use { cam ->
            val d = RtspBackchannelClient(cfg(cam.port)).diagnose()
            assertTrue(d, d.contains("DESCRIBE met Require-backchannel: 200"))
            assertTrue(d, d.contains("trackID=5 sendonly [PCMA/8000]"))
            assertTrue(!d.contains("geheim"))
        }
    }

    @Test fun arentiHasNoBackchannelButExperimentalModeUsesStreamTrack() {
        FakeRtspCamera(withBackchannel = false, arentiStyle = true).use { cam ->
            try {
                RtspBackchannelClient(cfg(cam.port)).open(); fail("standard mode must report unsupported")
            } catch (_: BackchannelUnsupportedException) {
            }
        }
        FakeRtspCamera(withBackchannel = false, arentiStyle = true).use { cam ->
            val session = RtspBackchannelClient(cfg(cam.port), useStreamAudio = true).open()
            assertTrue(session.track.control.endsWith("/track2"))
            assertEquals(false, session.track.aLaw) // PCMU
            session.sendPcm(ShortArray(160), 160)
            Thread.sleep(300)
            session.close()
            assertEquals(1, cam.rtpPayloads.size)
            assertEquals(0, cam.rtpHeaders[0][1].toInt() and 0x7F)
        }
    }

    @Test fun streamCheckUsesDigestAuth() {
        FakeRtspCamera(withBackchannel = false).use { cam ->
            assertEquals(200, RtspBackchannelClient(cfg(cam.port)).checkStream("102"))
        }
    }
}

class FakeOnvifTest {
    @Test fun ptzFlowWithVerifiedPasswordDigest() = runBlocking {
        val calls = CopyOnWriteArrayList<String>()
        val server = MiniHttpServer { path, body ->
            val op = Regex("<s:Body><(?:\\w+:)?(\\w+)").find(body)!!.groupValues[1]
            calls.add("$path $op")
            var status = 200
            if (op != "GetSystemDateAndTime") {
                val nonce = Base64.getDecoder().decode(Xml.text(body, "Nonce"))
                val created = Xml.text(body, "Created")!!
                val pd = Xml.text(body, "Password")
                if (pd != WsSecurity.digest(nonce, created, "geheim") || !created.startsWith("2026-12-16T02:1")) status = 400
            }
            status to when {
                status != 200 -> "<s:Envelope><s:Body><s:Fault><s:Reason><s:Text>NotAuthorized</s:Text></s:Reason></s:Fault></s:Body></s:Envelope>"
                op == "GetSystemDateAndTime" -> "<s:Envelope><s:Body><tt:UTCDateTime><tt:Time><tt:Hour>2</tt:Hour><tt:Minute>14</tt:Minute><tt:Second>33</tt:Second></tt:Time><tt:Date><tt:Year>2026</tt:Year><tt:Month>12</tt:Month><tt:Day>16</tt:Day></tt:Date></tt:UTCDateTime></s:Body></s:Envelope>"
                op == "GetCapabilities" -> "<s:Envelope><s:Body><tt:Media><tt:XAddr>http://10.9.9.9:80/onvif/media</tt:XAddr></tt:Media><tt:PTZ><tt:XAddr>http://10.9.9.9:80/onvif/ptz</tt:XAddr></tt:PTZ></s:Body></s:Envelope>"
                op == "GetProfiles" -> "<s:Envelope><s:Body><trt:Profiles token=\"PROF_000\"/></s:Body></s:Envelope>"
                op == "GetPresets" -> "<s:Envelope><s:Body><tptz:Preset token=\"1\"><tt:Name>Bedje</tt:Name></tptz:Preset></s:Body></s:Envelope>"
                op == "GetStreamUri" -> "<s:Envelope><s:Body><trt:MediaUri><tt:Uri>rtsp://10.9.9.9:8554/Streaming/Channels/102?a=1&amp;b=2</tt:Uri></trt:MediaUri></s:Body></s:Envelope>"
                op == "SetPreset" -> "<s:Envelope><s:Body><tptz:PresetToken>2</tptz:PresetToken></s:Body></s:Envelope>"
                else -> "<s:Envelope><s:Body/></s:Envelope>"
            }
        }
        try {
            val port = server.port
            val client = OnvifPtzClient(CameraConfig(host = "127.0.0.1", onvifPort = port, password = "geheim"))
            client.connect()
            assertEquals("PROF_000", client.profileToken)
            client.continuousMove(0.5f, 0f)
            client.stop()
            assertEquals("Bedje", client.presets().single().name)
            assertEquals("2", client.setPreset("Raam"))
            assertEquals("rtsp://10.9.9.9:8554/Streaming/Channels/102?a=1&b=2", client.streamUris().single().uri)
            // service addresses were re-pointed at the configured host:port
            assertEquals(
                listOf(
                    "/onvif/device_service GetSystemDateAndTime", "/onvif/device_service GetCapabilities",
                    "/onvif/media GetProfiles", "/onvif/ptz ContinuousMove", "/onvif/ptz Stop",
                    "/onvif/ptz GetPresets", "/onvif/ptz SetPreset", "/onvif/media GetStreamUri",
                ), calls
            )
            // wrong password -> readable error
            val bad = OnvifPtzClient(CameraConfig(host = "127.0.0.1", onvifPort = port, password = "fout"))
            try { bad.connect(); fail() } catch (e: OnvifException) { assertTrue(e.message!!.contains("wachtwoord")) }
        } finally {
            server.close()
        }
        Unit
    }
}

/** Minimal blocking HTTP/1.1 server for tests (one request per connection). */
class MiniHttpServer(private val handler: (path: String, body: String) -> Pair<Int, String>) : AutoCloseable {
    private val server = ServerSocket(0)
    val port get() = server.localPort

    init {
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val s = try { server.accept() } catch (_: Exception) { break }
                s.use { sock ->
                    val inp = DataInputStream(sock.getInputStream().buffered())
                    fun line(): String {
                        val sb = StringBuilder()
                        while (true) {
                            val c = inp.read()
                            if (c < 0 || c == '\n'.code) break
                            if (c != '\r'.code) sb.append(c.toChar())
                        }
                        return sb.toString()
                    }
                    val path = line().split(' ')[1]
                    var len = 0
                    while (true) {
                        val h = line()
                        if (h.isEmpty()) break
                        if (h.lowercase().startsWith("content-length:")) len = h.substringAfter(':').trim().toInt()
                    }
                    val body = ByteArray(len).also { inp.readFully(it) }
                    val (status, resp) = handler(path, String(body, Charsets.UTF_8))
                    val bytes = resp.toByteArray()
                    sock.getOutputStream().apply {
                        write("HTTP/1.1 $status X\r\nContent-Type: application/soap+xml\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".toByteArray())
                        write(bytes); flush()
                    }
                }
            }
        }
    }

    override fun close() = server.close()
}
