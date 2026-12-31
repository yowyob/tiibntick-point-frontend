import { NextRequest, NextResponse } from "next/server";
import { coreFetchRaw } from "@/lib/bff/coreBackend";
import { PICTURE_NAME } from "@/lib/pictures";

/**
 * Une image publique du Core (photo d'un point relais) : `/api/files/images/<nom>` → `<Core>/uploads/images/<nom>`.
 * Ouverte aux visiteurs, comme la recherche de points relais qui les montre. Le nom est borné avant tout appel
 * (aucun chemin, aucune autre route du Core n'est joignable par ici).
 */
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, props: { params: Promise<{ name: string }> }) {
  const { name } = await props.params;
  if (!PICTURE_NAME.test(name)) return NextResponse.json({ message: "Image inconnue" }, { status: 404 });
  try {
    const res = await coreFetchRaw(`/uploads/images/${name}`);
    if (!res.ok) return NextResponse.json({ message: res.status === 404 ? "Image inconnue" : "Image indisponible" }, { status: res.status === 404 ? 404 : 502 });
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return NextResponse.json({ message: "Image indisponible" }, { status: 502 });
    return new NextResponse(res.body, {
      status: 200,
      // le nom change à chaque image : une heure de cache suffit, une image retirée disparaît ensuite
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return NextResponse.json({ message: "Image indisponible" }, { status: 502 });
  }
}
