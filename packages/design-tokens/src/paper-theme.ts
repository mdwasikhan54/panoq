// react-native-paper (Material 3) theme for the Android app, built
// from the same tokens as the extension. This file imports nothing
// from react-native-paper — it is a plain object in Paper's MD3 shape,
// so the app plugs it into <PaperProvider theme={paperTheme}> once the
// dependency lands (Stage H). Keeping it dependency-free here means
// the tokens package stays testable with zero native modules.
import { COLORS, RADII } from './tokens';

export const paperTheme = {
  dark: true,
  roundness: RADII.md,
  colors: {
    primary: COLORS.primary,
    onPrimary: COLORS.onPrimary,
    primaryContainer: COLORS.primaryContainer,
    onPrimaryContainer: COLORS.onPrimaryContainer,
    background: COLORS.background,
    surface: COLORS.surface,
    surfaceVariant: COLORS.surfaceContainer,
    onSurface: COLORS.onSurface,
    onSurfaceVariant: COLORS.onSurfaceMuted,
    outline: COLORS.outline,
    outlineVariant: COLORS.outlineVariant,
    error: COLORS.error,
  },
  fonts: {
    displayLarge: { fontFamily: 'DotGothic16', fontWeight: '700' },
    titleLarge: { fontFamily: 'DotGothic16', fontWeight: '700' },
    bodyLarge: { fontFamily: 'Inter', fontWeight: '400' },
    labelLarge: { fontFamily: 'Inter', fontWeight: '600' },
  },
} as const;
