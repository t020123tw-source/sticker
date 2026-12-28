/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Noto Sans TC"',
          '"PingFang TC"',
          '"Heiti TC"',
          '"Microsoft JhengHei"',
          "system-ui",
          "sans-serif",
        ],
      },
      colors: {
        paper: "#f6f4ef",
        brand: "#9f2d2d",
      },
    },
  },
  plugins: [],
};
