import { ThemeKey } from './types';

export interface Theme {
  key: ThemeKey;
  name: string;
  bg: string;
  card: string;
  soft: string; // secondary surface (segmented track, tiles)
  text: string;
  sub: string;
  accent: string;
  accentText: string;
  ink: string; // primary button
  inkText: string;
  border: string;
  danger: string;
  good: string;
  dark: boolean;
}

export const THEMES: Record<ThemeKey, Theme> = {
  oat: { key: 'oat', name: 'Warm Oat & Cream', bg: '#F7F1E8', card: '#FFFBF5', soft: '#EFE6D8', text: '#3F3127', sub: '#8C7A6B', accent: '#D9A46C', accentText: '#FFFFFF', ink: '#3F3127', inkText: '#FFF8EE', border: '#E6D9C6', danger: '#B5543F', good: '#6E9A63', dark: false },
  sage: { key: 'sage', name: 'Sage Botanical', bg: '#EEF3EC', card: '#FAFCF8', soft: '#E0E9DC', text: '#2A3829', sub: '#6B7B68', accent: '#7FA37A', accentText: '#FFFFFF', ink: '#2A3829', inkText: '#F4F8F2', border: '#D3DFCE', danger: '#A9543F', good: '#5E8F57', dark: false },
  lavender: { key: 'lavender', name: 'Soft Lavender', bg: '#F2EFF8', card: '#FCFAFF', soft: '#E6E0F2', text: '#352E4A', sub: '#7D7594', accent: '#9C8CCB', accentText: '#FFFFFF', ink: '#352E4A', inkText: '#F8F6FD', border: '#DDD6EC', danger: '#AE4F5C', good: '#5F8F6E', dark: false },
  sky: { key: 'sky', name: 'Sky Pastel', bg: '#EDF4FA', card: '#FAFDFF', soft: '#DDEAF5', text: '#243546', sub: '#6E8398', accent: '#6FA8D6', accentText: '#FFFFFF', ink: '#243546', inkText: '#F4F9FD', border: '#D0E0EE', danger: '#B0503F', good: '#4E8C6A', dark: false },
  // night: no blue light, very dim, red-amber only
  amber: { key: 'amber', name: 'Midnight Amber', bg: '#0B0602', card: '#170D05', soft: '#221307', text: '#D08236', sub: '#8A5420', accent: '#8A4B12', accentText: '#F0A050', ink: '#C0702A', inkText: '#140A03', border: '#2E1A09', danger: '#C0562A', good: '#B07A2A', dark: true },
};

/** Higher-contrast variant of any palette. */
export function contrasted(t: Theme): Theme {
  return t.dark
    ? { ...t, text: '#F2A24E', sub: '#C27A33', border: '#5A3410' }
    : { ...t, text: '#1A120C', sub: '#4A3D33', border: '#9C8B7A' };
}

export const DAY_KEYS: ThemeKey[] = ['oat', 'sage', 'lavender', 'sky'];
export const AVATAR_COLORS = ['#E8A87C', '#85C7A2', '#A59BD8', '#7DB3E0', '#E58FA6', '#D9C26C'];
export const LABELS = ['Mama', 'Dada', 'Grandma', 'Grandpa', 'Nanny', 'Other'];
