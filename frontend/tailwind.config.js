/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        brand: ['"Fraunces"', 'Georgia', 'serif'],
        serif: ['"Newsreader"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        travertine: '#F6F4EE',
        linen: '#FFFFFF',
        stoneborder: '#E5DFD3',
        obsidian: '#161A17',
        emeralddeep: '#0E2E24',
        emeraldmid: '#144536',
      },
    },
  },
  plugins: [],
}
