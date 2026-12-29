import { NextRequest, NextResponse } from "next/server";
import { coreFetchRaw, isUuid, needSession } from "@/lib/bff/coreBackend";

/**
 * Événements en direct d'un fil (SSE du chat commun) : le flux du Core est repassé tel quel. L'accès est vérifié par le Core
 * avant l'ouverture (un étranger reçoit 403). Le navigateur le lit avec `fetch` (l'en-tête d'autorisation n'existe pas pour EventSource).
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ parcelId: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const { parcelId } = await props.params;
  const peer = request.nextUrl.searchParams.get("with");
  if (!isUuid(parcelId) || (peer !== null && !isUuid(peer))) return NextResponse.json({ message: "Requête invalide" }, { status: 400 });
  try {
    const res = await coreFetchRaw(`/api/v1/chat/PARCEL/${parcelId}/stream${peer ? `?with=${peer}` : ""}`, {
      authorization: session.authorization,
      headers: { Accept: "text/event-stream" },
      signal: request.signal,
    });
    if (!res.ok || !res.body) return NextResponse.json({ message: "Flux indisponible" }, { status: res.ok ? 502 : res.status });
    return new NextResponse(res.body, {
      status: 200,
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "private, no-store, no-transform", Connection: "keep-alive" },
    });
  } catch {
    return NextResponse.json({ message: "Flux indisponible" }, { status: 502 });
  }
}
