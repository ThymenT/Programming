package nl.tripcam.babymonitor.service

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import nl.tripcam.babymonitor.MainActivity
import nl.tripcam.babymonitor.R
import nl.tripcam.babymonitor.TripCamApp
import nl.tripcam.babymonitor.monitor.LinkState

/**
 * Foreground service (type mediaPlayback) that keeps audio, VOX and the connection
 * watchdog alive while the screen is locked. Shows a status notification with Mute/Stop.
 */
class BabyMonitorService : LifecycleService() {

    private val engine get() = (application as TripCamApp).engine

    override fun onCreate() {
        super.onCreate()
        startInForeground(buildStatus(engine.state.value))
        lifecycleScope.launch {
            engine.state
                .map { Triple(it.link, it.effectiveMuted, it.voxActive to it.alarm) }
                .distinctUntilChanged()
                .collect { if (canNotify()) NotificationManagerCompat.from(this@BabyMonitorService).notify(ID_STATUS, buildStatus(engine.state.value)) }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            ACTION_MUTE -> engine.toggleMute()
            ACTION_STOP -> { engine.stop(); stopSelf() }
            ACTION_SILENCE -> engine.silenceAlarm()
            else -> startInForeground(buildStatus(engine.state.value))
        }
        return START_STICKY
    }

    private fun startInForeground(n: Notification) {
        ServiceCompat.startForeground(
            this, ID_STATUS, n,
            if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0
        )
    }

    override fun onDestroy() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    private fun canNotify() = Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun buildStatus(s: MonitorState): Notification {
        val text = when {
            s.alarm -> "⚠ Verbinding met camera verbroken"
            s.voxActive -> "Geluid in de babykamer"
            s.link == LinkState.LIVE -> if (s.demo) "Demo-modus actief" else "Live — bewaking actief"
            s.link == LinkState.RECONNECTING -> "Opnieuw verbinden…"
            s.link == LinkState.STALLED -> "Beeld hapert…"
            else -> "Verbinden met camera…"
        }
        return NotificationCompat.Builder(this, CH_STATUS)
            .setSmallIcon(R.drawable.ic_stat_tripcam)
            .setContentTitle("TripCam babyfoon")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(openApp(this))
            .addAction(0, if (s.effectiveMuted) "Geluid aan" else "Dempen", action(ACTION_MUTE, 1))
            .addAction(0, "Stoppen", action(ACTION_STOP, 2))
            .apply { if (s.alarm) addAction(0, "Alarm stil", action(ACTION_SILENCE, 3)) }
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun action(a: String, code: Int) = PendingIntent.getService(
        this, code, Intent(this, BabyMonitorService::class.java).setAction(a),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    companion object {
        const val CH_STATUS = "status"
        const val CH_VOX = "vox"
        const val CH_ALARM = "alarm"
        private const val ID_STATUS = 1
        private const val ID_VOX = 2
        private const val ID_ALARM = 3
        private const val ACTION_MUTE = "nl.tripcam.MUTE"
        private const val ACTION_STOP = "nl.tripcam.STOP"
        private const val ACTION_SILENCE = "nl.tripcam.SILENCE"

        fun startIntent(c: Context) = Intent(c, BabyMonitorService::class.java)
        fun stopIntent(c: Context) = Intent(c, BabyMonitorService::class.java)

        fun createChannels(c: Context) {
            val nm = c.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CH_STATUS, "Bewaking actief", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Doorlopende melding terwijl TripCam de babykamer bewaakt"
                setShowBadge(false)
            })
            nm.createNotificationChannel(NotificationChannel(CH_VOX, "Geluid gedetecteerd", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Melding wanneer de baby geluid maakt (VOX)"
                setSound(null, null) // TripCam plays its own soft chime
                enableVibration(false)
            })
            nm.createNotificationChannel(NotificationChannel(CH_ALARM, "Verbindingsalarm", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Alarm als de verbinding met de camera wegvalt"
                setSound(null, null) // the alarm tone itself is played on the alarm stream
                enableVibration(false)
                setBypassDnd(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            })
        }

        fun openApp(c: Context): PendingIntent = PendingIntent.getActivity(
            c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        private fun notify(c: Context, id: Int, n: Notification) {
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) return
            NotificationManagerCompat.from(c).notify(id, n)
        }

        fun notifyVox(c: Context, db: Float) = notify(c, ID_VOX,
            NotificationCompat.Builder(c, CH_VOX)
                .setSmallIcon(R.drawable.ic_stat_tripcam)
                .setContentTitle("Geluid in de babykamer")
                .setContentText("Niveau ${db.toInt()} dB — tik om te kijken")
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(openApp(c))
                .setWhen(System.currentTimeMillis())
                .build())

        fun notifyAlarm(c: Context) = notify(c, ID_ALARM,
            NotificationCompat.Builder(c, CH_ALARM)
                .setSmallIcon(R.drawable.ic_stat_tripcam)
                .setContentTitle("Verbinding met camera verbroken!")
                .setContentText("TripCam ontvangt geen beeld of geluid meer. Controleer de babykamer.")
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setContentIntent(openApp(c))
                .addAction(0, "Alarm stil", PendingIntent.getService(c, 3,
                    Intent(c, BabyMonitorService::class.java).setAction(ACTION_SILENCE),
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
                .build())

        fun cancelAlarmNotification(c: Context) = NotificationManagerCompat.from(c).cancel(ID_ALARM)
    }
}
