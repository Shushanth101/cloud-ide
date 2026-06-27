/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        vscode: {
          bg: '#1e1e1e',
          sidebar: '#252526',
          activityBar: '#333333',
          border: '#3c3c3c',
          text: '#cccccc',
          textActive: '#ffffff',
          accent: '#0e639c',
          hover: '#2a2d2e',
          terminal: '#1e1e1e',
        }
      }
    },
  },
  plugins: [],
}
