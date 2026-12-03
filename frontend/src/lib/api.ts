"use client";

import { getSupabase } from "@/lib/supabase/client";

/** Error from the OpenOrbit backend. `notConfigured` means a server-side service lacks credentials. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public service?: string,
  ) {
    super(message);
  }
  get notConfigured() {
    return this.code === "not_configured";
  }
  get unreachable() {
    return this.status === 0;
  }
}

export function apiConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_API_URL);
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new ApiError("Backend API URL is not configured", 0, "not_configured", "Backend API");
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError("The OpenOrbit backend is unreachable", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof body.detail === "string" ? body.detail : body.error ?? `Request failed (${res.status})`;
    throw new ApiError(detail, res.status, body.error, body.service);
  }
  return body as T;
}
