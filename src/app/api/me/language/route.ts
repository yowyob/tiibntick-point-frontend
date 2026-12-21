import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

/**
 * Langue du compte (fr | en), portée par le Core : `/api/me/language` → `<Core>/api/v1/me/language`.
 * GET : 200 avec la langue, ou 404 quand le compte n'en a pas encore choisi. PUT : `{ language, ifUnset? }`.
 */
export const dynamic = "force-dynamic";

async function core(request: NextRequest, init: RequestInit) {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ message: "Connexion requise" }, { status: 401 });
  try {
    const data = await coreFetch<unknown>("/api/v1/me/language", { ...init, authorization });
    return NextResponse.json(data ?? {});
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export const GET = (request: NextRequest) => core(request, { method: "GET" });

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || (body.language !== "fr" && body.language !== "en")) {
    return NextResponse.json({ message: "Langue non prise en charge (fr ou en)" }, { status: 400 });
  }
  return core(request, { method: "PUT", body: JSON.stringify({ language: body.language, ifUnset: body.ifUnset === true }) });
}
