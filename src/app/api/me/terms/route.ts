import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/**
 * Accepter une version des conditions d'utilisation : `/api/me/terms` → `<Core>/api/v1/users/me/terms`. Le Core exige une
 * version (16 caractères au plus, sans espace) ; il répond 403 TERMS_REQUIRED aux actions sensibles tant que la version
 * publiée par l'administration n'est pas acceptée.
 */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  const input = (await request.json().catch(() => null)) as { version?: unknown } | null;
  const version = typeof input?.version === "string" ? input.version.trim() : "";
  if (!version || version.length > 16 || /\s/.test(version)) return noStoreJson({ message: "Version des conditions invalide", code: "INVALID_TERMS_VERSION" }, 400);
  try {
    await coreFetch<unknown>("/api/v1/users/me/terms", { method: "POST", authorization: session.authorization, body: JSON.stringify({ version }) });
    return noStoreJson({ accepted: true, version });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
