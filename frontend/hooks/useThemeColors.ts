import { useColorScheme } from 'react-native';
import { DarkColors, LightColors } from '../constants/Colors';

export type ThemeColors = typeof DarkColors;

export function useThemeColors(): ThemeColors {
  const scheme = useColorScheme();
  return scheme === 'light' ? LightColors : DarkColors;
}
