// Server-only helper for the BFF (the route handlers under src/app/api/**).
// This is the ONLY place that should ever point at the Core Backend
// (tnt-go-freelancer-point-back-core, TiiBnTick-core/coreBackend/tnt-go-freelancer-point-back-core),
// exposed by tnt-bootstrap. Never import this from client components/services —
// the browser only ever talks to this app's own /api routes.
import { NextRequest, NextResponse } from "next/server";
import { followWindows, hasMore } from "@/lib/pagination";
import { coreInstant, normalizeCoreDates } from "@/lib/bff/coreDates";

const CORE_BACKEND_URL = process.env.CORE_BACKEND_URL ?? "http://localhost:8080";

export class CoreBackendError extends Error {
  constructor(public status: number, message: string, public code?: string, public extra?: Record<string, unknown>) {
    super(message);
    this.name = "CoreBackendError";
  }
}

/**
 * Ce que les écrans doivent savoir d'un refus au-delà du code : le motif et la fin d'une sanction, le périmètre d'une
 * identité à vérifier, le délai d'un blocage. Tout autre champ de la réponse du Core reste côté serveur.
 */
function refusalExtras(body: unknown, res: Response): Record<string, unknown> | undefined {
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  // Un ProblemDetail range ses propriétés dans `properties` ; les autres formes les mettent à la racine.
  const b = { ...(raw.properties && typeof raw.properties === "object" ? (raw.properties as Record<string, unknown>) : {}), ...raw };
  const out: Record<string, unknown> = {};
  for (const key of ["reason", "until", "scope", "support", "termsVersion", "nextOpening", "closedBecause", "relayId"]) {
    if (key === "until" || key === "nextOpening") {
      const when = coreInstant(b[key]);
      if (when) out[key] = when;
    } else if (typeof b[key] === "string" && b[key]) out[key] = b[key];
  }
  // Relais plein (409 RELAY_FULL) : la capacité et les relais voisins à proposer (champs publics seulement).
  if (typeof b.capacity === "number") out.capacity = b.capacity;
  if (Array.isArray(b.nearby)) {
    out.nearby = (b.nearby as Record<string, unknown>[]).slice(0, 10).map((n) => ({
      relayId: n?.relayId, name: n?.name, distanceKm: n?.distanceKm, availableSlots: n?.availableSlots, latitude: n?.latitude, longitude: n?.longitude,
    }));
  }
  const retry = Number(b.retryAfterSeconds ?? res.headers.get("retry-after"));
  if (Number.isFinite(retry) && retry > 0) out.retryAfterSeconds = Math.floor(retry);
  return Object.keys(out).length ? out : undefined;
}

/** Code stable d'une réponse d'erreur du Core : à la racine ou dans `properties` (ProblemDetail). */
function codeOf(body: unknown): string | undefined {
  const b = body as { code?: unknown; properties?: { code?: unknown } } | undefined;
  if (typeof b?.code === "string") return b.code;
  return typeof b?.properties?.code === "string" ? b.properties.code : undefined;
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
    // Only a read is replayed. A write (hand-over code, code sending, message, upload) may already have reached the Core:
    // sending it twice could count a wrong code twice, post two messages or upload twice. The person decides to try again.
    const method = String(init.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") throw error;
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
    throw new CoreBackendError(res.status, message, codeOf(body), refusalExtras(body, res));
  }
  // Liste fenêtrée par le Core (100 lignes par défaut, X-Has-More: true s'il en reste) : on lit les fenêtres suivantes pour
  // que l'écran ne voie jamais une liste tronquée sans le savoir.
  normalizeCoreDates(body);
  const method = (init.method ?? "GET").toUpperCase();
  if (method === "GET" && Array.isArray(body) && hasMore(res.headers) && !/[?&]offset=/.test(path)) {
    const sep = path.includes("?") ? "&" : "?";
    return (await followWindows<unknown>({ rows: body, headers: res.headers }, async (offset) => {
      const r = await fetchWithRetry(`${CORE_BACKEND_URL}${path}${sep}offset=${offset}`, {
        cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: authorization } : {}), ...init.headers },
      });
      const rows = r.ok ? normalizeCoreDates(await r.json().catch(() => [])) : [];
      return { rows: Array.isArray(rows) ? rows : [], headers: r.headers };
    })) as T;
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
    throw new CoreBackendError(res.status, message, codeOf(body), refusalExtras(body, res));
  }
  return body as T;
}

/** Maps a CoreBackendError (or anything else) to a JSON NextResponse. */
export function coreErrorResponse(error: unknown): NextResponse {
  if (error instanceof CoreBackendError) {
    const retry = Number(error.extra?.retryAfterSeconds);
    return NextResponse.json(
      { message: error.message, ...(error.code ? { code: error.code } : {}), ...(error.extra ?? {}) },
      { status: error.status, headers: error.status === 429 && Number.isFinite(retry) && retry > 0 ? { "Retry-After": String(retry) } : undefined },
    );
  }
  // No answer from the Core at all (connection cut, refused, timed out): 502, not a bug of this app.
  if (error instanceof TypeError || (error as { name?: string } | null)?.name === "AbortError") {
    return NextResponse.json({ message: "Service injoignable" }, { status: 502 });
  }
  console.error("BFF route unexpected error:", error);
  return NextResponse.json({ message: "Erreur interne" }, { status: 500 });
}

/** A JSON answer that no cache may keep (codes, parties, messages, account status). */
export function noStoreJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** A path segment that must be a UUID before it is put in a Core URL. */
export const isUuid = (v: string): boolean => /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v);

/** 401 when the call carries no session. */
export function needSession(request: NextRequest): { authorization: string } | NextResponse {
  const authorization = forwardedAuth(request);
  return authorization ? { authorization } : NextResponse.json({ message: "Connexion requise" }, { status: 401 });
}
