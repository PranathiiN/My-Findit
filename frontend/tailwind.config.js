/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: "#1769D2", 50: "#EEF5FD", 100: "#D7E8FB", 200: "#AFD0F6", 500: "#1769D2", 600: "#1259B5", 700: "#0E4891" },
        navy: { DEFAULT: "#102A43", 800: "#163452", 700: "#243B53", 600: "#334E68" },
        canvas: "#F4F7FB",
        ink: { DEFAULT: "#102A43", muted: "#52667A", soft: "#829AB1" },
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "sans-serif"] },
      boxShadow: { card: "0 1px 2px rgba(16,42,67,.06), 0 4px 16px rgba(16,42,67,.06)", pop: "0 20px 50px rgba(16,42,67,.18)" },
      borderRadius: { xl: "0.875rem", "2xl": "1.125rem" },
    },
  },
  plugins: [],
};
