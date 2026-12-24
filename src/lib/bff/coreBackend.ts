// Server-only helper for the BFF (the route handlers under src/app/api/**).
// This is the ONLY place that should ever point at the Core Backend
// (tnt-go-freelancer-point-back-core, TiiBnTick-core/coreBackend/tnt-go-freelancer-point-back-core),
// exposed by tnt-bootstrap. Never import this from client components/services —
// the browser only ever talks to this app's own /api routes.
import { NextRequest, NextResponse } from "next/server";

const CORE_BACKEND_URL = process.env.CORE_BACKEND_URL ?? "http://localhost:8080";

export class CoreBackendError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "CoreBackendError";
  }
}

/**
 * The online Core (https://tiibntick-core.yowyob.com) occasionally has a slow
 * connect (observed up to ~15s against undici's 10s default connect timeout)
 * — retries once on a network-level failure before giving up, rather than
 * surfacing a transient blip as a hard error.
 */
async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    return await fetch(url, init);
  }
}

/**
 * Calls the Core Backend and returns the parsed JSON body as `T` (the real
 * backend returns raw DTOs/arrays, never an envelope). Forwards the caller's
 * Authorization header when provided, so the BFF stays a thin relay of the
 * end user's identity rather than holding its own service credentials.
 */
export async function coreFetch<T>(
  path: string,
  options: RequestInit & { authorization?: string | null } = {},
): Promise<T> {
  const { authorization, ...init } = options;
  const res = await fetchWithRetry(`${CORE_BACKEND_URL}${path}`, {
    // Never serve a stale Core answer from Next's data cache: stock, status and hours must be live.
    cache: "no-store",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
      ...init.headers,
    },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => undefined);
  if (!res.ok) {
    const message = body?.message ?? body?.detail ?? res.statusText;
    throw new CoreBackendError(res.status, message, typeof body?.code === "string" ? body.code : undefined);
  }
  return body as T;
}

/**
 * Calls the Core Backend and returns the raw response (images, files). Same retry and no-cache rules as
 * `coreFetch`, but the body is left untouched for the caller to stream back.
 */
export async function coreFetchRaw(
  path: string,
  options: RequestInit & { authorization?: string | null } = {},
): Promise<Response> {
  const { authorization, ...init } = options;
  return fetchWithRetry(`${CORE_BACKEND_URL}${path}`, {
    cache: "no-store",
    ...init,
    headers: { ...(authorization ? { Authorization: authorization } : {}), ...init.headers },
  });
}

/** Extracts the incoming Authorization header, to forward to the Core Backend. */
export function forwardedAuth(request: NextRequest): string | null {
  return request.headers.get("authorization");
}

/**
 * Like coreFetch, but for multipart/form-data uploads (e.g. the evidence
 * upload endpoint in tnt-media-core). Never set a Content-Type ourselves —
 * fetch/undici computes the correct multipart boundary from the FormData.
 */
export async function coreFetchMultipart<T>(
  path: string,
  formData: FormData,
  options: { authorization?: string | null; method?: string } = {},
): Promise<T> {
  const res = await fetchWithRetry(`${CORE_BACKEND_URL}${path}`, {
    method: options.method ?? "POST",
    cache: "no-store",
    headers: options.authorization ? { Authorization: options.authorization } : undefined,
    body: formData,
  });
  const body = await res.json().catch(() => undefined);
  if (!res.ok) {
    const message = body?.message ?? body?.detail ?? res.statusText;
    throw new CoreBackendError(res.status, message);
  }
  return body as T;
}

/** Maps a CoreBackendError (or anything else) to a JSON NextResponse. */
export function coreErrorResponse(error: unknown): NextResponse {
  if (error instanceof CoreBackendError) {
    return NextResponse.json({ message: error.message, ...(error.code ? { code: error.code } : {}) }, { status: error.status });
  }
  console.error("BFF route unexpected error:", error);
  return NextResponse.json({ message: "Erreur interne" }, { status: 500 });
}
