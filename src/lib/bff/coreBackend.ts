// Server-only helper for the BFF (the route handlers under src/app/api/**).
// This is the ONLY place that should ever point at the Core Backend
// (tnt-go-freelancer-point-back-core, TiiBnTick-core/coreBackend/tnt-go-freelancer-point-back-core),
// exposed by tnt-bootstrap. Never import this from client components/services —
// the browser only ever talks to this app's own /api routes.
import { NextRequest, NextResponse } from "next/server";

const CORE_BACKEND_URL = process.env.CORE_BACKEND_URL ?? "http://localhost:8080";

export class CoreBackendError extends Error {
  constructor(public status: number, message: string) {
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
    throw new CoreBackendError(res.status, message);
  }
  return body as T;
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

const CORE_PLATFORM_CLIENT_ID = process.env.CORE_PLATFORM_CLIENT_ID ?? "";
const CORE_PLATFORM_API_KEY = process.env.CORE_PLATFORM_API_KEY ?? "";

/**
 * ApiResponse envelope shape used by the Kernel auth gateway
 * (tnt-platform-gateway-core, /api/v1/auth/**) — distinct from the raw DTOs
 * GOFP's own business endpoints return via coreFetch.
 */
interface KernelApiResponse<T> {
  status: "SUCCESS" | "ERROR";
  data: T | null;
  error: { code: string; message: string; violations: unknown[]; path: string | null } | null;
  correlationId: string;
  timestamp: number;
}

/**
 * Calls the Kernel auth gateway (`/api/v1/auth/**`, implemented in
 * tnt-platform-gateway-core, not GOFP). Unlike coreFetch, this always sends
 * the platform-client identity (X-Client-Id/X-Api-Key) that this gateway
 * requires on every call — Point Relais has none of its own provisioned yet,
 * so this currently reuses Link's DEV pair (see RemindContexte.md). Unwraps
 * the {status,data,error} envelope and throws CoreBackendError on "ERROR".
 */
export async function kernelAuthFetch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetchWithRetry(`${CORE_BACKEND_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Client-Id": CORE_PLATFORM_CLIENT_ID,
      "X-Api-Key": CORE_PLATFORM_API_KEY,
    },
    body: JSON.stringify(body),
  });
  const envelope = (await res.json().catch(() => undefined)) as KernelApiResponse<T> | undefined;
  if (!res.ok || !envelope || envelope.status === "ERROR") {
    const message = envelope?.error?.message ?? res.statusText;
    throw new CoreBackendError(res.status, message);
  }
  return envelope.data as T;
}

/** Maps a CoreBackendError (or anything else) to a JSON NextResponse. */
export function coreErrorResponse(error: unknown): NextResponse {
  if (error instanceof CoreBackendError) {
    return NextResponse.json({ message: error.message }, { status: error.status });
  }
  console.error("BFF route unexpected error:", error);
  return NextResponse.json({ message: "Erreur interne" }, { status: 500 });
}
