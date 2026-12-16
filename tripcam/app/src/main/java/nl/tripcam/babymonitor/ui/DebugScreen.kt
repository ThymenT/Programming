package nl.tripcam.babymonitor.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DebugScreen(vm: MonitorViewModel) {
    val st by vm.engine.state.collectAsState()
    val s by vm.settings.collectAsState()
    var demoLevel by remember { mutableFloatStateOf(vm.engine.demoBaseDb) }
    BackHandler { vm.screen = Screen.MONITOR }

    Scaffold(topBar = {
        TopAppBar(
            title = { Text("Test- & debugpaneel") },
            navigationIcon = { IconButton(onClick = { vm.screen = Screen.MONITOR }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Terug") } },
        )
    }) { pad ->
        Column(
            Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!st.running) {
                Text("Bewaking staat uit. Ga terug naar het monitorscherm om te starten.", color = MaterialTheme.colorScheme.error)
            }
            Section("Fail-safe alarm") {
                Text("Stopt de binnenkomende heartbeats (beeld + geluid). Na ${s.failSafeTimeoutSec} s moet het alarm afgaan, ook door Niet storen heen.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (st.simulatedOutage) {
                    Button(onClick = { vm.engine.endSimulatedOutage() }, modifier = Modifier.fillMaxWidth()) { Text("Stream herstellen") }
                } else {
                    Button(onClick = { vm.engine.simulateOutage(); vm.screen = Screen.MONITOR }, enabled = st.running, modifier = Modifier.fillMaxWidth()) {
                        Text("Simuleer stream-uitval (60 s)")
                    }
                }
                OutlinedButton(onClick = { vm.engine.testAlarmSound() }, modifier = Modifier.fillMaxWidth()) { Text("Speel alarmgeluid 3 s") }
            }
            Section("Geluidsalarm / VOX") {
                Text("Duwt het geluidsniveau 3 s boven de drempel, zodat VOX (melding, geluid, scherm oplichten) afgaat.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Button(onClick = { vm.engine.testVox(); vm.screen = Screen.MONITOR }, enabled = st.running && s.voxEnabled, modifier = Modifier.fillMaxWidth()) {
                    Text("Test VOX-trigger")
                }
                OutlinedButton(onClick = { vm.engine.clearTimeline() }, modifier = Modifier.fillMaxWidth()) { Text("Geluidstijdlijn wissen") }
            }
            Section("Demo-modus") {
                if (st.demo) {
                    SliderRow("Achtergrondgeluid babykamer", "${demoLevel.toInt()} dB", demoLevel, -80f..-20f) {
                        demoLevel = it; vm.engine.demoBaseDb = it
                    }
                    Button(onClick = { vm.engine.demoCry(); vm.screen = Screen.MONITOR }, modifier = Modifier.fillMaxWidth()) { Text("Laat de baby even huilen (6 s)") }
                    OutlinedButton(onClick = { vm.leaveDemo() }, modifier = Modifier.fillMaxWidth()) { Text("Demo-modus verlaten") }
                } else {
                    Text("Gesimuleerde rustige babykamer om alles zonder camera te testen.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Button(onClick = { vm.startDemo() }, modifier = Modifier.fillMaxWidth()) { Text("Start demo-modus") }
                }
            }
            Section("Terugspreken") {
                val scope = androidx.compose.runtime.rememberCoroutineScope()
                val context = androidx.compose.ui.platform.LocalContext.current
                var busy by remember { androidx.compose.runtime.mutableStateOf(false) }
                var report by remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
                Text("Vraagt de camera via RTSP en ONVIF welk audiokanaal hij lokaal aanbiedt. Deel de uitkomst als terugspreken niet werkt.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Button(onClick = {
                    busy = true; report = null
                    scope.launch { report = vm.diagnoseTalk(); busy = false }
                }, enabled = !busy && !st.demo, modifier = Modifier.fillMaxWidth()) {
                    Text(if (busy) "Bezig… (± 10 s)" else "Terugspreek-diagnose")
                }
                SwitchRow("Experimenteel: praten via de gewone audiotrack",
                    "Zet aan, houd Spreek ingedrukt en luister bij de camera. Hoor je niets, zet het dan weer uit.",
                    s.talkViaStreamAudio) { v -> vm.store.updateSettings { it.copy(talkViaStreamAudio = v) } }
                report?.let { r ->
                    androidx.compose.foundation.text.selection.SelectionContainer {
                        Text(r, style = MaterialTheme.typography.bodySmall.copy(fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace),
                            modifier = Modifier.padding(vertical = 8.dp))
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = {
                            val cm = context.getSystemService(android.content.ClipboardManager::class.java)
                            cm.setPrimaryClip(android.content.ClipData.newPlainText("TripCam diagnose", r))
                        }) { Text("Kopiëren") }
                        OutlinedButton(onClick = {
                            val send = android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
                                .putExtra(android.content.Intent.EXTRA_TEXT, r)
                            context.startActivity(android.content.Intent.createChooser(send, "Diagnose delen"))
                        }) { Text("Delen") }
                    }
                }
            }
            Section("Status") {
                Info("Verbinding", st.link.name)
                Info("Modus", if (st.demo) "Demo" else "Camera")
                Info("Stream", "${st.quality} ${if (st.videoWidth > 0) "${st.videoWidth}×${st.videoHeight}" else ""} • ${"%.1f".format(st.fps)} fps")
                Info("Geluidsniveau", "${st.levelDb.toInt()} dB (drempel ${s.voxThresholdDb.toInt()} dB)")
                Info("VOX actief", if (st.voxActive) "ja" else "nee")
                Info("Herverbindpogingen", st.reconnectAttempt.toString())
                Info("Ongezond sinds", "${st.unhealthySec} s")
                Info("Terugspreekkanaal", when (st.backchannel) { true -> "ondersteund"; false -> "niet aangeboden"; null -> "onbekend" })
                Info("Laatste fout", st.lastError ?: "—")
            }
        }
    }
}

@Composable
private fun Info(k: String, v: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Text(k, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(v, style = MaterialTheme.typography.bodyMedium)
    }
}
