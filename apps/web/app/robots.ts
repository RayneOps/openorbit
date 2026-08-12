import type { MetadataRoute } from "next";
import { brand } from "@rayne/config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/saved", "/applications", "/settings"] },
    sitemap: `${brand.domain}/sitemap.xml`,
  };
}
