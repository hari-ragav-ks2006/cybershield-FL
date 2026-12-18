/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ed: {
          alabaster: '#F6F3EC',
          parchment: '#EDE7DC',
          paper: '#FCFBF8',
          rosewash: '#F3E4E6',
          charcoal: '#1C1C1E',
          ink: '#2E2D2A',
          ash: '#68645E',
          hairline: '#D8D1C5',
          stone: '#C4BBA9',
          burgundy: '#6B1D2F',
          claret: '#8C273D',
          orange: '#D96B38',
          amber: '#E59467',
          brass: '#A68446',
          sage: '#2F5A46',
        },
      },
      fontFamily: {
        display: ['"Syne"', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        editorial: '0 20px 50px -26px rgba(28, 28, 30, 0.16)',
        plate: '0 6px 22px -12px rgba(28, 28, 30, 0.10)',
      },
    },
  },
  plugins: [],
}
