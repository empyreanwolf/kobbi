import { ThemeKey } from './types';

export interface Theme {
  name: string;
  bg: string;
  card: string;
  text: string;
  sub: string;
  accent: string;
  accentText: string;
  border: string;
  dark: boolean;
}

export const THEMES: Record<ThemeKey, Theme> = {
  oat: { name: 'Warm Oat & Cream', bg: '#F7F1E8', card: '#FFFBF5', text: '#4A3B2F', sub: '#8C7A6B', accent: '#D9A46C', accentText: '#FFFFFF', border: '#EADFCF', dark: false },
  sage: { name: 'Sage Botanical', bg: '#EEF3EC', card: '#FAFCF8', text: '#2F3D2E', sub: '#71806E', accent: '#7FA37A', accentText: '#FFFFFF', border: '#D6E2D2', dark: false },
  lavender: { name: 'Soft Lavender', bg: '#F2EFF8', card: '#FCFAFF', text: '#3B3450', sub: '#807896', accent: '#9C8CCB', accentText: '#FFFFFF', border: '#E0DAEE', dark: false },
  sky: { name: 'Sky Pastel', bg: '#EDF4FA', card: '#FAFDFF', text: '#2A3A4A', sub: '#71879B', accent: '#6FA8D6', accentText: '#FFFFFF', border: '#D4E3F0', dark: false },
  // 3 AM mode: no blue light, very dim, red-amber only
  amber: { name: '3 AM Midnight Amber', bg: '#0B0602', card: '#170D05', text: '#C8782A', sub: '#7A4818', accent: '#8A4B12', accentText: '#F0A050', border: '#2A1808', dark: true },
};

export const AVATAR_COLORS = ['#E8A87C', '#85C7A2', '#A59BD8', '#7DB3E0', '#E58FA6', '#D9C26C'];
export const LABELS = ['Mama', 'Dada', 'Papa', 'Grandma', 'Grandpa', 'Nanny'];
