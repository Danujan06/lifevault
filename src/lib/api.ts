"use client";

/** Thin fetch wrapper for the app's own API. Handles lock/sign-out responses centrally. */

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; redirectOnAuth?: boolean } = {},
): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? "GET",
    credentials: "same-origin",
    headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } & Record<string, unknown> };
  if (!res.ok) {
    const code = data.error?.code ?? "INTERNAL";
    if (init.redirectOnAuth !== false && typeof window !== "undefined") {
      const here = window.location.pathname + window.location.search;
      // Full navigations on purpose: locking/sign-out must drop all in-memory client state.
      /* eslint-disable @next/next/no-location-assign-relative-destination */
      if (code === "LOCKED") window.location.assign(`/lock?next=${encodeURIComponent(here)}`);
      if (code === "UNAUTHENTICATED") window.location.assign(`/login?next=${encodeURIComponent(here)}`);
      /* eslint-enable @next/next/no-location-assign-relative-destination */
    }
    const { code: _c, message, ...extra } = data.error ?? { code, message: "Request failed" };
    void _c;
    throw new ApiRequestError(res.status, code, String(message ?? "Request failed"), extra);
  }
  return data as T;
}
