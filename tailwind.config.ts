import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './dashboard/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#05070f',
          900: '#070a17',
          850: '#090d1f',
          800: '#0c1128',
          700: '#121a3a',
        },
        violet: {
          950: '#2e1065',
        },
      },
      fontFamily: {
        display: ['var(--font-sora)', 'Segoe UI', 'sans-serif'],
        body: ['var(--font-inter)', 'Segoe UI', 'sans-serif'],
        mono: ['var(--font-mono)', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
