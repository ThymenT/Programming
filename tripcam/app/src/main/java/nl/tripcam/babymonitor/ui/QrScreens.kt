package nl.tripcam.babymonitor.ui

import android.Manifest
import android.content.pm.PackageManager
import android.util.Size
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import nl.tripcam.babymonitor.config.CameraConfig
import nl.tripcam.babymonitor.config.QrPayload
import nl.tripcam.babymonitor.qr.QrAnalyzer
import nl.tripcam.babymonitor.qr.QrCodes
import java.util.concurrent.Executors

@Composable
fun QrShareScreen(vm: MonitorViewModel) {
    val cfg by vm.config.collectAsState()
    BackHandler { vm.screen = Screen.SETTINGS }
    val bmp = remember(cfg) { cfg?.let { QrCodes.generate(QrPayload.encode(it)) } }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Koppel een tweede telefoon", style = MaterialTheme.typography.headlineSmall)
        Text(
            "Open TripCam op de andere telefoon en kies \"Koppel via QR-code\". Alles gaat offline, direct tussen de telefoons.",
            textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(vertical = 12.dp),
        )
        if (bmp != null) {
            Image(bmp.asImageBitmap(), "QR-code", Modifier.fillMaxWidth().padding(16.dp).clip(RoundedCornerShape(16.dp)).background(Color.White).padding(12.dp))
        }
        Text("Let op: deze code bevat het camerawachtwoord. Laat hem alleen scannen door je partner.",
            color = MaterialTheme.colorScheme.tertiary, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.weight(1f))
        Button(onClick = { vm.screen = Screen.SETTINGS }, modifier = Modifier.fillMaxWidth()) { Text("Klaar") }
    }
}

@Composable
fun QrScanScreen(vm: MonitorViewModel) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    var granted by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted = it }
    var found by remember { mutableStateOf<CameraConfig?>(null) }
    var invalid by remember { mutableStateOf(false) }
    var scanKey by remember { mutableStateOf(0) }
    BackHandler { vm.screen = vm.scanReturn }

    LaunchedEffect(Unit) { if (!granted) launcher.launch(Manifest.permission.CAMERA) }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (granted) {
            val executor = remember { Executors.newSingleThreadExecutor() }
            DisposableEffect(Unit) { onDispose { executor.shutdown() } }
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx -> PreviewView(ctx) },
                update = { view ->
                    val key = scanKey
                    val providerFuture = ProcessCameraProvider.getInstance(context)
                    providerFuture.addListener({
                        val provider = providerFuture.get()
                        val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
                        val analysis = ImageAnalysis.Builder()
                            .setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(
                                ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build())
                            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                            .build()
                        analysis.setAnalyzer(executor, QrAnalyzer { text ->
                            view.post {
                                if (key != scanKey) return@post
                                val c = QrPayload.decode(text)
                                if (c != null) found = c else invalid = true
                            }
                        })
                        provider.unbindAll()
                        runCatching { provider.bindToLifecycle(lifecycle, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis) }
                    }, ContextCompat.getMainExecutor(context))
                },
            )
            DisposableEffect(Unit) {
                onDispose { runCatching { ProcessCameraProvider.getInstance(context).get().unbindAll() } }
            }
            Box(Modifier.align(Alignment.Center).size(240.dp).border(3.dp, Color.White.copy(alpha = 0.8f), RoundedCornerShape(24.dp)))
        } else {
            Column(Modifier.align(Alignment.Center).padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Camera-toegang is nodig om de QR-code te scannen.", color = Color.White, textAlign = TextAlign.Center)
                Spacer(Modifier.height(12.dp))
                Button(onClick = { launcher.launch(Manifest.permission.CAMERA) }) { Text("Toegang geven") }
            }
        }
        Column(Modifier.align(Alignment.TopCenter).safeDrawingPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Scan de QR-code op de andere telefoon", color = Color.White, style = MaterialTheme.typography.titleMedium)
            Text("Instellingen → Tweede telefoon koppelen → Toon QR-code", color = Color.White.copy(alpha = 0.7f),
                style = MaterialTheme.typography.bodySmall)
        }
        TextButton(onClick = { vm.screen = vm.scanReturn }, modifier = Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(24.dp)) {
            Text("Annuleren", color = Color.White)
        }
    }

    found?.let { c ->
        AlertDialog(
            onDismissRequest = { found = null; scanKey++ },
            title = { Text("Camera gevonden") },
            text = { Text("Camera ${c.host} (RTSP ${c.rtspPort}, ONVIF ${c.onvifPort}, gebruiker ${c.username}) toevoegen aan deze telefoon?") },
            confirmButton = { TextButton(onClick = { vm.saveConfig(c) }) { Text("Koppelen") } },
            dismissButton = { TextButton(onClick = { found = null; scanKey++ }) { Text("Annuleren") } },
        )
    }
    if (invalid) {
        AlertDialog(
            onDismissRequest = { invalid = false; scanKey++ },
            title = { Text("Geen TripCam-code") },
            text = { Text("Deze QR-code komt niet van TripCam of is beschadigd.") },
            confirmButton = { TextButton(onClick = { invalid = false; scanKey++ }) { Text("Opnieuw") } },
        )
    }
}
