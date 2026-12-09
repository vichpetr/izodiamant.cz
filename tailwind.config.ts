import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      screens: {
        // „Velké A vysoké okno“ – jen tam má hero plnou desktopovou podobu
        // (nadpis 8xl, kolečka s hodnocením). Samotná šířka nestačí: tablet na
        // šířku i 13" notebook mají přes 1000 px šířky, ale sotva 700 px výšky,
        // takže by hodnocení a počet referencí spadly pod ohyb.
        desktop: { raw: "(min-width: 1280px) and (min-height: 900px)" },
      },
      keyframes: {
        // Neurčitý ukazatel průběhu v adminu (čtení plánku, generování PDF) –
        // model průběh nehlásí, pruh jen ukazuje, že se pracuje.
        "quote-progress": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(300%)" },
        },
        "hero-fade": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
      },
      animation: {
        "quote-progress": "quote-progress 1.4s ease-in-out infinite",
        "hero-fade": "hero-fade 700ms ease-out",
      },
      colors: {
        background: "#f8f9fa",
        foreground: "#1a1a1a",
        primary: {
          DEFAULT: "#c4d600",
          foreground: "#1a1a1a",
          ink: "#5c6a00",
        },
        accent: {
          DEFAULT: "#a3b200",
          foreground: "#ffffff",
        },
        neutral: {
          light: "#f8f9fa",
          dark: "#1a1a1a",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "sans-serif"],
      },
    },
  },
  plugins: [
    // Vestavěné max-* varianty Tailwind vypne, když je mezi screens „raw“ (desktop výše).
    plugin(({ addVariant }) => addVariant("max-sm", "@media not all and (min-width: 640px)")),
  ],
};
export default config;
