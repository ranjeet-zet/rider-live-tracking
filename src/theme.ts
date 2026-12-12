import { useColorScheme } from 'react-native';

export interface Palette {
  dark: boolean;
  bg: string;
  surface: string;
  card: string;
  text: string;
  muted: string;
  faint: string;
  line: string;
  /** Brand accent: route, pin, active states. */
  accent: string;
  accentTint: string;
  success: string;
  successTint: string;
  /** Primary button ("ink") and the text on it. */
  ink: string;
  onInk: string;
  amber: string;
  amberTint: string;
  warn: string;
  bad: string;
  mapBg: string;
  handle: string;
  starOff: string;
  /** "r,g,b" of the status-bar scrim. */
  scrimRgb: string;
  /** Pastel gradients for the order card. */
  gradActive: [string, string];
  gradDone: [string, string];
  /** Wash laid over the OSM tiles: mutes them to the calm grey map of the design (or darkens them). */
  mapWash: string;
  shadow: string;
}

export const lightPalette: Palette = {
  dark: false,
  bg: '#FFFFFF',
  surface: '#F4F5F7',
  card: '#FFFFFF',
  text: '#16181D',
  muted: '#6B7280',
  faint: '#A3A8B0',
  line: '#E8EAEE',
  accent: '#F04E78',
  accentTint: '#FDE7EE',
  success: '#16A34A',
  successTint: '#E3F7EA',
  ink: '#111216',
  onInk: '#FFFFFF',
  amber: '#B45309',
  amberTint: '#FFF4E0',
  warn: '#E37400',
  bad: '#D93025',
  mapBg: '#EEF0F2',
  handle: '#D5D8DC',
  starOff: '#D3D7DC',
  scrimRgb: '255,255,255',
  gradActive: ['#FFE0EA', '#FFE3CC'],
  gradDone: ['#D8F5E2', '#EAF6CF'],
  mapWash: 'rgba(246,247,249,0.5)',
  shadow: '#000000',
};

export const darkPalette: Palette = {
  dark: true,
  bg: '#0F1114',
  surface: '#1A1D22',
  card: '#16181C',
  text: '#ECEEF1',
  muted: '#A0A6AE',
  faint: '#6B7178',
  line: '#2A2E35',
  accent: '#FF5C88',
  accentTint: '#3A1D27',
  success: '#34C26A',
  successTint: '#16301F',
  ink: '#F2F3F5',
  onInk: '#111216',
  amber: '#F2B25C',
  amberTint: '#33270F',
  warn: '#F29D38',
  bad: '#FF6B5E',
  mapBg: '#1B1D21',
  handle: '#3A3F46',
  starOff: '#3A3F46',
  scrimRgb: '15,17,20',
  gradActive: ['#3B1D2A', '#3A2A1C'],
  gradDone: ['#173322', '#27331A'],
  mapWash: 'rgba(14,16,19,0.7)',
  shadow: '#000000',
};

/** Follows the system light/dark setting. */
export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? darkPalette : lightPalette;
}
