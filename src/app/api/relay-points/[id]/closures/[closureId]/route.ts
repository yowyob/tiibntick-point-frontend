import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch, isUuid } from "@/lib/bff/coreBackend";
import { guardedCurrentPoint } from "@/lib/bff/currentPoint";

/** Retirer une fermeture du point courant : `DELETE …/mine/closures/{closureId}` (404 si elle n'est pas de ce point). */
export const dynamic = "force-dynamic";

export async function DELETE(request: NextRequest, props: { params: Promise<{ id: string; closureId: string }> }) {
  const { id, closureId } = await props.params;
  if (!isUuid(closureId)) return NextResponse.json({ success: false, error: "Identifiant de fermeture invalide" }, { status: 400 });
  try {
    const g = await guardedCurrentPoint(request, id);
    if ("response" in g) return g.response;
    await coreFetch<unknown>(`/api/v1/gofp/relay-point-profiles/mine/closures/${closureId}`, { method: "DELETE", authorization: g.authorization });
    return NextResponse.json({ success: true });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
