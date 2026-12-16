package nl.tripcam.babymonitor.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import nl.tripcam.babymonitor.R
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.config.RtspTransport

/** Editable camera settings. Keeps its own draft until [onDraft] consumers read it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CameraForm(draft: CameraConfig, onDraft: (CameraConfig) -> Unit) {
    var showPw by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(draft.host, { onDraft(draft.copy(host = it.trim())) }, label = { Text("IP-adres camera") },
            singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), modifier = Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(draft.rtspPort.toString(), { v -> v.toIntOrNull()?.let { onDraft(draft.copy(rtspPort = it)) } },
                label = { Text("RTSP-poort") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.weight(1f))
            OutlinedTextField(draft.onvifPort.toString(), { v -> v.toIntOrNull()?.let { onDraft(draft.copy(onvifPort = it)) } },
                label = { Text("ONVIF-poort") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.weight(1f))
        }
        OutlinedTextField(draft.username, { onDraft(draft.copy(username = it)) }, label = { Text("Gebruikersnaam") },
            singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(
            draft.password, { onDraft(draft.copy(password = it)) }, label = { Text("Wachtwoord") }, singleLine = true,
            visualTransformation = if (showPw) VisualTransformation.None else PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            trailingIcon = {
                IconButton(onClick = { showPw = !showPw }) {
                    Icon(if (showPw) Icons.Filled.VisibilityOff else Icons.Filled.Visibility, "Wachtwoord tonen")
                }
            },
            modifier = Modifier.fillMaxWidth(),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(draft.subPath, { onDraft(draft.copy(subPath = it.trim())) }, label = { Text("Substream (SD)") },
                singleLine = true, modifier = Modifier.weight(1f))
            OutlinedTextField(draft.mainPath, { onDraft(draft.copy(mainPath = it.trim())) }, label = { Text("Hoofdstream (HD)") },
                singleLine = true, modifier = Modifier.weight(1f))
        }
        Text("RTSP-transport", style = MaterialTheme.typography.labelLarge)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            RtspTransport.entries.forEachIndexed { i, t ->
                SegmentedButton(draft.transport == t, { onDraft(draft.copy(transport = t)) }, SegmentedButtonDefaults.itemShape(i, 2)) {
                    Text(if (t == RtspTransport.TCP) "TCP (stabiel)" else "UDP (snelst)")
                }
            }
        }
    }
}

@Composable
fun ConnectionTester(vm: MonitorViewModel, draft: CameraConfig, onFixed: (CameraConfig) -> Unit) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var report by remember { mutableStateOf<MonitorViewModel.TestReport?>(null) }
    OutlinedButton(
        onClick = {
            busy = true; report = null
            scope.launch {
                val r = vm.testConnection(draft)
                r.fixed?.let(onFixed)
                report = r; busy = false
            }
        },
        enabled = !busy && draft.isComplete(), modifier = Modifier.fillMaxWidth(),
    ) {
        if (busy) { CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp); Spacer(Modifier.width(8.dp)) }
        Text(if (busy) "Testen…" else "Test verbinding")
    }
    report?.let { r ->
        val ok = r.ok; val text = r.text
        Text(text, color = if (ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
fun SetupScreen(vm: MonitorViewModel) {
    var draft by remember { mutableStateOf(vm.config.value ?: CameraConfig()) }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer(Modifier.height(16.dp))
        Image(painterResource(R.drawable.ic_launcher_foreground), null, Modifier.size(120.dp))
        Text("Welkom bij TripCam", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Een rustige babyfoon die rechtstreeks via jullie wifi met de camera praat — zonder cloud.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp, bottom = 20.dp),
        )
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
            Column(Modifier.padding(16.dp)) {
                Text("Camera", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(bottom = 8.dp))
                CameraForm(draft) { draft = it }
                Spacer(Modifier.height(12.dp))
                ConnectionTester(vm, draft) { draft = it }
            }
        }
        Spacer(Modifier.height(16.dp))
        Button(onClick = { vm.saveConfig(draft) }, enabled = draft.isComplete(), modifier = Modifier.fillMaxWidth().height(52.dp)) {
            Text("Opslaan en starten")
        }
        Text("Het wachtwoord wordt versleuteld op deze telefoon bewaard (Android Keystore).",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp))
        Spacer(Modifier.height(20.dp))
        OutlinedButton(onClick = { vm.scanReturn = Screen.SETUP; vm.screen = Screen.QR_SCAN }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Filled.QrCodeScanner, null); Spacer(Modifier.width(8.dp)); Text("Koppel via QR-code van andere telefoon")
        }
        TextButton(onClick = { vm.startDemo() }) { Text("Eerst proberen in demo-modus") }
    }
}
