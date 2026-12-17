import type { Config } from 'tailwindcss';

const primary = '#CE181B';
const primaryHover = '#AB1417';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  safelist: [
    'text-yellow-400',
    'text-yellow-500',
    'text-red-500',
    'text-green-500',
  ],
  theme: {
    extend: {
      colors: {
        action: { DEFAULT: 'var(--action-bg)', hover: 'var(--action-hover)' },
        primary: {
          DEFAULT: primary,
          ink: 'var(--primary-ink)',
          hover: primaryHover,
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
