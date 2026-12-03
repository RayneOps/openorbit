import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Instrument_Serif } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-serif" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "OpenOrbit", template: "%s · OpenOrbit" },
  applicationName: "OpenOrbit",
  authors: [{ name: "RayneOps" }],
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://openorbit.rayneops.dev"),
  description:
    "OpenOrbit by RayneOps — opportunity intelligence: scholarships, fellowships, competitions, grants, hackathons and more — discovered, understood and matched to you.",
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${serif.variable} ${mono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
