package nl.tripcam.babymonitor.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import nl.tripcam.babymonitor.config.ThemeMode

object Sage {
    val Night = Color(0xFF0E1715)
    val Slate = Color(0xFF162320)
    val SlateHigh = Color(0xFF1F302C)
    val SlateHigher = Color(0xFF293D38)
    val Sage = Color(0xFF7EA89A)
    val SageLight = Color(0xFFA3C9BC)
    val SageDeep = Color(0xFF2B4A41)
    val Mist = Color(0xFFE3ECE8)
    val MistDim = Color(0xFFA9BDB6)
    val Coral = Color(0xFFE8857A)
    val Amber = Color(0xFFE6B566)

    val DayBg = Color(0xFFF2F5F2)
    val DaySurface = Color(0xFFFAFCFA)
    val DayVariant = Color(0xFFE1EAE5)
    val DaySage = Color(0xFF4F7A6C)
    val DaySageContainer = Color(0xFFCFE3DA)
    val DayInk = Color(0xFF1A2A26)
}

private val DarkSage = darkColorScheme(
    primary = Sage.Sage,
    onPrimary = Sage.Night,
    primaryContainer = Sage.SageDeep,
    onPrimaryContainer = Sage.SageLight,
    secondary = Sage.SageLight,
    onSecondary = Sage.Night,
    secondaryContainer = Sage.SlateHigher,
    onSecondaryContainer = Sage.Mist,
    tertiary = Sage.Amber,
    background = Sage.Night,
    onBackground = Sage.Mist,
    surface = Sage.Slate,
    onSurface = Sage.Mist,
    surfaceVariant = Sage.SlateHigh,
    onSurfaceVariant = Sage.MistDim,
    surfaceContainer = Sage.Slate,
    surfaceContainerHigh = Sage.SlateHigh,
    surfaceContainerHighest = Sage.SlateHigher,
    surfaceContainerLow = Color(0xFF121D1A),
    outline = Color(0xFF4A625B),
    outlineVariant = Color(0xFF2E423C),
    error = Sage.Coral,
    onError = Sage.Night,
)

private val LightSage = lightColorScheme(
    primary = Sage.DaySage,
    onPrimary = Color.White,
    primaryContainer = Sage.DaySageContainer,
    onPrimaryContainer = Color(0xFF173A30),
    secondary = Color(0xFF6E9486),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFDCE8E2),
    onSecondaryContainer = Sage.DayInk,
    tertiary = Color(0xFFA7752A),
    background = Sage.DayBg,
    onBackground = Sage.DayInk,
    surface = Sage.DaySurface,
    onSurface = Sage.DayInk,
    surfaceVariant = Sage.DayVariant,
    onSurfaceVariant = Color(0xFF4E605A),
    surfaceContainer = Color(0xFFEDF2EF),
    surfaceContainerHigh = Color(0xFFE6EEEA),
    surfaceContainerHighest = Sage.DayVariant,
    surfaceContainerLow = Color(0xFFF5F8F6),
    outline = Color(0xFF889C95),
    outlineVariant = Color(0xFFC6D4CE),
    error = Color(0xFFB4483D),
)

private val Calm = Typography().let { t ->
    t.copy(
        displayLarge = t.displayLarge.copy(fontWeight = FontWeight.Light),
        displayMedium = t.displayMedium.copy(fontWeight = FontWeight.Light),
        headlineMedium = t.headlineMedium.copy(fontWeight = FontWeight.Normal),
        titleLarge = t.titleLarge.copy(fontWeight = FontWeight.Medium),
        labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.3.sp),
    )
}

@Composable
fun isDark(mode: ThemeMode): Boolean = when (mode) {
    ThemeMode.DARK -> true
    ThemeMode.LIGHT -> false
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
}

@Composable
fun TripCamTheme(mode: ThemeMode, content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isDark(mode)) DarkSage else LightSage,
        typography = Calm,
        content = content,
    )
}
