/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Lato', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['"Open Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        ed: {
          base: 'rgb(var(--ed-base) / <alpha-value>)',
          topbar: 'rgb(var(--ed-topbar) / <alpha-value>)',
          surface: 'rgb(var(--ed-surface) / <alpha-value>)',
          elevated: 'rgb(var(--ed-elevated) / <alpha-value>)',
          border: 'rgb(var(--ed-border) / <alpha-value>)',
          blue: 'rgb(var(--ed-blue) / <alpha-value>)',
          blueDark: 'rgb(var(--ed-blue-dark) / <alpha-value>)',
          cyan: 'rgb(var(--ed-cyan) / <alpha-value>)',
          accent: 'rgb(var(--ed-accent) / <alpha-value>)',
          accentDark: 'rgb(var(--ed-accent-dark) / <alpha-value>)',
          danger: 'rgb(var(--ed-danger) / <alpha-value>)',
          success: 'rgb(var(--ed-success) / <alpha-value>)',
          text: 'rgb(var(--ed-text) / <alpha-value>)',
          muted: 'rgb(var(--ed-muted) / <alpha-value>)',
          subtle: 'rgb(var(--ed-subtle) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
};
