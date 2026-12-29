import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/** Écrire au support : `/api/me/support-message` → `<Core>/api/v1/users/me/support-message`. Toujours ouvert, même à un compte banni. */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  const input = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const body = typeof input?.body === "string" ? input.body.trim().slice(0, 2000) : "";
  if (!body) return noStoreJson({ message: "Message vide" }, 400);
  try {
    await coreFetch<unknown>("/api/v1/users/me/support-message", { method: "POST", authorization: session.authorization, body: JSON.stringify({ body }) });
    return noStoreJson({ sent: true }, 202);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
