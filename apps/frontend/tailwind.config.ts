import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#DC2626',
          hover: '#B91C1C',
          light: '#FEE2E2',
        },
        sidebar: {
          bg: '#0a0a0a',
          'bg-dark': '#111111',
          text: '#ffffff',
          'text-muted': '#9ca3af',
          active: '#DC2626',
          hover: '#F97316',
        },
        orange: {
          500: '#F97316',
        },
      },
    },
  },
  plugins: [],
};

export default config;
