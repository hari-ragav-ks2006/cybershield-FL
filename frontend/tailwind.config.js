/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        swiss: {
          bg: '#F7F7F8',
          surface: '#FFFFFF',
          subtle: '#EFEFF1',
          ink: '#171717',
          muted: '#737373',
          rule: '#E5E5E5',
          accent: '#FF4F00',
          danger: '#E4002B',
          ok: '#15803D',
        },
      },
      fontFamily: {
        sans: ['"Helvetica Neue"', 'Helvetica', 'Inter', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
