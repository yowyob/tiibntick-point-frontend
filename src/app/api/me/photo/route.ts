import { NextRequest, NextResponse } from "next/server";
import { coreFetchRaw, forwardedAuth } from "@/lib/bff/coreBackend";

/**
 * Ma photo de profil (stockée par le Kernel, relayée par le Core) : `/api/me/photo` → `<Core>/api/v1/actors/me/photo/content`.
 * 200 avec l'image, 404 quand le compte n'a pas de photo. Lecture seule : la photo se change depuis le profil de Go.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ message: "Connexion requise" }, { status: 401 });
  try {
    const res = await coreFetchRaw("/api/v1/actors/me/photo/content", { authorization });
    if (!res.ok) return NextResponse.json({ message: res.status === 404 ? "Aucune photo" : "Photo indisponible" }, { status: res.status === 404 ? 404 : 502 });
    return new NextResponse(res.body, {
      status: 200,
      headers: { "Content-Type": res.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ message: "Photo indisponible" }, { status: 502 });
  }
}
