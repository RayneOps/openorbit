import type {
  CategorySummary,
  OpportunityCardDTO,
  OpportunityDetailDTO,
  OpportunitySearchFilters,
  OrganizationSummary,
  PaginatedResponse,
} from "@rayne/types";

/**
 * Thin typed client for the Rayne Opportunities API (apps/api). This is the
 * ONLY place the web app knows the backend's base URL or response shape —
 * every component goes through here, never `fetch()` directly against the
 * API, so the two apps stay decoupled and swappable.
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    // Short revalidation window: opportunity data changes slowly, but this
    // is a discovery product — don't serve stale search results for long.
    next: { revalidate: 30 },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed with status ${res.status}`);
  }

  return res.json() as Promise<T>;
}

function toQueryString(filters: OpportunitySearchFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value == null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(","));
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function searchOpportunities(filters: OpportunitySearchFilters = {}) {
  return apiFetch<PaginatedResponse<OpportunityCardDTO>>(
    `/api/opportunities${toQueryString(filters)}`,
  );
}

export function getOpportunity(slug: string) {
  return apiFetch<OpportunityDetailDTO>(`/api/opportunities/${slug}`, {
    next: { revalidate: 60 },
  });
}

export function getHomeSections() {
  return apiFetch<{
    featured: OpportunityCardDTO[];
    closingSoon: OpportunityCardDTO[];
    fullyFunded: OpportunityCardDTO[];
    recentlyAdded: OpportunityCardDTO[];
  }>("/api/opportunities/sections/home");
}

export function getOrganizations() {
  return apiFetch<OrganizationSummary[]>("/api/organizations");
}

export function getOrganization(slug: string) {
  return apiFetch<{ organization: OrganizationSummary & { description: string | null; verified: boolean } }>(
    `/api/organizations/${slug}`,
  );
}

export function getCategories() {
  return apiFetch<CategorySummary[]>("/api/categories");
}

export function getCountries() {
  return apiFetch<{ country: string; opportunityCount: number }[]>("/api/countries");
}

export async function submitReport(payload: {
  opportunityId: string;
  reason: string;
  message?: string;
}) {
  return apiFetch<{ id: string; status: string }>("/api/reports", {
    method: "POST",
    body: JSON.stringify(payload),
    next: undefined,
    cache: "no-store",
  });
}
