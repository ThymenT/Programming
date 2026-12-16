package nl.tripcam.babymonitor.config

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Camera configuration (incl. password) encrypted with an AES-256-GCM key that never
 * leaves the Android Keystore. Settings are plain preferences (nothing secret in them).
 */
class SecureConfigStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("tripcam_secure", Context.MODE_PRIVATE)
    private val settingsPrefs: SharedPreferences =
        context.getSharedPreferences("tripcam_settings", Context.MODE_PRIVATE)

    private val _config = MutableStateFlow(loadConfig())
    val config: StateFlow<CameraConfig?> = _config.asStateFlow()

    private val _settings = MutableStateFlow(loadSettings())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private val _demoMode = MutableStateFlow(settingsPrefs.getBoolean("demo", false))
    val demoMode: StateFlow<Boolean> = _demoMode.asStateFlow()

    fun saveConfig(c: CameraConfig) {
        prefs.edit().putString(KEY_CONFIG, encrypt(QrPayload.encode(c))).apply()
        _config.value = c
    }

    fun clearConfig() {
        prefs.edit().remove(KEY_CONFIG).apply()
        _config.value = null
    }

    fun setDemoMode(on: Boolean) {
        settingsPrefs.edit().putBoolean("demo", on).apply()
        _demoMode.value = on
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val s = transform(_settings.value)
        _settings.value = s
        saveSettings(s)
    }

    private fun loadConfig(): CameraConfig? {
        val blob = prefs.getString(KEY_CONFIG, null) ?: return null
        return runCatching { QrPayload.decode(decrypt(blob)) }.getOrNull()
    }

    // ---- Keystore AES-GCM ----

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun encrypt(plain: String): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key())
        val ct = c.doFinal(plain.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(c.iv, Base64.NO_WRAP) + "." + Base64.encodeToString(ct, Base64.NO_WRAP)
    }

    private fun decrypt(blob: String): String {
        val (iv, ct) = blob.split('.').let { Base64.decode(it[0], Base64.NO_WRAP) to Base64.decode(it[1], Base64.NO_WRAP) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        return String(c.doFinal(ct), Charsets.UTF_8)
    }

    // ---- Settings ----

    private fun loadSettings(): AppSettings {
        val p = settingsPrefs
        val d = AppSettings()
        fun <E : Enum<E>> en(key: String, def: E, values: Array<E>): E =
            p.getString(key, null)?.let { n -> values.firstOrNull { it.name == n } } ?: def
        return AppSettings(
            themeMode = en("themeMode", d.themeMode, ThemeMode.entries.toTypedArray()),
            nightFilter = en("nightFilter", d.nightFilter, NightFilter.entries.toTypedArray()),
            autoHideTopBar = p.getBoolean("autoHideTopBar", d.autoHideTopBar),
            autoPip = p.getBoolean("autoPip", d.autoPip),
            keepScreenOn = p.getBoolean("keepScreenOn", d.keepScreenOn),
            defaultQuality = en("defaultQuality", d.defaultQuality, StreamQuality.entries.toTypedArray()),
            bufferMs = p.getInt("bufferMs", d.bufferMs),
            failSafeEnabled = p.getBoolean("failSafeEnabled", d.failSafeEnabled),
            failSafeTimeoutSec = p.getInt("failSafeTimeoutSec", d.failSafeTimeoutSec),
            failSafeThroughDnd = p.getBoolean("failSafeThroughDnd", d.failSafeThroughDnd),
            failSafeVibrate = p.getBoolean("failSafeVibrate", d.failSafeVibrate),
            voxEnabled = p.getBoolean("voxEnabled", d.voxEnabled),
            voxThresholdDb = p.getFloat("voxThresholdDb", d.voxThresholdDb),
            voxDebounceMs = p.getInt("voxDebounceMs", d.voxDebounceMs),
            voxHoldSec = p.getInt("voxHoldSec", d.voxHoldSec),
            voxWakeScreen = p.getBoolean("voxWakeScreen", d.voxWakeScreen),
            voxSound = p.getBoolean("voxSound", d.voxSound),
            voxVibrate = p.getBoolean("voxVibrate", d.voxVibrate),
            voxNotifyLocked = p.getBoolean("voxNotifyLocked", d.voxNotifyLocked),
            voxAutoUnmute = p.getBoolean("voxAutoUnmute", d.voxAutoUnmute),
            talkEchoDamping = p.getBoolean("talkEchoDamping", d.talkEchoDamping),
            talkViaStreamAudio = p.getBoolean("talkViaStreamAudio", d.talkViaStreamAudio),
        )
    }

    private fun saveSettings(s: AppSettings) {
        settingsPrefs.edit()
            .putString("themeMode", s.themeMode.name)
            .putString("nightFilter", s.nightFilter.name)
            .putBoolean("autoHideTopBar", s.autoHideTopBar)
            .putBoolean("autoPip", s.autoPip)
            .putBoolean("keepScreenOn", s.keepScreenOn)
            .putString("defaultQuality", s.defaultQuality.name)
            .putInt("bufferMs", s.bufferMs)
            .putBoolean("failSafeEnabled", s.failSafeEnabled)
            .putInt("failSafeTimeoutSec", s.failSafeTimeoutSec)
            .putBoolean("failSafeThroughDnd", s.failSafeThroughDnd)
            .putBoolean("failSafeVibrate", s.failSafeVibrate)
            .putBoolean("voxEnabled", s.voxEnabled)
            .putFloat("voxThresholdDb", s.voxThresholdDb)
            .putInt("voxDebounceMs", s.voxDebounceMs)
            .putInt("voxHoldSec", s.voxHoldSec)
            .putBoolean("voxWakeScreen", s.voxWakeScreen)
            .putBoolean("voxSound", s.voxSound)
            .putBoolean("voxVibrate", s.voxVibrate)
            .putBoolean("voxNotifyLocked", s.voxNotifyLocked)
            .putBoolean("voxAutoUnmute", s.voxAutoUnmute)
            .putBoolean("talkEchoDamping", s.talkEchoDamping)
            .putBoolean("talkViaStreamAudio", s.talkViaStreamAudio)
            .apply()
    }

    companion object {
        private const val ALIAS = "tripcam_config_key"
        private const val KEY_CONFIG = "config_v1"
    }
}
