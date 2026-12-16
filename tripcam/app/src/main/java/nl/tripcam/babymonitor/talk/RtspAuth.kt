package nl.tripcam.babymonitor.talk

import java.security.MessageDigest
import java.util.Base64

/** RTSP Basic / Digest (RFC 2617, MD5, optional qop=auth) authorization header builder. */
class RtspAuth(private val user: String, private val pass: String) {
    private var realm: String? = null
    private var nonce: String? = null
    private var qop: String? = null
    private var opaque: String? = null
    private var basic = false
    private var nc = 0

    val hasChallenge get() = basic || nonce != null

    /** Parse a WWW-Authenticate header. Prefers Digest when offered. */
    fun onChallenge(header: String) {
        if (header.trim().startsWith("Basic", ignoreCase = true)) {
            if (nonce == null) basic = true
            return
        }
        basic = false
        realm = param(header, "realm")
        nonce = param(header, "nonce")
        qop = param(header, "qop")?.split(',')?.map { it.trim() }?.firstOrNull { it == "auth" }
        opaque = param(header, "opaque")
        nc = 0
    }

    fun header(method: String, uri: String, cnonce: String = randomHex()): String? {
        if (basic) return "Basic " + Base64.getEncoder().encodeToString("$user:$pass".toByteArray())
        val n = nonce ?: return null
        val r = realm ?: ""
        val ha1 = md5("$user:$r:$pass")
        val ha2 = md5("$method:$uri")
        return if (qop != null) {
            nc++
            val ncs = nc.toString(16).padStart(8, '0')
            val resp = md5("$ha1:$n:$ncs:$cnonce:$qop:$ha2")
            buildString {
                append("Digest username=\"$user\", realm=\"$r\", nonce=\"$n\", uri=\"$uri\", ")
                append("response=\"$resp\", qop=$qop, nc=$ncs, cnonce=\"$cnonce\"")
                opaque?.let { append(", opaque=\"$it\"") }
            }
        } else {
            val resp = md5("$ha1:$n:$ha2")
            buildString {
                append("Digest username=\"$user\", realm=\"$r\", nonce=\"$n\", uri=\"$uri\", response=\"$resp\"")
                opaque?.let { append(", opaque=\"$it\"") }
            }
        }
    }

    companion object {
        fun md5(s: String): String = MessageDigest.getInstance("MD5").digest(s.toByteArray())
            .joinToString("") { "%02x".format(it) }

        fun param(h: String, name: String): String? =
            Regex("\\b$name=(?:\"([^\"]*)\"|([^,\\s]+))", RegexOption.IGNORE_CASE).find(h)?.let {
                it.groupValues[1].ifEmpty { it.groupValues[2] }
            }

        private fun randomHex() = (1..16).joinToString("") { "%x".format((0..15).random()) }
    }
}
