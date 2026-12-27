/** @type {import('tailwindcss').Config} */

// The numbers are in src/index.css, once for light and once for dark.
const themed = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const shades = (name, list) => Object.fromEntries(list.map((shade) => [shade, themed(`${name}-${shade}`)]));

const surface = { white: themed("surface") };
const TINTS = [50, 100, 200, 600, 700, 800];

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  // With hover effects on a touch screen, the first tap only shows the effect
  // and it takes a second one to open a chat or a photo.
  future: { hoverOnlyWhenSupported: true },
  // dark: is only for what the names below do not solve.
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        slate: shades("slate", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        orange: shades("orange", TINTS),
        amber: shades("amber", TINTS),
        emerald: shades("emerald", TINTS),
        rose: shades("rose", TINTS),
        // The gray ground that lists and cards lie on.
        ground: themed("ground"),
        // Darker than what is below it, and lighter in the dark: bg-shade/5.
        shade: themed("shade"),
      },
      // White as a surface turns dark. White words and icons stay white.
      borderColor: surface,
      ringColor: surface,
      gradientColorStops: surface,
      // Deep backgrounds carry white words, so they stay deep while words of the same name turn light.
      backgroundColor: ({ theme }) => ({
        ...surface,
        slate: { ...theme("colors.slate"), ...shades("deep-slate", [700, 800, 900, 950]) },
        emerald: { ...theme("colors.emerald"), 600: "#059669", 700: "#047857", 800: "#065f46" },
        orange: { ...theme("colors.orange"), 600: "#ea580c", 700: "#c2410c", 800: "#9a3412" },
        amber: { ...theme("colors.amber"), 600: "#d97706", 700: "#b45309", 800: "#92400e" },
        rose: { ...theme("colors.rose"), 600: "#e11d48", 700: "#be123c", 800: "#9f1239" },
      }),
    },
  },
  // touch: is for what a mouse finds by hovering and a finger never would. It
  // applies wherever the hover styles do not.
  plugins: [({ addVariant }) => addVariant("touch", "@media not all and (hover: hover) and (pointer: fine)")],
};
