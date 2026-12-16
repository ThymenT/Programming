package nl.tripcam.babymonitor.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import nl.tripcam.babymonitor.config.AppSettings
import nl.tripcam.babymonitor.sound.SoothingSound
import nl.tripcam.babymonitor.sound.SoundOutput
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MoreSheet(vm: MonitorViewModel, onDismiss: () -> Unit) {
    var tab by remember { mutableIntStateOf(0) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.navigationBarsPadding()) {
            PrimaryTabRow(selectedTabIndex = tab) {
                listOf("Tijdlijn", "Witte ruis", "VOX").forEachIndexed { i, t ->
                    Tab(selected = tab == i, onClick = { tab = i }, text = { Text(t) })
                }
            }
            Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp)) {
                when (tab) {
                    0 -> TimelineTab(vm)
                    1 -> SoothingTab(vm)
                    else -> {
                        val st by vm.engine.state.collectAsState()
                        val s by vm.settings.collectAsState()
                        LevelMeter(st.levelDb, s.voxThresholdDb, height = 10.dp, track = MaterialTheme.colorScheme.surfaceContainerHighest)
                        Text("Nu: ${st.levelDb.toInt()} dB  •  drempel ${s.voxThresholdDb.toInt()} dB",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 6.dp, bottom = 12.dp))
                        VoxSettings(s) { t -> vm.store.updateSettings(t) }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimelineTab(vm: MonitorViewModel) {
    var window by remember { mutableIntStateOf(3600) }
    val s by vm.settings.collectAsState()
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        listOf(3600 to "Laatste 60 min", 8 * 3600 to "Laatste 8 uur").forEachIndexed { i, (w, l) ->
            SegmentedButton(window == w, { window = w }, SegmentedButtonDefaults.itemShape(i, 2)) { Text(l) }
        }
    }
    Spacer(Modifier.height(16.dp))
    TimelineChart(vm.engine.timeline, window, s.voxThresholdDb)
    Spacer(Modifier.height(16.dp))
    val now = rememberNow(5000)
    val peaks = remember(now, window) { vm.engine.timeline.peaksSince(now / 1000 - window).reversed() }
    val fmt = remember { SimpleDateFormat("HH:mm:ss", Locale.getDefault()) }
    Text("Geluidsmomenten", style = MaterialTheme.typography.titleMedium)
    if (peaks.isEmpty()) {
        Text("Rustig — geen geluid boven de drempel in deze periode.", style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
    }
    peaks.take(30).forEach { p ->
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            Text(fmt.format(Date(p.epochSec * 1000)), modifier = Modifier.weight(1f))
            Text("${p.db.toInt()} dB", color = MaterialTheme.colorScheme.primary)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
private fun SoothingTab(vm: MonitorViewModel) {
    val snd = vm.engine.soothing
    val st by snd.state.collectAsState()
    val mon by vm.engine.state.collectAsState()
    val cfg by vm.config.collectAsState()

    Text("Geluid", style = MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SoothingSound.entries.forEach { s ->
            FilterChip(st.sound == s, { snd.setSound(s) }, label = { Text(s.label) })
        }
    }
    Spacer(Modifier.height(12.dp))
    Text("Volume", style = MaterialTheme.typography.titleMedium)
    Slider(st.volume, snd::setVolume, valueRange = 0.05f..1f)
    Text("Slaaptimer", style = MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(0, 15, 30, 45, 60, 90).forEach { m ->
            FilterChip(st.timerMin == m, { snd.setTimer(m) }, label = { Text(if (m == 0) "Geen" else "$m min") })
        }
    }
    Spacer(Modifier.height(12.dp))
    Text("Afspelen op", style = MaterialTheme.typography.titleMedium)
    val set by vm.settings.collectAsState()
    val camOk = (mon.backchannel != false || set.talkViaStreamAudio) && !mon.demo && cfg != null
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        SegmentedButton(st.output == SoundOutput.PHONE, { snd.setOutput(SoundOutput.PHONE) }, SegmentedButtonDefaults.itemShape(0, 2)) { Text("Deze telefoon") }
        SegmentedButton(st.output == SoundOutput.CAMERA, { snd.setOutput(SoundOutput.CAMERA) }, SegmentedButtonDefaults.itemShape(1, 2), enabled = camOk) { Text("Camera-speaker") }
    }
    if (!camOk) {
        Text(
            if (mon.demo) "Camera-speaker is niet beschikbaar in de demo-modus."
            else "De camera biedt lokaal geen terugspreekkanaal aan; afspelen kan alleen op deze telefoon.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    Spacer(Modifier.height(20.dp))
    Button(
        onClick = { if (st.playing) snd.stop() else snd.play(cfg, set.talkViaStreamAudio) },
        modifier = Modifier.fillMaxWidth().height(52.dp),
    ) {
        Icon(if (st.playing) Icons.Filled.Stop else Icons.Filled.PlayArrow, null)
        Spacer(Modifier.width(8.dp))
        Text(if (st.playing) "Stoppen" else "Afspelen")
    }
    if (st.playing && st.timerMin > 0) {
        Text("Stopt over %d:%02d (zacht uitfaden)".format(st.remainingSec / 60, st.remainingSec % 60),
            style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp))
    }
    st.error?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 8.dp)) }
}

/** All VOX options as separate toggles; shared by the sheet and the settings screen. */
@Composable
fun VoxSettings(s: AppSettings, update: ((AppSettings) -> AppSettings) -> Unit) {
    SwitchRow("VOX-geluidsdetectie", "Waarschuw als de baby geluid maakt", s.voxEnabled) { v -> update { it.copy(voxEnabled = v) } }
    SliderRow("Drempel", "${s.voxThresholdDb.toInt()} dB", s.voxThresholdDb, -70f..-10f, enabled = s.voxEnabled) { v -> update { it.copy(voxThresholdDb = v) } }
    SliderRow("Negeer korte geluiden (debounce)", "${s.voxDebounceMs} ms", s.voxDebounceMs.toFloat(), 0f..3000f, steps = 29, enabled = s.voxEnabled) { v -> update { it.copy(voxDebounceMs = v.toInt()) } }
    SliderRow("Nalooptijd", "${s.voxHoldSec} s", s.voxHoldSec.toFloat(), 2f..60f, steps = 57, enabled = s.voxEnabled) { v -> update { it.copy(voxHoldSec = v.toInt()) } }
    SwitchRow("Scherm laten oplichten", "Ook vanuit de nachtkastje-modus", s.voxWakeScreen, s.voxEnabled) { v -> update { it.copy(voxWakeScreen = v) } }
    SwitchRow("Zacht meldingsgeluid", null, s.voxSound, s.voxEnabled) { v -> update { it.copy(voxSound = v) } }
    SwitchRow("Trillen", null, s.voxVibrate, s.voxEnabled) { v -> update { it.copy(voxVibrate = v) } }
    SwitchRow("Melding bij vergrendeld scherm", null, s.voxNotifyLocked, s.voxEnabled) { v -> update { it.copy(voxNotifyLocked = v) } }
    SwitchRow("Geluid automatisch aan bij geluid", "Gedempt luisteren; bij geluid hoor je de kamer", s.voxAutoUnmute, s.voxEnabled) { v -> update { it.copy(voxAutoUnmute = v) } }
}

@Composable
fun SwitchRow(title: String, subtitle: String?, checked: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge,
                color = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.4f))
            subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        Switch(checked, onChange, enabled = enabled)
    }
}

@Composable
fun SliderRow(
    title: String, value: String, v: Float, range: ClosedFloatingPointRange<Float>,
    steps: Int = 0, enabled: Boolean = true, onChange: (Float) -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Row {
            Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f),
                color = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.4f))
            Text(value, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
        }
        Slider(v, onChange, valueRange = range, steps = steps, enabled = enabled)
    }
}
