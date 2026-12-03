import type { NextConfig } from "next";

// Build-time guard: NEXT_PUBLIC_* values are shipped to every browser. Refuse to build if a server
// secret (Supabase secret/service_role key) was put into one by mistake.
function assertNoPublicSecrets() {
  for (const [name, value] of Object.entries(process.env)) {
    if (!name.startsWith("NEXT_PUBLIC_") || !value) continue;
    let leaked = value.startsWith("sb_secret_");
    if (!leaked && value.startsWith("eyJ") && value.split(".").length === 3) {
      try {
        const payload = JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString("utf8"));
        leaked = payload?.role === "service_role";
      } catch {
        /* not a JWT */
      }
    }
    if (leaked) {
      throw new Error(`${name} contains a server secret (Supabase secret/service_role key). ` +
        "Use the publishable/anon key in the frontend; keep secrets in backend/.env only.");
    }
  }
}
assertNoPublicSecrets();

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
