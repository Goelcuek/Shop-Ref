package com.shopref.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** Colours of the 3D view and input fields that Material's scheme has no slot for. */
@Immutable
data class PanelColors(val field: Color, val stage: Color, val sky: Color, val ground: Color)

private val LightPanel = PanelColors(Color.White, Color(0xFFCDD1D4), Color(0xFFB4BABF), Color(0xFF53585C))
private val DarkPanel = PanelColors(Color(0xFF15181A), Color(0xFF2B3035), Color(0xFF8A9197), Color(0xFF24282B))

val LocalPanelColors = staticCompositionLocalOf { LightPanel }

/** One neutral grey family with a single blue, shared with the website. */
private fun scheme(
    dark: Boolean, page: Long, surface: Long, surface2: Long, line: Long, fieldLine: Long, ink: Long, muted: Long,
    accent: Long, onAccent: Long, wash: Long, warn: Long, warnWash: Long, warnInk: Long, bad: Long, badWash: Long, badInk: Long,
) = (if (dark) darkColorScheme() else lightColorScheme()).copy(
    primary = Color(accent), onPrimary = Color(onAccent), primaryContainer = Color(wash), onPrimaryContainer = Color(ink),
    secondary = Color(warn), onSecondary = Color(surface), secondaryContainer = Color(warnWash), onSecondaryContainer = Color(warnInk),
    tertiary = Color(accent), onTertiary = Color(onAccent), tertiaryContainer = Color(wash), onTertiaryContainer = Color(ink),
    error = Color(bad), onError = Color(surface), errorContainer = Color(badWash), onErrorContainer = Color(badInk),
    background = Color(page), onBackground = Color(ink), surface = Color(surface), onSurface = Color(ink),
    surfaceVariant = Color(surface2), onSurfaceVariant = Color(muted), surfaceTint = Color(surface),
    surfaceContainerLowest = Color(surface), surfaceContainerLow = Color(surface), surfaceContainer = Color(surface),
    surfaceContainerHigh = Color(surface), surfaceContainerHighest = Color(surface2), surfaceBright = Color(surface), surfaceDim = Color(page),
    outline = Color(fieldLine), outlineVariant = Color(line),
)

private val LightColors = scheme(
    false, 0xFFE4E6E8, 0xFFF4F5F6, 0xFFDFE2E4, 0xFFC9CED2, 0xFF8B939A, 0xFF1A1E22, 0xFF59626A,
    0xFF0B5C97, 0xFFFFFFFF, 0xFFD9E8F3, 0xFF7A4300, 0xFFF6E3C4, 0xFF3D2200, 0xFFA31A12, 0xFFF7D5D1, 0xFF5C0D07,
)
private val DarkColors = scheme(
    true, 0xFF181B1E, 0xFF212529, 0xFF2C3136, 0xFF373D43, 0xFF636C74, 0xFFECEFF1, 0xFF98A1A8,
    0xFF5AA9E0, 0xFF0C1318, 0xFF1D3A50, 0xFFFFBF5E, 0xFF4A3410, 0xFFFFE2B5, 0xFFFF9083, 0xFF5A1D17, 0xFFFFD8D3,
)

private fun TextStyle.app(weight: FontWeight = FontWeight.Medium) = copy(fontFamily = AppFont, fontWeight = weight)

private val AppTypography = Typography().run {
    Typography(
        displayLarge.app(), displayMedium.app(), displaySmall.app(),
        headlineLarge.app(FontWeight.SemiBold), headlineMedium.app(FontWeight.SemiBold), headlineSmall.app(FontWeight.SemiBold),
        titleLarge.app(FontWeight.SemiBold), titleMedium.app(FontWeight.SemiBold), titleSmall.app(FontWeight.SemiBold),
        bodyLarge.app(), bodyMedium.app(), bodySmall.app(),
        labelLarge.app(FontWeight.SemiBold), labelMedium.app(), labelSmall.app(),
    )
}

private val Square = RoundedCornerShape(3.dp)

@Composable
fun ShopRefTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalPanelColors provides if (darkTheme) DarkPanel else LightPanel) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkColors else LightColors,
            typography = AppTypography,
            shapes = Shapes(Square, Square, Square, Square, Square),
            content = content,
        )
    }
}
