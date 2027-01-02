import { Appearance, useColorScheme } from 'react-native';

/* The web app's colour tokens (app.html :root and [data-theme="dark"]), with mute, ph (hints in text boxes) and the dark
   acc a little stronger, so their text is at least 4.5:1 against what it sits on. */
const light = {
  bg: '#F5F0E6', card: '#FFFDF8', ink: '#1A1A1A', ink2: '#3F3F3F', mute: '#686868', line: '#E7DFCF', field: '#EFE8DA',
  acc: '#3F7D4E', acch: '#336842', acc2: '#E7F0E1', accink: '#2E6139', onAcc: '#FFFFFF',
  ok: '#15803D', okbg: '#DCFCE7', bad: '#B91C1C', badbg: '#FEE2E2', warn: '#A16207', warnbg: '#FEF3C7', info: '#1D4ED8', infobg: '#DBEAFE',
  chip: '#FFFFFF', ph: '#6B6455', newbg: '#F4F8F0', dark: false,
};
const dark: typeof light = {
  bg: '#15130F', card: '#201D18', ink: '#F2EDE4', ink2: '#CFC8BB', mute: '#A39C8E', line: '#34302A', field: '#2A2620',
  acc: '#428252', acch: '#5AA06B', acc2: '#1F3325', accink: '#9FD3AA', onAcc: '#FFFFFF',
  ok: '#4ADE80', okbg: '#14301F', bad: '#F87171', badbg: '#3A1717', warn: '#FBBF24', warnbg: '#3A2E10', info: '#93C5FD', infobg: '#172A45',
  chip: '#26221C', ph: '#968E7F', newbg: '#1C2A1F', dark: true,
};
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
export const R = 20;   // card corner radius, --r on the web

/* Appearance in Profile: follow the phone, or always light or dark. Kept on this phone, like the website's
   overhere_theme, and put back when the app starts (applyThemePref in the root layout). */
export type ThemePref = 'system' | 'light' | 'dark';
const THEME_KEY = 'overhere_theme';
export function themePref(): ThemePref {
  try { const v = localStorage.getItem(THEME_KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
}
export function setThemePref(p: ThemePref) {
  try { localStorage.setItem(THEME_KEY, p); } catch {}
  Appearance.setColorScheme(p === 'system' ? 'unspecified' : p);
}
export const applyThemePref = () => { const p = themePref(); if (p !== 'system') Appearance.setColorScheme(p); };
