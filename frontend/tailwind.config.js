/** @type {import('tailwindcss').Config} */
// Sistema visual de Nexo, adaptado del de Polaris (polaris-design: tailwind.config.js y src/main.css).
// Se toman sus REGLAS, no su identidad: Nexo conserva su verde azulado.
//
// - `slate` se redefine en vez de reemplazar ~600 clases a mano: es la escala de neutros de toda la
//   app, y ahora lleva un tinte del verde de marca (como Polaris tiñe sus grises de morado), así
//   la interfaz se lee como un producto y no como un panel genérico. Los grises de texto están
//   medidos: 400 da 5,35:1 sobre blanco y 4,63:1 sobre slate-100 (el 400 anterior daba 2,56:1).
// - Radios por ROL (Polaris, medido sobre Kyrios): un control se redondea menos que la superficie
//   que lo contiene. Un mismo radio en todo se lee plano.
// - Cuatro niveles de elevación y no más. La única sombra con color va bajo el botón principal.
// - Tiempos con nombre: `lift` (140 ms) contra la sombra de 200 ms a propósito.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        slate: {
          50: "#F4F8F7",
          100: "#E9F0EF",
          200: "#D9E4E2",
          300: "#BDCDCB",
          400: "#5A6E75",
          500: "#4E636B",
          600: "#3E525B",
          700: "#2F434C",
          800: "#21343D",
          900: "#172B3A",
          950: "#0D1D27",
        },
        nexo: {
          navy: "#142d3a",
          teal: "#0f766e",
          ink: "#172b3a",
          mist: "#f4f8f7",
        },
      },
      borderRadius: {
        control: "7px",
        tile: "10px",
        card: "14px",
        surface: "20px",
      },
      boxShadow: {
        hairline: "0 1px 2px 0 rgb(13 29 39 / 0.06)",
        raised: "0 6px 22px 0 rgb(13 29 39 / 0.09)",
        overlay: "0 18px 50px 0 rgb(13 29 39 / 0.14)",
        brand: "0 8px 22px 0 rgb(15 118 110 / 0.26)",
        // Nombres anteriores, apuntando a los niveles nuevos para no romper usos existentes.
        xs: "0 1px 2px 0 rgb(13 29 39 / 0.06)",
        soft: "0 1px 2px 0 rgb(13 29 39 / 0.06)",
        panel: "0 1px 2px 0 rgb(13 29 39 / 0.06)",
        lift: "0 6px 22px 0 rgb(13 29 39 / 0.09)",
      },
      transitionDuration: {
        "very-short": "100ms",
        lift: "140ms",
        short: "200ms",
        medium: "300ms",
      },
      transitionTimingFunction: {
        "out-quint": "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      fontFamily: {
        sans: ["Google Sans Flex", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["Google Sans Flex", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
