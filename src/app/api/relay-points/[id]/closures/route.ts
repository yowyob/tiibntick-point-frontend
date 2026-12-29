import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { guardedCurrentPoint } from "@/lib/bff/currentPoint";

/** Déclarer une fermeture (jour férié, travaux, congé) : `POST …/mine/closures`. Jours entiers, bornes comprises, un an au plus. */
export const dynamic = "force-dynamic";
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const input = (await request.json().catch(() => null)) as { startsOn?: unknown; endsOn?: unknown; label?: unknown; reason?: unknown } | null;
  const startsOn = typeof input?.startsOn === "string" ? input.startsOn : "";
  const endsOn = typeof input?.endsOn === "string" ? input.endsOn : "";
  if (!ISO_DAY.test(startsOn) || !ISO_DAY.test(endsOn) || endsOn < startsOn) {
    return NextResponse.json({ success: false, error: "Dates invalides : début et fin au format AAAA-MM-JJ, la fin après le début" }, { status: 400 });
  }
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : undefined);
  try {
    const g = await guardedCurrentPoint(request, id);
    if ("response" in g) return g.response;
    const created = await coreFetch<unknown>("/api/v1/gofp/relay-point-profiles/mine/closures", {
      method: "POST", authorization: g.authorization, body: JSON.stringify({ startsOn, endsOn, label: text(input?.label), reason: text(input?.reason) }),
    });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
