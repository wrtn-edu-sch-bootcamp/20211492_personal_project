/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./*.tsx", "./*.ts", "./src/**/*.tsx", "./src/**/*.ts"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#667eea",
          dark: "#764ba2",
        },
      },
      animation: {
        "skeleton": "skeleton 1.5s ease-in-out infinite",
        "fade-in": "fadeIn 0.2s ease-out",
        "spin-fast": "spin 0.8s linear infinite",
      },
      keyframes: {
        skeleton: {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "1" },
        },
        fadeIn: {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
}
