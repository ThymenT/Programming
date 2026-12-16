package nl.tripcam.babymonitor

import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.config.QrPayload
import nl.tripcam.babymonitor.config.RtspTransport
import nl.tripcam.babymonitor.config.StreamQuality
import nl.tripcam.babymonitor.history.SoundTimeline
import nl.tripcam.babymonitor.media.LevelMath
import nl.tripcam.babymonitor.onvif.PtzPreset
import nl.tripcam.babymonitor.onvif.Soap
import nl.tripcam.babymonitor.talk.Sdp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QrPayloadTest {
    @Test fun roundTrip() {
        val c = CameraConfig("192.168.178.159", 8554, 8000, "admin", "p@ss:wo=rd%\nmet spatie 🍼", "101", "102", RtspTransport.UDP)
        val text = QrPayload.encode(c)
        assertTrue(text.startsWith("TRIPCAM1:"))
        assertEquals(c, QrPayload.decode(text))
    }

    @Test fun defaultsRoundTrip() {
        val c = CameraConfig(password = "x")
        assertEquals(c, QrPayload.decode(QrPayload.encode(c)))
    }

    @Test fun rejectsTamperedOrForeign() {
        val text = QrPayload.encode(CameraConfig(password = "secret"))
        val parts = text.split(':')
        val flipped = parts[1].let { (if (it[5] == 'A') 'B' else 'A').let { ch -> it.substring(0, 5) + ch + it.substring(6) } }
        assertNull(QrPayload.decode("${parts[0]}:$flipped:${parts[2]}"))
        assertNull(QrPayload.decode("https://example.com"))
        assertNull(QrPayload.decode("TRIPCAM1:!!!:00000000"))
        assertNull(QrPayload.decode(""))
    }

    @Test fun rtspUrlEscapesCredentials() {
        val c = CameraConfig(password = "a@b:c d")
        assertEquals("rtsp://admin:a%40b%3Ac%20d@192.168.178.159:8554/Streaming/Channels/102", c.rtspUrl(StreamQuality.SD))
        assertEquals("rtsp://192.168.178.159:8554/Streaming/Channels/101", c.rtspUrl(StreamQuality.HD, withCredentials = false))
    }
}

class SdpTest {
    private val sdp = """
        v=0
        o=- 0 0 IN IP4 192.168.178.159
        s=Session
        t=0 0
        a=control:*
        m=video 0 RTP/AVP 96
        a=rtpmap:96 H264/90000
        a=control:trackID=1
        a=recvonly
        m=audio 0 RTP/AVP 8
        a=rtpmap:8 PCMA/8000
        a=control:trackID=2
        a=recvonly
        m=audio 0 RTP/AVP 0
        a=rtpmap:0 PCMU/8000
        a=control:trackID=3
        a=sendonly
    """.trimIndent().replace("\n", "\r\n")

    @Test fun findsSendonlyBackchannel() {
        val t = Sdp.findBackchannel(sdp)
        assertNotNull(t)
        assertEquals("trackID=3", t!!.control)
        assertEquals(0, t.payloadType)
        assertEquals(false, t.aLaw)
        assertEquals(8000, t.clockRate)
    }

    @Test fun noBackchannel() {
        assertNull(Sdp.findBackchannel(sdp.replace("a=sendonly", "a=recvonly")))
    }

    @Test fun staticPayloadWithoutRtpmap() {
        val s = "v=0\r\nm=audio 0 RTP/AVP 8\r\na=control:back\r\na=sendonly\r\n"
        assertEquals(true, Sdp.findBackchannel(s)!!.aLaw)
    }

    @Test fun extraTrackOnlyWithRequireIsBackchannel() {
        val normal = "v=0\r\nm=video 0 RTP/AVP 96\r\na=control:track1\r\nm=audio 0 RTP/AVP 8\r\na=rtpmap:8 PCMA/8000\r\na=control:track2\r\n"
        val withRequire = normal + "m=audio 0 RTP/AVP 8\r\na=rtpmap:8 PCMA/8000\r\na=control:track3\r\n"
        assertNull(Sdp.findBackchannel(withRequire))
        assertEquals("track3", Sdp.findBackchannel(withRequire, normal)!!.control)
    }

    @Test fun twoWayAudioTrack() {
        val s = "v=0\r\nm=audio 0 RTP/AVP 0\r\na=control:in\r\na=recvonly\r\nm=audio 0 RTP/AVP 0\r\na=control:talk\r\na=sendrecv\r\n"
        assertEquals("talk", Sdp.findBackchannel(s)!!.control)
    }

