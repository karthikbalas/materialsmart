/** Design tokens shared by the web app (Tailwind) and a future React Native app. */
export const colors = {
  yellow: '#FDA900',
  yellowDark: '#E09400',
  yellowSoft: '#FFF4DC',
  amberText: '#8F5E00',
  steel: '#777777',
  /** Darker steel for small body text, which needs 4.5:1 contrast. */
  muted: '#5F5F5F',
  ink: '#171717',
  mist: '#F4F4F4',
  card: '#FFFFFF',
  line: '#D9D9D9',
  success: '#1B7A43',
  danger: '#B42318',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 40 } as const;
export const shadow = { soft: '0 6px 24px rgba(20,20,20,.07)', lift: '0 14px 32px rgba(20,20,20,.12)' } as const;
export const tokens = { colors, radius, spacing, shadow };
