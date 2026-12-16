package nl.tripcam.babymonitor.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Bedtime
import androidx.compose.material.icons.filled.ControlCamera
import androidx.compose.material.icons.filled.FiberManualRecord
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.delay
import nl.tripcam.babymonitor.config.StreamQuality
import nl.tripcam.babymonitor.service.MonitorState
import nl.tripcam.babymonitor.talk.TalkState
import nl.tripcam.babymonitor.ui.theme.Sage

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MonitorScreen(vm: MonitorViewModel, onPip: () -> Unit) {
    val engine = vm.engine
    val st by engine.state.collectAsState()
    val settings by vm.settings.collectAsState()
    val cfg by vm.config.collectAsState()
    val demo by vm.demo.collectAsState()
    val talk by engine.talk.state.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val context = LocalContext.current

    var controlsVisible by remember { mutableStateOf(true) }
    var interaction by remember { mutableIntStateOf(0) }
    var showPtz by remember { mutableStateOf(false) }
    var showMore by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { engine.start() }
    LaunchedEffect(Unit) { engine.messages.collect { snackbar.showSnackbar(it) } }
    LaunchedEffect(talk) {
        if (talk == TalkState.UNSUPPORTED || talk == TalkState.ERROR) {
            snackbar.showSnackbar(engine.talk.lastError ?: "Terugspreken mislukt")
            engine.talk.resetError()
        }
    }
    LaunchedEffect(interaction, settings.autoHideTopBar, showPtz, showMore) {
        controlsVisible = true
        if (settings.autoHideTopBar && !showPtz && !showMore) {
            delay(6000); controlsVisible = false
        }
    }

    if (vm.inPip) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            VideoSurface(engine, demo, zoomEnabled = false)
            LevelMeter(st.levelDb, settings.voxThresholdDb, Modifier.align(Alignment.BottomCenter).padding(6.dp), height = 4.dp, showThreshold = false)
            if (st.alarm) Box(Modifier.fillMaxSize().background(Sage.Coral.copy(alpha = 0.45f)))
        }
        return
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        VideoSurface(engine, demo, onTap = { interaction++ })

        // ---------- top bar
        AnimatedVisibility(controlsVisible, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.align(Alignment.TopCenter)) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.65f), Color.Transparent)))
                    .statusBarsPadding()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ConnectionPill(st, cfg?.subPath ?: "102", cfg?.mainPath ?: "101")
                Spacer(Modifier.width(10.dp))
                ClockText(MaterialTheme.typography.titleMedium, Color.White.copy(alpha = 0.9f))
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onPip) { Icon(Icons.Filled.PictureInPictureAlt, "Beeld-in-beeld", tint = Color.White) }
                IconButton(onClick = { vm.nightstand = true }) { Icon(Icons.Filled.Bedtime, "Nachtkastje-modus", tint = Color.White) }
                IconButton(onClick = { vm.screen = Screen.SETTINGS }) { Icon(Icons.Filled.Settings, "Instellingen", tint = Color.White) }
            }
        }

        // ---------- status banners
        Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (!st.alarm && st.link != nl.tripcam.babymonitor.monitor.LinkState.LIVE && st.running) {
                Column(
                    Modifier.clip(RoundedCornerShape(16.dp)).background(Color.Black.copy(alpha = 0.55f)).padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(linkText(st, cfg?.subPath ?: "102", cfg?.mainPath ?: "101"), color = Color.White, style = MaterialTheme.typography.titleMedium)
                    st.lastError?.let { Text(it, color = Color.White.copy(alpha = 0.7f), style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center) }
                }
            }
        }

        // ---------- bottom: level + controls
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.75f))))
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LevelMeter(st.levelDb, settings.voxThresholdDb, Modifier.weight(1f))
                Spacer(Modifier.width(10.dp))
                Text("${st.levelDb.toInt()} dB", color = Color.White.copy(alpha = 0.8f), fontSize = 12.sp, modifier = Modifier.widthIn(min = 44.dp))
                if (st.voxActive) {
                    StatusDot(Sage.Amber, pulse = true)
                    Spacer(Modifier.width(6.dp))
                }
                QualityPill(st.quality, enabled = !st.demo) { engine.setQuality(if (st.quality == StreamQuality.SD) StreamQuality.HD else StreamQuality.SD) }
            }
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                BigButton(
                    if (st.effectiveMuted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                    if (st.userMuted) "Gedempt" else "Geluid",
                    active = !st.effectiveMuted,
                ) { engine.toggleMute(); interaction++ }
                TalkButton(vm, talk)
                BigButton(Icons.Filled.ControlCamera, "PTZ") { showPtz = true; vm.loadPresets() }
                CaptureButton(st, onPhoto = { engine.snapshot() }, onClip = { engine.toggleRecording() })
                BigButton(Icons.Filled.Tune, "Meer") { showMore = true }
            }
        }

        if (st.alarm) AlarmOverlay(st, onSilence = { engine.silenceAlarm() }, onRetry = { engine.restart() })

        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = 150.dp))

        if (vm.nightstand) NightstandOverlay(vm)
    }

    if (showPtz) PtzSheet(vm, onDismiss = { showPtz = false })
    if (showMore) MoreSheet(vm, onDismiss = { showMore = false })

    // Ask for notification permission once (Android 13+), needed for VOX/alarm notifications.
    val notifLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    LaunchedEffect(Unit) {
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}

