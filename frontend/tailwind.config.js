/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cs: {
          ivory: '#F4F1E9',
          stone: '#E8E4DA',
          paper: '#FAF8F3',
          charcoal: '#202522',
          graphite: '#70766F',
          border: '#D7D3C9',
          lime: '#C5ED70',
          forest: '#294B3A',
          persimmon: '#E98262',
          lavender: '#B8ACD8',
          brass: '#C9A962',
        },
      },
      fontFamily: {
        display: ['"Syne"', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        editorial: '0 18px 45px -24px rgba(32, 37, 34, 0.14)',
        soft: '0 6px 20px -12px rgba(32, 37, 34, 0.10)',
      },
    },
  },
  plugins: [],
}
