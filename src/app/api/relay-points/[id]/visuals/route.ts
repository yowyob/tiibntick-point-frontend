import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch, coreFetchMultipart, forwardedAuth } from "@/lib/bff/coreBackend";
import { currentRelayPoint, ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Photos de la devanture et de l'intérieur du point relais.
 * Lecture : `GET /api/v1/gofp/relay-point-profiles/mine/visuals` (point COURANT de la session, 409 sinon).
 * Dépôt : `POST /api/v1/gofp/files/relay-points/{coreRelayPointId}/{storefront|shop}-photo` (propriétaire ou personnel du point).
 */
export const dynamic = "force-dynamic";

const KINDS = ["storefront", "shop"];
const MAX_BYTES = 8 * 1024 * 1024;

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  try {
    const point = await ownedRelayPoint(request, id);
    if (!point) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    const current = await currentRelayPoint(authorization);
    if (current?.id !== point.id) {
      return NextResponse.json({ success: false, code: "NOT_CURRENT_POINT", error: "Passez d'abord à ce point relais" }, { status: 409 });
    }
    const visuals = await coreFetch<unknown>("/api/v1/gofp/relay-point-profiles/mine/visuals", { authorization }).catch((e) => {
      if ((e as { status?: number })?.status === 404) return {};
      throw e;
    });
    return NextResponse.json({ success: true, data: visuals ?? {} });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = String(form?.get("kind") ?? "");
  if (!KINDS.includes(kind)) return NextResponse.json({ success: false, error: "kind doit valoir storefront ou shop" }, { status: 400 });
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ success: false, error: "Fichier manquant" }, { status: 400 });
  if (!file.type.startsWith("image/")) return NextResponse.json({ success: false, error: "Une image est attendue" }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ success: false, error: "Fichier trop lourd" }, { status: 413 });
  try {
    const point = await ownedRelayPoint(request, id);
    if (!point?.coreRelayPointId) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    const upload = new FormData();
    upload.append("file", file);
    const visuals = await coreFetchMultipart<unknown>(`/api/v1/gofp/files/relay-points/${point.coreRelayPointId}/${kind}-photo`, upload, { authorization });
    return NextResponse.json({ success: true, data: visuals ?? {} });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
