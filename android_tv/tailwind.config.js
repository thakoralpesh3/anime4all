/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./www/index.html', './www/app.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#f5f3ff',
          100: '#ede9fe',
          200: '#ddd6fe',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
          700: '#6d28d9',
          800: '#5b21b6',
          900: '#4c1d95',
          950: '#0c0a0f',
        },
        zinc: {
          750: '#2d2d35',
          850: '#18181c',
          855: '#141418',
        },
        darkBg: '#030303',
        panelBg: '#0b0b0f',
        borderLine: '#1f1f29',
      },
    },
  },
  plugins: [],
};
