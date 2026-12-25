/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  // With hover effects on a touch screen, the first tap only shows the effect
  // and it takes a second one to open a chat or a photo.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {},
  },
  // touch: is for what a mouse finds by hovering and a finger never would. It
  // applies wherever the hover styles do not.
  plugins: [({ addVariant }) => addVariant("touch", "@media not all and (hover: hover) and (pointer: fine)")],
};
