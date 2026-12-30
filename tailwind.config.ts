import type { Config } from 'tailwindcss';
import { colors, shadow } from './shared/tokens';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: { extend: { colors: { mc: colors }, boxShadow: shadow } },
  plugins: [],
};
export default config;