    @Test fun nonG711BackchannelIsNotUsable() {
        val s = "v=0\r\nm=audio 0 RTP/AVP 97\r\na=rtpmap:97 MPEG4-GENERIC/16000\r\na=control:t\r\na=sendonly\r\n"
        assertNull(Sdp.findBackchannel(s))
        assertEquals("MPEG4-GENERIC/16000", Sdp.audioSections(s).single().codecs)
    }

    @Test fun resolveControl() {
        assertEquals("rtsp://h:8554/102/trackID=3", Sdp.resolveControl("rtsp://h:8554/102/", "trackID=3"))
        assertEquals("rtsp://h/x", Sdp.resolveControl("rtsp://h:8554/102/", "rtsp://h/x"))
    }
}

class SoapTest {
    @Test fun capabilitiesAndProfiles() {
        val caps = """<env:Envelope><env:Body><tds:GetCapabilitiesResponse><tds:Capabilities>
            <tt:Device><tt:XAddr>http://10.0.0.1/onvif/device_service</tt:XAddr></tt:Device>
            <tt:Media><tt:XAddr>http://10.0.0.1:8000/onvif/Media</tt:XAddr><tt:StreamingCapabilities/></tt:Media>
            <tt:PTZ><tt:XAddr>http://10.0.0.1:8000/onvif/PTZ</tt:XAddr></tt:PTZ>
            </tds:Capabilities></tds:GetCapabilitiesResponse></env:Body></env:Envelope>"""
        assertEquals("http://10.0.0.1:8000/onvif/Media", Soap.xaddr(caps, "Media"))
        assertEquals("http://10.0.0.1:8000/onvif/PTZ", Soap.xaddr(caps, "PTZ"))
        val profiles = """<trt:GetProfilesResponse><trt:Profiles fixed="true" token="Profile_1"><tt:Name>main</tt:Name></trt:Profiles><trt:Profiles token="Profile_2"/></trt:GetProfilesResponse>"""
        assertEquals(listOf("Profile_1", "Profile_2"), Soap.profileTokens(profiles))
    }

    @Test fun presets() {
        val xml = """<tptz:GetPresetsResponse><tptz:Preset token="1"><tt:Name>Bedje</tt:Name><tt:PTZPosition/></tptz:Preset><tptz:Preset token="2"><tt:Name></tt:Name></tptz:Preset><tptz:Preset token="3"/></tptz:GetPresetsResponse>"""
        assertEquals(listOf(PtzPreset("1", "Bedje"), PtzPreset("2", "Preset 2"), PtzPreset("3", "Preset 3")), Soap.presets(xml))
    }

    @Test fun streamUriAndProfileResolution() {
        val uri = "<trt:GetStreamUriResponse><trt:MediaUri><tt:Uri>rtsp://192.168.178.159:8554/Streaming/Channels/102?transportmode=unicast&amp;profile=Profile_2</tt:Uri></trt:MediaUri></trt:GetStreamUriResponse>"
        val u = Soap.streamUri(uri)!!
        assertEquals("rtsp://192.168.178.159:8554/Streaming/Channels/102?transportmode=unicast&profile=Profile_2", u)
        assertEquals("Streaming/Channels/102?transportmode=unicast&profile=Profile_2", nl.tripcam.babymonitor.onvif.StreamDiscovery.pathOf(u))
        assertEquals(8554, nl.tripcam.babymonitor.onvif.StreamDiscovery.portOf(u))
        val profiles = """<trt:GetProfilesResponse>
            <trt:Profiles token="Profile_1" fixed="true"><tt:Name>main</tt:Name><tt:VideoEncoderConfiguration><tt:Resolution><tt:Width>2304</tt:Width><tt:Height>1296</tt:Height></tt:Resolution></tt:VideoEncoderConfiguration></trt:Profiles>
            <trt:Profiles token="Profile_2"><tt:VideoEncoderConfiguration><tt:Resolution><tt:Width>640</tt:Width><tt:Height>360</tt:Height></tt:Resolution></tt:VideoEncoderConfiguration></trt:Profiles>
            </trt:GetProfilesResponse>"""
        val mp = Soap.mediaProfiles(profiles)
        assertEquals(listOf(
            nl.tripcam.babymonitor.onvif.MediaProfile("Profile_1", 2304, 1296),
            nl.tripcam.babymonitor.onvif.MediaProfile("Profile_2", 640, 360)), mp)
        val streams = listOf(
            nl.tripcam.babymonitor.onvif.StreamInfo(mp[1], "rtsp://h:8554/Streaming/Channels/102"),
            nl.tripcam.babymonitor.onvif.StreamInfo(mp[0], "rtsp://h:8554/Streaming/Channels/101"))
        val c = nl.tripcam.babymonitor.onvif.StreamDiscovery.fromOnvif(CameraConfig(mainPath = "x", subPath = "y"), streams)!!
        assertEquals("Streaming/Channels/101", c.mainPath)
        assertEquals("Streaming/Channels/102", c.subPath)
    }

