const _status = {
  success: '#10B981', error: '#EF4444', warning: '#F59E0B', info: '#3B82F6',
  draft: '#71717A', active: '#10B981', stopped: '#F59E0B',
};
const _bar = { fill: '#F59E0B', empty: '#27272A', reserve: '#92400E' };

export const DarkColors = {
  bg: {
    primary: '#050505', secondary: '#0A0A0A', tertiary: '#121212',
    card: '#0F0F0F', overlay: 'rgba(0,0,0,0.75)',
  },
  text: { primary: '#FAFAFA', secondary: '#A1A1AA', tertiary: '#52525B', muted: '#3F3F46' },
  border: { subtle: 'rgba(255,255,255,0.07)', base: 'rgba(255,255,255,0.12)', focused: 'rgba(255,255,255,0.25)' },
  accent: '#34D399',
  status: _status, bar: _bar,
};

export const LightColors = {
  bg: {
    primary: '#F4F4F5', secondary: '#E4E4E7', tertiary: '#FFFFFF',
    card: '#FAFAFA', overlay: 'rgba(0,0,0,0.65)',
  },
  text: { primary: '#18181B', secondary: '#52525B', tertiary: '#A1A1AA', muted: '#D4D4D8' },
  border: { subtle: 'rgba(0,0,0,0.08)', base: 'rgba(0,0,0,0.15)', focused: 'rgba(0,0,0,0.30)' },
  accent: '#059669',
  status: _status, bar: _bar,
};

export const Colors = DarkColors; // dark default — kept for backwards compat
