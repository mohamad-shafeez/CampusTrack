/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#f6f7fb',
        surface: '#ffffff',
        navy: {
          950: '#0b1526',
          900: '#111d33',
          850: '#162640',
          800: '#1c2f4f',
          700: '#294264'
        },
        brand: {
          50: '#eef5ff',
          100: '#dbe9ff',
          200: '#bfd7ff',
          300: '#9bc0ff',
          400: '#6ea3ff',
          500: '#2f6fed',
          600: '#245bd0',
          700: '#1d4aab'
        },
        success: {
          50: '#ecfdf3',
          100: '#d1fadf',
          600: '#039855',
          700: '#027a48'
        },
        warning: {
          50: '#fffaeb',
          100: '#fef0c7',
          600: '#dc6803',
          700: '#b54708'
        },
        danger: {
          50: '#fef3f2',
          100: '#fee4e2',
          600: '#d92d20',
          700: '#b42318'
        }
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif'
        ]
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(16 24 40 / 0.04), 0 1px 3px 0 rgb(16 24 40 / 0.06)',
        float: '0 18px 40px -20px rgb(16 24 40 / 0.28)'
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem'
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' }
        }
      },
      animation: {
        'fade-in': 'fade-in 160ms ease-out'
      }
    }
  },
  plugins: []
};
