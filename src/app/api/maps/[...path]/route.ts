import { NextRequest, NextResponse } from "next/server";

/**
 * Relais des cartes vers le Core (D-226) : `/api/maps/<chemin>` → `<Core>/api/v1/gofp/maps/<chemin>`.
 *
 * Le navigateur n'appelle jamais Yowyob Location & Maps : le Core le fait avec le jeton de la personne connectée, met les
 * tuiles en cache et protège le quota partagé. Ce relais ne fait que transmettre l'en-tête `Authorization` (jamais de
 * cookie ni de secret de ce serveur) et ne laisse passer que les chemins de la carte.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["autocomplete", "search", "nearby", "geocode", "reverse", "route", "style", "tiles"]);
const coreUrl = () => (process.env.CORE_BACKEND_URL ?? "http://localhost:8080").replace(/\/+$/, "");

async function relay(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path ?? [];
  // Pas de `..` ni de segment vide : un chemin qui sortirait de /maps n'est pas relayé.
  if (!ALLOWED.has(path[0] ?? "") || path.some((s) => !s || s === "." || s === "..")) {
    return NextResponse.json({ message: "Chemin de carte inconnu" }, { status: 404 });
  }
  const authorization = request.headers.get("authorization");
  if (!authorization) {
    return NextResponse.json({ message: "Connexion requise pour utiliser la carte" }, { status: 401 });
  }
  const method = request.method === "POST" ? "POST" : "GET";
  const target = new URL(`${coreUrl()}/api/v1/gofp/maps/${path.map(encodeURIComponent).join("/")}`);
  request.nextUrl.searchParams.forEach((v, k) => target.searchParams.set(k, v));

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers: {
        Authorization: authorization,
        Accept: request.headers.get("accept") ?? "*/*",
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: method === "POST" ? await request.text() : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return NextResponse.json({ message: "Service cartographique injoignable" }, { status: 502 });
  }

  // Un refus du service cartographique (401, 403, 429, 502…) doit se lire dans les logs de ce serveur : sans cela, « 401 » seul
  // ne dit pas si c'est le Core (jeton absent), Yowyob Location & Maps (jeton refusé) ou le quota. Le message du Core est
  // de la forme « Service cartographique : <code> (réf. …) » ; il ne contient jamais le jeton.
  if (upstream.status >= 400) {
    const detail = await upstream.clone().text().then((t) => t.slice(0, 300)).catch(() => "");
    console.warn(`[api/maps] ${method} ${path.join("/")} → ${upstream.status} ${detail}`);
  }

  const headers = new Headers();
  for (const name of ["content-type", "cache-control", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Le corps est relayé tel quel (tuile vectorielle binaire comprise) : `fetch` l'a déjà décompressé.
  return new NextResponse(upstream.status === 204 ? null : await upstream.arrayBuffer(), { status: upstream.status, headers });
}

export const GET = relay;
export const POST = relay;
