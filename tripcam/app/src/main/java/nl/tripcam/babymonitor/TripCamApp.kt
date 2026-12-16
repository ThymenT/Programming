package nl.tripcam.babymonitor

import android.app.Application
import nl.tripcam.babymonitor.config.SecureConfigStore
import nl.tripcam.babymonitor.service.BabyMonitorService
import nl.tripcam.babymonitor.service.MonitorEngine

class TripCamApp : Application() {
    lateinit var store: SecureConfigStore
        private set
    lateinit var engine: MonitorEngine
        private set

    override fun onCreate() {
        super.onCreate()
        store = SecureConfigStore(this)
        engine = MonitorEngine(this, store)
        BabyMonitorService.createChannels(this)
    }
}
