import type { Config } from 'tailwindcss';
const config: Config = { content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'], theme: { extend: { colors: { ink: '#14251f', paper: '#f3f2eb', moss: '#52745d', citron: '#d4ed74' }, fontFamily: { sans: ['var(--font-inter)', 'Arial', 'sans-serif'], display: ['var(--font-serif)', 'Georgia', 'serif'] } } }, plugins: [] };
export default config;
