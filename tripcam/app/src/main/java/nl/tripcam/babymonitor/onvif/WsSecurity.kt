package nl.tripcam.babymonitor.onvif

import java.security.MessageDigest
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Base64
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** WS-Security UsernameToken with PasswordDigest = Base64(SHA1(nonce + created + password)). */
object WsSecurity {
    private val random = SecureRandom()

    fun digest(nonce: ByteArray, created: String, password: String): String {
        val sha = MessageDigest.getInstance("SHA-1")
        sha.update(nonce)
        sha.update(created.toByteArray(Charsets.UTF_8))
        sha.update(password.toByteArray(Charsets.UTF_8))
        return Base64.getEncoder().encodeToString(sha.digest())
    }

    fun utc(epochMs: Long): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        .apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(epochMs))

    fun header(username: String, password: String, epochMs: Long, nonce: ByteArray = newNonce()): String {
        val created = utc(epochMs)
        val pd = digest(nonce, created, password)
        val n64 = Base64.getEncoder().encodeToString(nonce)
        return """<s:Header><Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"><UsernameToken><Username>${Xml.escape(username)}</Username><Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">$pd</Password><Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">$n64</Nonce><Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">$created</Created></UsernameToken></Security></s:Header>"""
    }

    fun newNonce(): ByteArray = ByteArray(16).also { random.nextBytes(it) }
}

object Xml {
    fun unescape(s: String) = s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"")
        .replace("&apos;", "'").replace("&amp;", "&")

    fun escape(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        .replace("\"", "&quot;").replace("'", "&apos;")

    /** Text of every element whose local name is [local] (namespace prefixes ignored). */
    fun texts(xml: String, local: String): List<String> =
        Regex("<(?:[\\w-]+:)?$local(?:\\s[^>]*)?>([^<]*)</(?:[\\w-]+:)?$local>")
            .findAll(xml).map { it.groupValues[1].trim() }.toList()

    fun text(xml: String, local: String): String? = texts(xml, local).firstOrNull()

    /** Value of [attr] on every opening tag with local name [local]. */
    fun attrs(xml: String, local: String, attr: String): List<String> =
        Regex("<(?:[\\w-]+:)?$local\\s[^>]*?\\b$attr=\"([^\"]*)\"")
            .findAll(xml).map { it.groupValues[1] }.toList()

    /** Inner XML of every element with local name [local]. */
    fun blocks(xml: String, local: String): List<String> =
        Regex("<(?:[\\w-]+:)?$local(?:\\s[^>]*)?>(.*?)</(?:[\\w-]+:)?$local>", RegexOption.DOT_MATCHES_ALL)
            .findAll(xml).map { it.groupValues[1] }.toList()
}