    @Test fun systemTime() {
        val xml = "<tt:UTCDateTime><tt:Time><tt:Hour>2</tt:Hour><tt:Minute>14</tt:Minute><tt:Second>33</tt:Second></tt:Time><tt:Date><tt:Year>2026</tt:Year><tt:Month>12</tt:Month><tt:Day>16</tt:Day></tt:Date></tt:UTCDateTime>"
        assertEquals(1797387273000L, Soap.parseUtcMillis(xml))
    }

    @Test fun continuousMoveClampsAndEscapes() {
        val b = Soap.continuousMove("p<1>", 2f, -0.5f, 0f)
        assertTrue(b.contains("<tptz:ProfileToken>p&lt;1&gt;</tptz:ProfileToken>"))
        assertTrue(b.contains("x=\"1.000\" y=\"-0.500\""))
        assertTrue(!b.contains("Zoom"))
    }
}

class LevelAndTimelineTest {
    @Test fun rmsOfFullScaleSquareIsZeroDb() {
        val s = ShortArray(1000) { if (it % 2 == 0) 32767 else -32767 }
        assertEquals(0f, LevelMath.rmsDb(s), 0.01f)
    }

    @Test fun rmsOfHalfScaleIsMinus6() {
        val s = ShortArray(1000) { if (it % 2 == 0) 16384 else -16384 }
        assertEquals(-6.02f, LevelMath.rmsDb(s), 0.05f)
    }

    @Test fun silenceIsFloor() {
        assertEquals(LevelMath.FLOOR_DB, LevelMath.rmsDb(ShortArray(100)))
        assertEquals(LevelMath.FLOOR_DB, LevelMath.rmsDb(ShortArray(0)))
    }

    @Test fun byteBufferVariantMatches() {
        val s = ShortArray(256) { (it * 97 % 2000 - 1000).toShort() }
        val bb = java.nio.ByteBuffer.allocate(512).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        s.forEach { bb.putShort(it) }; bb.flip()
        assertEquals(LevelMath.rmsDb(s), LevelMath.rmsDb(bb), 0.001f)
        assertEquals(0, bb.position())
    }

    @Test fun timelineKeepsMaxPerSecondAndBuckets() {
        val t = SoundTimeline(capacitySec = 3600)
        val base = 1_000_000_000L
        t.add(base, -50f); t.add(base + 300, -30f); t.add(base + 900, -45f)
        t.add(base + 1000, -60f)
        val w = t.window(base + 1000, 2, 2)
        assertEquals(-30f, w[0], 0f)
        assertEquals(-60f, w[1], 0f)
    }

    @Test fun timelineGapsAreEmptyAndOldDataExpires() {
        val t = SoundTimeline(capacitySec = 10)
        val base = 5_000_000L
        t.add(base, -40f)
        t.add(base + 5_000, -41f)
        val w = t.window(base + 5_000, 6, 6)
        assertEquals(-40f, w[0], 0f)
        assertTrue(w[2].isNaN())
        assertEquals(-41f, w[5], 0f)
        t.add(base + 20_000, -42f)
        val w2 = t.window(base + 20_000, 10, 10)
        assertTrue(w2.take(9).all { it.isNaN() })
    }

    @Test fun peaks() {
        val t = SoundTimeline(capacitySec = 100)
        t.addPeak(1_000_000, -20f)
        t.addPeak(1_050_000, -22f)
        assertEquals(2, t.peaksSince(0).size)
        t.addPeak(1_120_000, -25f) // first peak now older than capacity
        assertEquals(listOf(-22f, -25f), t.peaksSince(0).map { it.db })
    }
}