@Composable
private fun QualityPill(q: StreamQuality, enabled: Boolean, onClick: () -> Unit) {
    Text(
        if (q == StreamQuality.HD) "HD" else "SD",
        color = if (q == StreamQuality.HD) Sage.Night else Color.White,
        fontWeight = FontWeight.Bold,
        fontSize = 12.sp,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (q == StreamQuality.HD) Sage.SageLight else Color.White.copy(alpha = 0.18f))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 5.dp),
    )
}

@Composable
fun BigButton(icon: ImageVector, label: String, active: Boolean = false, tint: Color? = null, onClick: () -> Unit) {
    Column(
        Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick).padding(horizontal = 6.dp, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(54.dp).clip(CircleShape)
                .background(if (active) Sage.Sage.copy(alpha = 0.9f) else Color.White.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) { Icon(icon, label, tint = tint ?: if (active) Sage.Night else Color.White, modifier = Modifier.size(26.dp)) }
        Spacer(Modifier.height(4.dp))
        Text(label, color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp)
    }
}

@Composable
private fun TalkButton(vm: MonitorViewModel, talk: TalkState) {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    val active = talk == TalkState.TALKING
    val connecting = talk == TalkState.CONNECTING
    Column(
        Modifier
            .clip(RoundedCornerShape(18.dp))
            .pointerInput(Unit) {
                detectTapGestures(onPress = {
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        launcher.launch(Manifest.permission.RECORD_AUDIO)
                        return@detectTapGestures
                    }
                    vm.engine.startTalk()
                    tryAwaitRelease()
                    vm.engine.stopTalk()
                })
            }
            .padding(horizontal = 6.dp, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(54.dp).clip(CircleShape).background(
                when {
                    active -> Sage.Coral
                    connecting -> Sage.Amber
                    else -> Color.White.copy(alpha = 0.14f)
                }
            ),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Filled.Mic, "Spreek", tint = if (active || connecting) Sage.Night else Color.White, modifier = Modifier.size(26.dp)) }
        Spacer(Modifier.height(4.dp))
        Text(if (active) "Praat…" else if (connecting) "Verbinden" else "Spreek", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp)
    }
}

@Composable
private fun CaptureButton(st: MonitorState, onPhoto: () -> Unit, onClip: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Box {
        if (st.recording) {
            BigButton(Icons.Filled.FiberManualRecord, "%d:%02d".format(st.recordingSec / 60, st.recordingSec % 60), active = true, tint = Sage.Coral) { onClip() }
        } else {
            BigButton(Icons.Filled.PhotoCamera, "Foto/Clip") { menu = true }
        }
        DropdownMenu(menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(text = { Text("Foto maken") }, leadingIcon = { Icon(Icons.Filled.PhotoCamera, null) },
                onClick = { menu = false; onPhoto() })
            DropdownMenuItem(text = { Text("Clip opnemen") }, leadingIcon = { Icon(Icons.Filled.Videocam, null) },
                onClick = { menu = false; onClip() })
        }
    }
}

@Composable
private fun AlarmOverlay(st: MonitorState, onSilence: () -> Unit, onRetry: () -> Unit) {
    Box(
        Modifier.fillMaxSize().background(Color(0xE61A0D0B)).pointerInput(Unit) { detectTapGestures { } },
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(32.dp)) {
            StatusDot(Sage.Coral, pulse = true, size = 28.dp)
            Spacer(Modifier.height(20.dp))
            Icon(Icons.Filled.WifiOff, null, tint = Sage.Coral, modifier = Modifier.size(48.dp))
            Spacer(Modifier.height(12.dp))
            Text("Verbinding met camera verbroken", color = Color.White, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
            Spacer(Modifier.height(8.dp))
            Text(
                "Al ${st.unhealthySec} seconden geen beeld of geluid. Controleer de babykamer.",
                color = Color.White.copy(alpha = 0.8f), textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(28.dp))
            Button(onClick = onSilence, colors = ButtonDefaults.buttonColors(containerColor = Sage.Coral, contentColor = Sage.Night),
                modifier = Modifier.fillMaxWidth().height(56.dp)) { Text("Alarm stil", fontSize = 18.sp) }
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onRetry, modifier = Modifier.fillMaxWidth()) { Text("Opnieuw verbinden", color = Color.White) }
        }
    }
}
