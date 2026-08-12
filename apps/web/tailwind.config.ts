import type { Config } from "tailwindcss";

// Color values are mirrored from packages/config/index.ts (`theme.colors`),
// which is the single source of truth for the brand palette — keep the two
// in sync. Duplicated here (rather than imported) because Tailwind's config
// loader runs outside the app's module graph. Matched to the Rayne
// portfolio site (Rayne/index.html): primary blue #135bec on near-black.
const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0a0f18",
        "background-elevated": "#0f172a",
        surface: "#111c2e",
        "surface-hover": "#16233a",
        border: "#1e293b",
        "border-subtle": "#16202f",
        "text-primary": "#f1f5f9",
        "text-secondary": "#94a3b8",
        "text-muted": "#64748b",
        primary: {
          DEFAULT: "#135bec",
          hover: "#2f74ff",
          muted: "#16305e",
        },
        accent: "#00f2ff",
        success: "#34d399",
        warning: "#fbbf24",
        danger: "#f87171",
        info: "#60a5fa",
      },
      backgroundImage: {
        "gradient-hero": "linear-gradient(135deg, #0d1b33 0%, #0a0f18 60%)",
        "gradient-primary": "linear-gradient(135deg, #135bec 0%, #1d4ed8 100%)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(19, 91, 236, 0.15), 0 8px 24px -8px rgba(19, 91, 236, 0.35)",
      },
      borderRadius: {
        xl: "0.875rem",
        "2xl": "1.25rem",
      },
    },
  },
  plugins: [],
};

export default config;
