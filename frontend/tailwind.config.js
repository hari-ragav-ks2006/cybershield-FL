/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ed: {
          obsidian: '#0D0D11',
          graphite: '#17171D',
          panelDark: '#202028',
          charcoal: '#1C1C1E',
          alabaster: '#F6F3EC',
          parchment: '#EBE5D9',
          paper: '#FCFBF8',
          rosewash: '#F3E4E6',
          ink: '#2A2927',
          ash: '#6A6761',
          silver: '#CBD0D8',
          silverDim: '#8E94A0',
          lavender: '#B8ACD8',
          hairline: '#D8D1C5',
          darkBorder: '#2D2D37',
          burgundy: '#6B1D2F',
          burgundyDeep: '#4B1120',
          claret: '#912A42',
          orange: '#D96B38',
          amber: '#EA9465',
          brass: '#B89552',
          sage: '#2E6A52',
        },
      },
      fontFamily: {
        display: ['"Syne"', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        editorial: '0 24px 60px -24px rgba(0, 0, 0, 0.45)',
        plate: '0 10px 30px -14px rgba(28, 28, 30, 0.14)',
        glowBurgundy: '0 0 40px -12px rgba(145, 42, 66, 0.45)',
      },
    },
  },
  plugins: [],
}
