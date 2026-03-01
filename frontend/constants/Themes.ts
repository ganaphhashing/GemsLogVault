export type TextureType = 'mesh' | 'dots' | 'pinstripe' | 'crosshatch' | 'hexagon';

export interface GemTheme {
  id: number;
  name: string;
  gradientStart: string;
  gradientEnd: string;
  accent: string;
  textLight: string;
  texture: TextureType;
}

export const THEMES: GemTheme[] = [
  { id: 0, name: 'Emerald', gradientStart: '#065F46', gradientEnd: '#022C22', accent: '#34D399', textLight: '#ECFDF5', texture: 'mesh' },
  { id: 1, name: 'Sapphire', gradientStart: '#1E40AF', gradientEnd: '#172554', accent: '#60A5FA', textLight: '#EFF6FF', texture: 'dots' },
  { id: 2, name: 'Ruby', gradientStart: '#991B1B', gradientEnd: '#450A0A', accent: '#F87171', textLight: '#FFF1F2', texture: 'pinstripe' },
  { id: 3, name: 'Gold', gradientStart: '#92400E', gradientEnd: '#451A03', accent: '#FBBF24', textLight: '#FFFBEB', texture: 'crosshatch' },
  { id: 4, name: 'Amethyst', gradientStart: '#6B21A8', gradientEnd: '#3B0764', accent: '#C084FC', textLight: '#FAF5FF', texture: 'hexagon' },
  { id: 5, name: 'Topaz', gradientStart: '#0369A1', gradientEnd: '#082F49', accent: '#38BDF8', textLight: '#F0F9FF', texture: 'mesh' },
  { id: 6, name: 'Jade', gradientStart: '#15803D', gradientEnd: '#052E16', accent: '#4ADE80', textLight: '#F0FDF4', texture: 'dots' },
  { id: 7, name: 'Onyx', gradientStart: '#3F3F46', gradientEnd: '#18181B', accent: '#A1A1AA', textLight: '#FAFAFA', texture: 'pinstripe' },
  { id: 8, name: 'Coral', gradientStart: '#C2410C', gradientEnd: '#431407', accent: '#FB923C', textLight: '#FFF7ED', texture: 'crosshatch' },
  { id: 9, name: 'Teal', gradientStart: '#0F766E', gradientEnd: '#134E4A', accent: '#2DD4BF', textLight: '#F0FDFA', texture: 'hexagon' },
  { id: 10, name: 'Rose', gradientStart: '#9F1239', gradientEnd: '#4C0519', accent: '#FB7185', textLight: '#FFF1F2', texture: 'mesh' },
  { id: 11, name: 'Cobalt', gradientStart: '#1D4ED8', gradientEnd: '#1E3A8A', accent: '#93C5FD', textLight: '#EFF6FF', texture: 'dots' },
  { id: 12, name: 'Obsidian', gradientStart: '#292524', gradientEnd: '#0C0A09', accent: '#78716C', textLight: '#FAFAF9', texture: 'pinstripe' },
  { id: 13, name: 'Bronze', gradientStart: '#78350F', gradientEnd: '#1C1917', accent: '#D97706', textLight: '#FFFBEB', texture: 'crosshatch' },
  { id: 14, name: 'Crimson', gradientStart: '#7F1D1D', gradientEnd: '#3B0F0F', accent: '#FCA5A5', textLight: '#FEF2F2', texture: 'hexagon' },
];
