import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/** Mes demandes d'export et d'effacement : `/api/me/data-requests` → `<Core>/api/v1/users/me/data-requests` (loi 2024/017, réponse sous 30 jours). */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  try {
    return noStoreJson(await coreFetch<unknown>("/api/v1/users/me/data-requests", { authorization: session.authorization }));
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  const input = (await request.json().catch(() => null)) as { kind?: unknown } | null;
  const kind = input?.kind;
  if (kind !== "EXPORT" && kind !== "ERASURE") return noStoreJson({ message: "kind doit valoir EXPORT ou ERASURE" }, 400);
  try {
    return noStoreJson(await coreFetch<unknown>("/api/v1/users/me/data-requests", { method: "POST", authorization: session.authorization, body: JSON.stringify({ kind }) }), 201);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
