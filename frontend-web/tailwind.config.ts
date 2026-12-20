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
        sans: ['"Be Vietnam Pro"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        serif: ['"Be Vietnam Pro"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        script: ['"Dancing Script"', 'cursive'],
      },
      fontSize: {
        xs: ['0.84rem', { lineHeight: '1.25rem' }],
        sm: ['0.95rem', { lineHeight: '1.4rem' }],
        base: ['1.05rem', { lineHeight: '1.6rem' }],
      },
    },
  },
  plugins: [],
};

export default config;
