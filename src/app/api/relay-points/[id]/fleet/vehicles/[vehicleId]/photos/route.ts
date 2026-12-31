import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch, coreFetchMultipart } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";
import { PICTURE_NAME } from "@/lib/pictures";

/**
 * Images d'un véhicule de la flotte du point (six au plus, D-406).
 * Dépôt : `POST …/mine/fleet/vehicles/{id}/photos` (champ `file`, JPEG ou PNG) ; retrait : `DELETE …/photos/{nomDuFichier}`.
 * Le point est celui de la session, jamais celui de la requête ; le Core refuse tout véhicule d'un autre point.
 */
export const dynamic = "force-dynamic";
const FLEET = "/api/v1/gofp/relay-point-profiles/mine/fleet/vehicles";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 8 * 1024 * 1024;

type Params = { params: Promise<{ id: string; vehicleId: string }> };

export async function POST(request: NextRequest, props: Params) {
  const { id, vehicleId } = await props.params;
  if (!UUID.test(vehicleId)) return NextResponse.json({ success: false, error: "Introuvable" }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ success: false, error: "Fichier manquant" }, { status: 400 });
  if (!file.type.startsWith("image/")) return NextResponse.json({ success: false, error: "Une image est attendue" }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ success: false, error: "Fichier trop lourd" }, { status: 413 });
  try {
    const guard = await currentOwnedPoint(request, id);
    if (guard instanceof NextResponse) return guard;
    const upload = new FormData();
    upload.append("file", file);
    const vehicle = await coreFetchMultipart<unknown>(`${FLEET}/${vehicleId}/photos`, upload, { authorization: guard.authorization });
    return NextResponse.json({ success: true, data: vehicle });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest, props: Params) {
  const { id, vehicleId } = await props.params;
  const name = new URL(request.url).searchParams.get("name") ?? "";
  if (!UUID.test(vehicleId)) return NextResponse.json({ success: false, error: "Introuvable" }, { status: 404 });
  if (!PICTURE_NAME.test(name)) return NextResponse.json({ success: false, error: "Nom d'image invalide" }, { status: 400 });
  try {
    const guard = await currentOwnedPoint(request, id);
    if (guard instanceof NextResponse) return guard;
    const vehicle = await coreFetch<unknown>(`${FLEET}/${vehicleId}/photos/${name}`, { authorization: guard.authorization, method: "DELETE" });
    return NextResponse.json({ success: true, data: vehicle });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
