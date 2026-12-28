/** @type {import('tailwindcss').Config} */
module.exports = {
  content: {
    files: ["./src/**/*.{js,jsx,ts,tsx}"],
    // 仅在扫描时隔开逻辑非，避免把 !visible 等表达式生成为 WXSS 不支持的转义类名。
    transform: {
      DEFAULT: source => source.replace(/!(?=[a-zA-Z_])/g, ' '),
    },
  },
  theme: {
    extend: {
      colors: {
        primary: '#FF6B6B',
        secondary: '#4ECDC4',
        accent: '#FFE66D',
      },
    },
  },
  plugins: [],
}
