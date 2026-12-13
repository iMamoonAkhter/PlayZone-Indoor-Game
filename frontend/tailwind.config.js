/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        pitch: { DEFAULT: '#2fdc6b', 50: '#eafff1', 100: '#c9ffdc', 300: '#6ff09a', 400: '#45e47d', 500: '#2fdc6b', 600: '#1fb655', 700: '#178c43', 900: '#0b3d1e' },
        coal: { DEFAULT: '#0d0f0e', 800: '#141716', 700: '#1b1f1d', 600: '#232826', 500: '#2e3431', 400: '#46504b' },
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'Impact', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      keyframes: {
        rise: { '0%': { opacity: 0, transform: 'translateY(16px)' }, '100%': { opacity: 1, transform: 'none' } },
        pulseRing: { '0%': { boxShadow: '0 0 0 0 rgba(47,220,107,.55)' }, '100%': { boxShadow: '0 0 0 18px rgba(47,220,107,0)' } },
        blink: { '0%,80%,100%': { opacity: .2 }, '40%': { opacity: 1 } },
      },
      animation: { rise: 'rise .6s ease-out both', ring: 'pulseRing 1.8s ease-out infinite', blink: 'blink 1.2s infinite' },
    },
  },
  plugins: [],
}
