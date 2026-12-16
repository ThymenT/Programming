package nl.tripcam.babymonitor

import nl.tripcam.babymonitor.onvif.WsSecurity
import nl.tripcam.babymonitor.talk.G711
import nl.tripcam.babymonitor.talk.RtspAuth
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class G711Test {
    private fun ub(x: Int) = G711.linearToUlaw(x).toInt() and 0xFF
    private fun ab(x: Int) = G711.linearToAlaw(x).toInt() and 0xFF

    @Test fun ulawReferencePoints() {
        assertEquals(0xFF, ub(0))
        assertEquals(0x80, ub(32767))
        assertEquals(0x00, ub(-32768))
        assertEquals(0, G711.ulawToLinear(0xFF.toByte()))
        assertEquals(32124, G711.ulawToLinear(0x80.toByte()))
        assertEquals(-32124, G711.ulawToLinear(0x00.toByte()))
    }

    @Test fun alawReferencePoints() {
        assertEquals(0xD5, ab(0))
        assertEquals(0xAA, ab(32767))
        assertEquals(0x2A, ab(-32768))
        assertEquals(8, G711.alawToLinear(0xD5.toByte()))
        assertEquals(32256, G711.alawToLinear(0xAA.toByte()))
        assertEquals(-32256, G711.alawToLinear(0x2A.toByte()))
    }

    @Test fun everyCodeIsAFixedPoint() {
        for (b in 0..255) {
            assertEquals("A-law code $b", b, ab(G711.alawToLinear(b.toByte())))
            if (b != 0x7F) assertEquals("u-law code $b", b, ub(G711.ulawToLinear(b.toByte())))
        }
    }

    @Test fun roundTripErrorIsWithinQuantisationStep() {
        for (x in -32768..32767 step 7) {
            val u = G711.ulawToLinear(G711.linearToUlaw(x))
            val a = G711.alawToLinear(G711.linearToAlaw(x))
            val bound = maxOf(abs(x) / 16, 0) + 140
            assertTrue("u-law $x -> $u", abs(u - x) <= bound)
            assertTrue("A-law $x -> $a", abs(a - x) <= abs(x) / 16 + 70)
        }
    }

    @Test fun monotonic() {
        var prevU = Int.MIN_VALUE; var prevA = Int.MIN_VALUE
        for (x in -32768..32767 step 3) {
            val u = G711.ulawToLinear(G711.linearToUlaw(x)); val a = G711.alawToLinear(G711.linearToAlaw(x))
            assertTrue(u >= prevU); assertTrue(a >= prevA)
            prevU = u; prevA = a
        }
    }
}

class WsSecurityTest {
    @Test fun passwordDigestMatchesReference() {
        // Reference computed independently: base64(sha1(nonce + created + password))
        val nonce = ByteArray(16) { it.toByte() }
        assertEquals("OlYAcwQkUpdMHx9yvhll6fbFWZM=", WsSecurity.digest(nonce, "2026-12-16T02:14:33.000Z", "geheim123"))
    }

    @Test fun utcFormat() {
        assertEquals("1970-01-01T00:00:01.500Z", WsSecurity.utc(1500))
    }

    @Test fun headerContainsTokenParts() {
        val h = WsSecurity.header("admin", "pw&<", 0L, ByteArray(16))
        assertTrue(h.contains("<Username>admin</Username>"))
        assertTrue(h.contains("#PasswordDigest\">"))
        assertTrue(h.contains("<Nonce EncodingType="))
        assertTrue(h.contains(">1970-01-01T00:00:00.000Z</Created>"))
    }
}

class RtspAuthTest {
    @Test fun rfc2617Example() {
        val a = RtspAuth("Mufasa", "Circle Of Life")
        a.onChallenge("Digest realm=\"testrealm@host.com\", qop=\"auth,auth-int\", nonce=\"dcd98b7102dd2f0e8b11d0f600bfb0c093\", opaque=\"5ccc069c403ebaf9f0171e9517f40e41\"")
        val h = a.header("GET", "/dir/index.html", cnonce = "0a4f113b")!!
        assertTrue(h, h.contains("response=\"6629fae49393a05397450978507c4ef1\""))
        assertTrue(h.contains("nc=00000001"))
        assertTrue(h.contains("opaque=\"5ccc069c403ebaf9f0171e9517f40e41\""))
    }

    @Test fun digestWithoutQop() {
        val a = RtspAuth("admin", "secret")
        a.onChallenge("Digest realm=\"IP Camera\", nonce=\"abc123\"")
        val h = a.header("DESCRIBE", "rtsp://cam/102")!!
        val ha1 = RtspAuth.md5("admin:IP Camera:secret")
        val ha2 = RtspAuth.md5("DESCRIBE:rtsp://cam/102")
        assertTrue(h.contains("response=\"${RtspAuth.md5("$ha1:abc123:$ha2")}\""))
        assertTrue(!h.contains("qop"))
    }

    @Test fun basic() {
        val a = RtspAuth("admin", "pw")
        a.onChallenge("Basic realm=\"x\"")
        assertEquals("Basic YWRtaW46cHc=", a.header("OPTIONS", "rtsp://x"))
    }

    @Test fun noChallengeNoHeader() {
        assertEquals(null, RtspAuth("a", "b").header("OPTIONS", "rtsp://x"))
    }
}
