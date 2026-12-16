package nl.tripcam.babymonitor.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.BugReport
import androidx.compose.material.icons.filled.QrCode
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import nl.tripcam.babymonitor.BuildConfig
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.config.NightFilter
import nl.tripcam.babymonitor.config.StreamQuality
import nl.tripcam.babymonitor.config.ThemeMode

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(vm: MonitorViewModel) {
    val s by vm.settings.collectAsState()
    val cfg by vm.config.collectAsState()
    val demo by vm.demo.collectAsState()
    var draft by remember(cfg) { mutableStateOf(cfg ?: CameraConfig()) }
    val update: ((nl.tripcam.babymonitor.config.AppSettings) -> nl.tripcam.babymonitor.config.AppSettings) -> Unit = { vm.store.updateSettings(it) }
    BackHandler { vm.screen = Screen.MONITOR }

    Scaffold(topBar = {
        TopAppBar(
            title = { Text("Instellingen") },
            navigationIcon = { IconButton(onClick = { vm.screen = Screen.MONITOR }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Terug") } },
        )
    }) { pad ->
        Column(
            Modifier.fillMaxSize().padding(pad).imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Section("Camera") {
                CameraForm(draft) { draft = it }
                Spacer(Modifier.height(8.dp))
                ConnectionTester(vm, draft) { draft = it }
                Button(onClick = { vm.saveConfig(draft) }, enabled = draft.isComplete() && draft != cfg, modifier = Modifier.fillMaxWidth()) {
                    Text("Opslaan en opnieuw verbinden")
                }
            }
            Section("Stream") {
                Text("Standaardkwaliteit", style = MaterialTheme.typography.labelLarge)
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    StreamQuality.entries.forEachIndexed { i, q ->
                        SegmentedButton(s.defaultQuality == q, { update { it.copy(defaultQuality = q) } }, SegmentedButtonDefaults.itemShape(i, 2)) {
                            Text(if (q == StreamQuality.SD) "SD (substream, zuinig)" else "HD (hoofdstream)")
                        }
                    }
                }
                SliderRow("Buffer (latency)", "${s.bufferMs} ms", s.bufferMs.toFloat(), 150f..1000f, steps = 16) { v -> update { it.copy(bufferMs = (v / 50).toInt() * 50) } }
                Text("Lager = sneller beeld, hoger = stabieler op zwakke wifi. Geldt na opnieuw verbinden.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Section("Weergave") {
                Text("Thema", style = MaterialTheme.typography.labelLarge)
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    listOf(ThemeMode.DARK to "Donker", ThemeMode.LIGHT to "Licht", ThemeMode.SYSTEM to "Systeem").forEachIndexed { i, (m, l) ->
                        SegmentedButton(s.themeMode == m, { update { it.copy(themeMode = m) } }, SegmentedButtonDefaults.itemShape(i, 3)) { Text(l) }
                    }
                }
                Spacer(Modifier.height(8.dp))
                Text("Nachtfilter (nachtkastje-modus)", style = MaterialTheme.typography.labelLarge)
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    listOf(NightFilter.NONE to "Geen", NightFilter.RED to "Rood", NightFilter.AMBER to "Amber").forEachIndexed { i, (f, l) ->
                        SegmentedButton(s.nightFilter == f, { update { it.copy(nightFilter = f) } }, SegmentedButtonDefaults.itemShape(i, 3)) { Text(l) }
                    }
                }
                SwitchRow("Bovenbalk automatisch verbergen", null, s.autoHideTopBar) { v -> update { it.copy(autoHideTopBar = v) } }
                SwitchRow("Beeld-in-beeld bij thuisknop", null, s.autoPip) { v -> update { it.copy(autoPip = v) } }
                SwitchRow("Scherm aan houden tijdens bewaken", null, s.keepScreenOn) { v -> update { it.copy(keepScreenOn = v) } }
            }
            Section("Verbindingsalarm (fail-safe)") {
                SwitchRow("Alarm bij wegvallen verbinding", "Als er geen beeld en geluid meer binnenkomt", s.failSafeEnabled) { v -> update { it.copy(failSafeEnabled = v) } }
                SliderRow("Alarm na", "${s.failSafeTimeoutSec} s", s.failSafeTimeoutSec.toFloat(), 5f..60f, steps = 10, enabled = s.failSafeEnabled) { v ->
                    update { it.copy(failSafeTimeoutSec = (v / 5).toInt() * 5) }
                }
                SwitchRow("Door Stil / Niet storen heen", "Gebruikt het wekkerkanaal", s.failSafeThroughDnd, s.failSafeEnabled) { v -> update { it.copy(failSafeThroughDnd = v) } }
                SwitchRow("Trillen", null, s.failSafeVibrate, s.failSafeEnabled) { v -> update { it.copy(failSafeVibrate = v) } }
            }
            Section("Geluidsdetectie (VOX)") { VoxSettings(s, update) }
            Section("Terugspreken") {
                SwitchRow("Echo-demping", "Camerageluid dempen zolang je praat", s.talkEchoDamping) { v -> update { it.copy(talkEchoDamping = v) } }
                SwitchRow("Experimenteel: praten via de gewone audiotrack",
                    "Voor camera's zonder ONVIF-terugspreekkanaal (zoals de Arenti P2Q). Werkt alleen als de firmware dit toevallig ondersteunt.",
                    s.talkViaStreamAudio) { v -> update { it.copy(talkViaStreamAudio = v) } }
            }
            Section("Tweede telefoon koppelen") {
                OutlinedButton(onClick = { vm.screen = Screen.QR_SHARE }, enabled = cfg != null, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.QrCode, null); Spacer(Modifier.width(8.dp)); Text("Toon QR-code")
                }
                OutlinedButton(onClick = { vm.scanReturn = Screen.SETTINGS; vm.screen = Screen.QR_SCAN }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.QrCodeScanner, null); Spacer(Modifier.width(8.dp)); Text("Scan QR-code")
                }
            }
            Section("Testen") {
                OutlinedButton(onClick = { vm.screen = Screen.DEBUG }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.BugReport, null); Spacer(Modifier.width(8.dp)); Text("Test- & debugpaneel")
                }
                if (demo) OutlinedButton(onClick = { vm.leaveDemo() }, modifier = Modifier.fillMaxWidth()) { Text("Demo-modus verlaten") }
                else OutlinedButton(onClick = { vm.startDemo() }, modifier = Modifier.fillMaxWidth()) { Text("Demo-modus starten") }
            }
            Text("TripCam ${BuildConfig.VERSION_NAME} • 100% lokaal, geen cloud",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 16.dp))
        }
    }
}

@Composable
fun Section(title: String, content: @Composable () -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
        Column(Modifier.fillMaxWidth().padding(16.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(bottom = 8.dp))
            content()
        }
    }
}
