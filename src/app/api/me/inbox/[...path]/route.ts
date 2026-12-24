import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

/**
 * Boîte de notifications du compte, relayée telle quelle : `/api/me/inbox/<chemin>` → `<Core>/api/v1/gofp/notifications/<chemin>`.
 * Seuls les chemins de la boîte de l'utilisateur sont relayés (lecture de sa liste, « lu », « tout lu »).
 */
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> | { path: string[] } };

const ALLOWED = [/^mine$/, /^read-all$/, /^[0-9a-fA-F-]{8,64}\/read$/];

async function relay(request: NextRequest, ctx: Ctx, method: "GET" | "POST") {
  const { path } = await ctx.params;
  const sub = path.map(encodeURIComponent).join("/");
  if (!ALLOWED.some((re) => re.test(path.join("/")))) return NextResponse.json({ message: "Introuvable" }, { status: 404 });
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ message: "Connexion requise" }, { status: 401 });
  try {
    const query = method === "GET" ? request.nextUrl.search : "";
    const data = await coreFetch<unknown>(`/api/v1/gofp/notifications/${sub}${query}`, { method, authorization });
    return NextResponse.json(data ?? {});
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export const GET = (request: NextRequest, ctx: Ctx) => relay(request, ctx, "GET");
export const POST = (request: NextRequest, ctx: Ctx) => relay(request, ctx, "POST");
