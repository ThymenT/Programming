package nl.tripcam.babymonitor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material.icons.filled.ZoomOut
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import nl.tripcam.babymonitor.onvif.PtzPreset

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PtzSheet(vm: MonitorViewModel, onDismiss: () -> Unit) {
    val ptz by vm.ptz.collectAsState()
    var saveDialog by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<PtzPreset?>(null) }

    ModalBottomSheet(onDismissRequest = { vm.ptzStop(); onDismiss() }) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 24.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Camera draaien", style = MaterialTheme.typography.titleLarge)
            Text("Houd een pijl ingedrukt. Knijp op het beeld om digitaal in te zoomen.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(16.dp))

            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    HoldPad(Icons.Filled.KeyboardArrowUp, "Omhoog", { vm.ptzMove(0f, 1f) }, vm::ptzStop)
                    Row {
                        HoldPad(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Links", { vm.ptzMove(-1f, 0f) }, vm::ptzStop)
                        Spacer(Modifier.size(68.dp))
                        HoldPad(Icons.AutoMirrored.Filled.KeyboardArrowRight, "Rechts", { vm.ptzMove(1f, 0f) }, vm::ptzStop)
                    }
                    HoldPad(Icons.Filled.KeyboardArrowDown, "Omlaag", { vm.ptzMove(0f, -1f) }, vm::ptzStop)
                }
                Spacer(Modifier.width(24.dp))
                Column {
                    HoldPad(Icons.Filled.ZoomIn, "Inzoomen", { vm.ptzMove(0f, 0f, 1f) }, vm::ptzStop)
                    Spacer(Modifier.height(12.dp))
                    HoldPad(Icons.Filled.ZoomOut, "Uitzoomen", { vm.ptzMove(0f, 0f, -1f) }, vm::ptzStop)
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Snelheid", style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.width(12.dp))
                Slider(ptz.speed, vm::setPtzSpeed, valueRange = 0.1f..1f, modifier = Modifier.weight(1f))
            }

            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Posities", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                IconButton(onClick = vm::loadPresets) { Icon(Icons.Filled.Refresh, "Vernieuwen") }
                IconButton(onClick = { saveDialog = true }) { Icon(Icons.Filled.Add, "Positie opslaan") }
            }
            if (ptz.presets.isEmpty()) {
                Text(if (ptz.loading) "Laden…" else "Nog geen opgeslagen posities. Tik op + om de huidige positie te bewaren (lang drukken = verwijderen).",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                items(ptz.presets, key = { it.token }) { p ->
                    Text(
                        p.name,
                        style = MaterialTheme.typography.labelLarge,
                        modifier = Modifier
                            .clip(androidx.compose.foundation.shape.RoundedCornerShape(50))
                            .background(MaterialTheme.colorScheme.secondaryContainer)
                            .pointerInput(p) {
                                detectTapGestures(onTap = { vm.gotoPreset(p) }, onLongPress = { deleteTarget = p })
                            }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    )
                }
            }
            ptz.error?.let {
                Spacer(Modifier.height(8.dp))
                Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
            }
            Spacer(Modifier.height(16.dp))
        }
    }

    if (saveDialog) {
        var name by remember { mutableStateOf("Bedje") }
        AlertDialog(
            onDismissRequest = { saveDialog = false },
            title = { Text("Positie opslaan") },
            text = { OutlinedTextField(name, { name = it }, label = { Text("Naam") }, singleLine = true) },
            confirmButton = { TextButton(onClick = { vm.savePreset(name.trim().ifEmpty { "Positie" }); saveDialog = false }) { Text("Opslaan") } },
            dismissButton = { TextButton(onClick = { saveDialog = false }) { Text("Annuleren") } },
        )
    }
    deleteTarget?.let { p ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text("Positie verwijderen?") },
            text = { Text("\"${p.name}\" wordt van de camera verwijderd.") },
            confirmButton = { TextButton(onClick = { vm.removePreset(p); deleteTarget = null }) { Text("Verwijderen") } },
            dismissButton = { TextButton(onClick = { deleteTarget = null }) { Text("Annuleren") } },
        )
    }
}

@Composable
private fun HoldPad(icon: ImageVector, label: String, onDown: () -> Unit, onUp: () -> Unit) {
    var pressed by remember { mutableStateOf(false) }
    Box(
        Modifier
            .padding(4.dp)
            .size(60.dp)
            .clip(CircleShape)
            .background(if (pressed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest)
            .pointerInput(Unit) {
                detectTapGestures(onPress = {
                    pressed = true; onDown()
                    tryAwaitRelease()
                    pressed = false; onUp()
                })
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, label, tint = if (pressed) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(32.dp))
    }
}
