/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obs: {
          void: '#05080F',
          base: '#080E1A',
          panel: '#0D1526',
          elevated: '#131E34',
          border: '#1E2D47',
          ink: '#F1F5F9',
          muted: '#94A3B8',
          dim: '#64748B',
          cyan: '#22D3EE',
          ice: '#38BDF8',
          benign: '#10B981',
          malicious: '#F43F5E',
          warning: '#F59E0B',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        sans: ['"Manrope"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
}
