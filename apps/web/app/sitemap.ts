import type { MetadataRoute } from "next";
import { brand } from "@rayne/config";
import { searchOpportunities } from "@/lib/api";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${brand.domain}/`, priority: 1 },
    { url: `${brand.domain}/opportunities`, priority: 0.9 },
    { url: `${brand.domain}/organizations`, priority: 0.6 },
    { url: `${brand.domain}/about`, priority: 0.3 },
    { url: `${brand.domain}/how-it-works`, priority: 0.3 },
  ];

  try {
    const { items } = await searchOpportunities({ pageSize: 50 });
    const opportunityRoutes: MetadataRoute.Sitemap = items.map((o) => ({
      url: `${brand.domain}/opportunities/${o.slug}`,
      priority: 0.7,
    }));
    return [...staticRoutes, ...opportunityRoutes];
  } catch {
    return staticRoutes;
  }
}
