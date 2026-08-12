/**
 * Centralized branding / product configuration.
 *
 * Nothing outside this file should hard-code the product name, tagline,
 * logo, or color tokens. Change the platform's identity by editing here —
 * the web app and any future surfaces (emails, admin, API docs) read from
 * this single source.
 *
 * Values can be overridden via environment variables at build time so the
 * same codebase can be white-labeled without a code change.
 */

export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "Rayne Opportunities",
  shortName: process.env.NEXT_PUBLIC_BRAND_SHORT_NAME ?? "Rayne",
  tagline:
    process.env.NEXT_PUBLIC_BRAND_TAGLINE ??
    "Discover opportunities. Build your future.",
  description:
    "A global opportunity intelligence platform — fellowships, hackathons, " +
    "grants, scholarships and more, turned into decision-ready profiles.",
  domain: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  logo: {
    // Path relative to the web app's /public directory. Swap the file to
    // rebrand; no component references a literal filename elsewhere.
    mark: "/brand/mark.svg",
    wordmark: "/brand/wordmark.svg",
  },
} as const;

/**
 * Design tokens for the "dark blue/black" theme — matched to the
 * Rayne portfolio site (Rayne/index.html: primary #135bec, background
 * #0a0f18). These are mirrored as CSS variables in
 * apps/web/app/globals.css — this object is the source of truth for
 * anything that needs the raw values in TypeScript (e.g. charts, emails,
 * og-image generation).
 */
export const theme = {
  colors: {
    background: "#0a0f18", // near-black, matches the portfolio's background-dark
    backgroundElevated: "#0f172a",
    surface: "#111c2e",
    surfaceHover: "#16233a",
    border: "#1e293b",
    borderSubtle: "#16202f",
    textPrimary: "#f1f5f9",
    textSecondary: "#94a3b8",
    textMuted: "#64748b",
    primary: "#135bec", // core blue accent — matches the portfolio exactly
    primaryHover: "#2f74ff",
    primaryMuted: "#16305e",
    accent: "#00f2ff", // neon-cyan accent, matches the portfolio
    success: "#34d399",
    warning: "#fbbf24",
    danger: "#f87171",
    info: "#60a5fa",
  },
  gradients: {
    hero: "linear-gradient(135deg, #0d1b33 0%, #0a0f18 60%)",
    primary: "linear-gradient(135deg, #135bec 0%, #1d4ed8 100%)",
  },
} as const;

export type Brand = typeof brand;
export type Theme = typeof theme;
