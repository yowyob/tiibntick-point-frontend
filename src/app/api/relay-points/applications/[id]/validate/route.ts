// Valider ou refuser une candidature de point relais (usage des administrateurs : l'outil d'administration vit dans
// l'application Entry ; cette route n'est qu'un relais).
//
// Core : PATCH /api/v1/gofp/relay-point-profiles/{id}/status?status=APPROVED|REJECTED[&reason=…]
// (permission `gofp-admin:manage`, vérifiée par le Core avec le jeton transmis : ce relais ne décide rien lui-même).
// 200 le point, 403 sans la permission, 404 inconnu, 409 transition refusée.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authorization = forwardedAuth(request);
  if (!authorization) {
    return NextResponse.json({ success: false, error: "Connexion requise" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.approved !== "boolean") {
    return NextResponse.json({ success: false, error: "Le champ 'approved' est requis" }, { status: 400 });
  }
  const query = new URLSearchParams({ status: body.approved ? "APPROVED" : "REJECTED" });
  if (!body.approved && typeof body.reason === "string" && body.reason.trim()) query.set("reason", body.reason.trim());

  try {
    const point = await coreFetch(`/api/v1/gofp/relay-point-profiles/${encodeURIComponent(params.id)}/status?${query}`, {
      method: "PATCH",
      authorization,
    });
    return NextResponse.json({ success: true, data: point });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
