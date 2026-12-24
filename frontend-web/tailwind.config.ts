import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#FDFBF7',
          100: '#FAF7F2',
          200: '#F3ECE1',
          300: '#E8DDD0',
        },
        espresso: {
          DEFAULT: '#231914',
          soft: '#5E4E45',
          muted: '#8A796E',
        },
        terracotta: {
          DEFAULT: '#DC531F',
          dark: '#B94114',
          soft: '#FCECE4',
        },
      },
      fontFamily: {
        sans: ['"Inter"', '-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'sans-serif'],
        serif: ['"Plus Jakarta Sans"', '"Inter"', '-apple-system', 'sans-serif'],
        script: ['"Dancing Script"', 'cursive'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.1rem' }],
        sm: ['0.875rem', { lineHeight: '1.35rem' }],
        base: ['0.95rem', { lineHeight: '1.5rem' }],
      },
    },
  },
  plugins: [],
};

export default config;
